import type { GoogleGenAI } from '@google/genai';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { parseUploadedVehicleBuffer, type ParsedYftPartGeometry } from '../src/utils/yftMeshParser.ts';
import { parseRsc7BinaryArchive } from '../src/utils/rsc7BinaryParser.ts';
import { isSafeAssetName, isSafeTextureName, resolvePaintDictionary, vehicleAssetKey } from '../src/utils/readyToPaint.ts';
import { bakeLiveryStudioConcept, validateLiveryStudioTarget } from '../src/utils/liveryStudioV1.ts';
import { getTextureUvs } from '../src/utils/vehicleTextureMapping.ts';
import type { PhotoPoint3 } from '../src/utils/photoCameraFit.ts';
import type { LiveryAtlasTriangle } from '../src/utils/liveryAtlasCoverage.ts';
import { assetExportCapabilities } from './readyToPaintExport.ts';
import { markNativeModelExports } from './modelExportMark.ts';
import { requestLiveryPhotoAnalysis, LiveryReferenceUnavailable, LiveryReferenceUnverified } from './liveryStudioV1.ts';
import { inspectNativeGlassAtlas, projectNativeGlass, type NativeGlassProjection, type NativeUvAsset } from './nativeUv.ts';
import { assetBuffer, exportPhotoLivery, type PhotoDictionary, type PhotoTexture } from './photoLiveryNative.ts';
import { decodeWrapPhoto, isPhotoGlass, photoCoordinateGuide, photoVinyl, projectAlignedViewsOnGeometry, projectUvTriangle, referenceSheet, registerWrapPhotos, type PhotoAnalysis, type RegisteredPhoto } from './photoLiveryProjection.ts';

const HEX=/^#[0-9a-f]{6}$/i;
const coord=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;
const normalize=(name:string)=>name.toLowerCase();
const dot=(a:PhotoPoint3,b:PhotoPoint3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const MAX_FILE_BYTES=92*1024*1024;
const MAX_PHOTO_BYTES=4*1024*1024;

const schema = {
  type:'object', required:['baseColor','views'],
  properties:{
    baseColor:{type:'string'},
    views:{type:'array',items:{
      type:'object',required:['photo','view','markers','regions'],properties:{
        photo:{type:'integer'},view:{type:'integer'},
        markers:{type:'array',items:{type:'object',required:['id','x','y'],
          properties:{id:{type:'string'},x:{type:'number'},y:{type:'number'}}}},
        regions:{type:'array',items:{type:'object',required:['surface','outline','colors'],properties:{
          surface:{type:'string',enum:['body','glass']},
          outline:{type:'array',items:{type:'array',items:{type:'number'}}},
          colors:{type:'array',items:{type:'string'}},
        }}},
      },
    }},
  },
};

function readObservation(text:string|undefined):PhotoAnalysis {
  let output: PhotoAnalysis;
  try {output=JSON.parse(text||'');}catch{throw new Error('Gemini did not return usable landmark or artwork data.');}
  if(!output||!HEX.test(output.baseColor)||!Array.isArray(output.views)||output.views.length>6) {
    throw new Error('Gemini did not return usable landmark or artwork data.');
  }
  const views=output.views.filter(view=>view&&Number.isInteger(view.photo)&&view.photo>=1&&view.photo<=6
    &&Number.isInteger(view.view)&&view.view>=1&&view.view<=8&&Array.isArray(view.markers)&&Array.isArray(view.regions))
    .map(view=>({
      ...view,
      markers:view.markers.filter(m=>m&&typeof m.id==='string'&&/^[1-8]-\d\d?$/.test(m.id)&&coord(m.x)&&coord(m.y)).slice(0,16),
      regions:view.regions.filter(r=>r&&['body','glass'].includes(r.surface)&&Array.isArray(r.outline)&&r.outline.length>=3&&r.outline.length<=18
        &&r.outline.every(p=>Array.isArray(p)&&p.length===2&&p.every(coord))
        &&Array.isArray(r.colors)&&r.colors.length>=1&&r.colors.length<=8&&r.colors.every(c=>typeof c==='string'&&HEX.test(c))).slice(0,16),
    }));
  return {baseColor:output.baseColor,views};
}

function readWrapInputs(zip:Uint8Array) {
  if(zip.length>MAX_FILE_BYTES)throw new Error('The photo reconstruction upload is too large.');
  let bytes=0,count=0;
  const seen=new Set<string>();
  const files=unzipSync(zip,{filter:entry=>{
    ++count; bytes+=entry.originalSize;
    if(count>25||bytes>MAX_FILE_BYTES)throw new Error('The photo reconstruction archive is too large.');
    if(!isSafeAssetName(entry.name)||!/^manifest\.json$|\.(yft|ytd|jpeg)$/i.test(entry.name)||seen.has(normalize(entry.name)))throw new Error('Unexpected or duplicate files in the photo reconstruction archive.');
    seen.add(normalize(entry.name));
    return true;
  }});
  const names=Object.keys(files);
  if(new Set(names.map(normalize)).size!==names.length||!files['manifest.json']||files['manifest.json'].length>2048)throw new Error('Invalid photo reconstruction archive.');
  const manifest=JSON.parse(strFromU8(files['manifest.json'])) as {model:string; prompt?:string};
  if(typeof manifest.model!=='string'||!isSafeAssetName(manifest.model)||!/\.yft$/i.test(manifest.model)||!files[manifest.model])throw new Error('Import the active original YFT first.');
  const models=names.filter(name=>/\.yft$/i.test(name)).map(name=>({name,bytes:files[name]}));
  const key=vehicleAssetKey(manifest.model);
  if(models.length>2||!models.some(model=>normalize(model.name)===key+'.yft')
    ||models.some(model=>![key+'.yft',key+'_hi.yft'].includes(normalize(model.name))))throw new Error('Import a matching base YFT, with its original high-detail companion if available.');
  const dictionaries=names.filter(name=>/\.ytd$/i.test(name)).map(name=>({name,bytes:files[name]}));
  if(!dictionaries.length||dictionaries.length>12)throw new Error('Import the original matching YTD.');
  const photos=names.filter(name=>/^reference-[1-6]\.jpeg$/.test(name)).sort().map(name=>files[name]);
  if(!photos.length||photos.some(photo=>photo.length>MAX_PHOTO_BYTES||!usableJpeg(photo)))throw new Error('Upload up to six supported JPEG reference photos.');
  return {models,dictionaries,photos,activeName:manifest.model,prompt:typeof manifest.prompt==='string'?manifest.prompt.trim().slice(0,600):''};
}

// Inspect the embedded dimensions before sending the buffer to the image decoder.
function usableJpeg(bytes:Uint8Array):boolean {
  if(bytes[0]!==255||bytes[1]!==216)return false;
  let i=2;
  while(i+9<bytes.length&&bytes[i]===255){
    while(bytes[i]===255)i++;
    const marker=bytes[i++], span=(bytes[i]<<8)+bytes[i+1];
    if(span<2||i+span>bytes.length)return false;
    if([192,193,194].includes(marker)){
      const height=(bytes[i+3]<<8)+bytes[i+4],width=(bytes[i+5]<<8)+bytes[i+6];
      return width>=256&&height>=160&&width*height<=8_000_000;
    }
    if(marker===218)return false;
    i+=span;
  }
  return false;
}

function findSource(name:string,dictionaries:PhotoDictionary[],key:string) {
  const owner=resolvePaintDictionary(name,dictionaries.map(d=>({name:d.name,textures:d.parsed.textures.map(t=>t.name)})),key);
  return dictionaries.find(d=>d.name===owner)?.parsed.textures.find(t=>normalize(t.name)===normalize(name));
}

function getGlassCandidates(parts:ParsedYftPartGeometry[],photos:RegisteredPhoto[],tolerance:number) {
  const hits=new Map<number,number>();
  const eyes=new Map<number,PhotoPoint3>();
  for(const p of photos){
    if(!p.regions.some(region=>region.surface==='glass'))continue;
    const {camera,depth}=p;
    for(let y=1;y<depth.height;y+=2)for(let x=1;x<depth.width;x+=2){
      const at=y*depth.width+x,id=depth.shape[at];
      if(id<0||!isPhotoGlass(parts[id]))continue;
      const d=depth.depth[at], u=((x+.5)/depth.width-camera.cx)*d/camera.focal;
      const v=(camera.cy-(y+.5)/depth.height)*d/(camera.focal*camera.aspect);
      const point=camera.eye.map((value,i)=>value+d*camera.forward[i]+u*camera.right[i]+v*camera.up[i]) as PhotoPoint3;
      if(!photoVinyl([p],point,id,'glass',tolerance))continue;
      hits.set(id,(hits.get(id)||0)+1); if(!eyes.has(id)) eyes.set(id,camera.right);
    }
  }
  return [...hits].filter(([,n])=>n>=4).sort((a,b)=>b[1]-a[1]).slice(0,16).map(([id])=>({id,right:eyes.get(id)!}));
}

function glassBasis(part:ParsedYftPartGeometry,direction:PhotoPoint3):NativeGlassProjection['basis'] {
  const right:PhotoPoint3=Math.abs(direction[2])>Math.abs(direction[0])?[0,0,Math.sign(direction[2])]:[Math.sign(direction[0]),0,0];
  const up:PhotoPoint3=[0,1,0];
  const basis={right,up,minRight:Infinity,maxRight:-Infinity,minUp:Infinity,maxUp:-Infinity};
  for(let i=0;i<part.positions.length;i+=3){
    const p:[number,number,number]=[part.positions[i],part.positions[i+1],part.positions[i+2]];
    const r=dot(p,right), y=p[1];
    basis.minRight=Math.min(r,basis.minRight); basis.maxRight=Math.max(r,basis.maxRight);
    basis.minUp=Math.min(y,basis.minUp); basis.maxUp=Math.max(y,basis.maxUp);
  }
  return basis;
}

function paintGlassPart(
  output:PhotoTexture, part:ParsedYftPartGeometry, index:number, plan:NativeGlassProjection,
  original:Uint8ClampedArray|undefined, photos:RegisteredPhoto[], tolerance:number,
) {
  const {basis,region}=plan, {width,height,pixels}=output;
  const stockUvs=getTextureUvs(part,'material');
  if(!stockUvs)return 0;
  const offsetFor=(u:number,v:number)=> (Math.min(height-1,Math.floor((1-(v-Math.floor(v)))*height))*width+
    Math.min(width-1,Math.floor((u-Math.floor(u))*width)))*4;
  const used=new Uint8Array(width*height);
  let count=0;
  for(let i=0,n=part.indices?.length??part.positions.length/3;i+2<n;i+=3){
    const indices=[part.indices?.[i]??i,part.indices?.[i+1]??i+1,part.indices?.[i+2]??i+2];
    const p=indices.map(v=>[part.positions[v*3],part.positions[v*3+1],part.positions[v*3+2]] as PhotoPoint3);
    const uv=p.flatMap(point=>[
      region.u+(dot(point,basis.right)-basis.minRight)/(basis.maxRight-basis.minRight)*region.width,
      region.v+(point[1]-basis.minUp)/(basis.maxUp-basis.minUp)*region.height,
    ]) as LiveryAtlasTriangle['uv'];
    projectUvTriangle(uv,width,height,(texel,a,b,c)=>{
      if(used[texel])return;
      used[texel]=1;
      const point=p[0].map((v,axis)=>a*v+b*p[1][axis]+c*p[2][axis]) as PhotoPoint3;
      const color=photoVinyl(photos,point,index,'glass',tolerance);
      const unscaled=original?offsetFor(
        a*stockUvs[indices[0]*2]+b*stockUvs[indices[1]*2]+c*stockUvs[indices[2]*2],
        a*stockUvs[indices[0]*2+1]+b*stockUvs[indices[1]*2+1]+c*stockUvs[indices[2]*2+1]):0;
      const offset=texel*4;
      if(original)pixels.set(original.subarray(unscaled,unscaled+4),offset);
      if(color){
        const alpha=color[3], remainder=pixels[offset+3]/255*(1-alpha), combined=alpha+remainder;
        for(let channel=0;channel<3;channel++)pixels[offset+channel]=(color[channel]*alpha+pixels[offset+channel]*remainder)/combined;
        pixels[offset+3]=combined*255;count++;
      }
    });
  }
  // Padding lives inside the reserved region, beyond the window triangles only.
  const loX=Math.max(0,Math.ceil(region.u*width)), hiX=Math.min(width-1,Math.floor((region.u+region.width)*width));
  const loY=Math.max(0,Math.ceil((1-region.v-region.height)*height)),hiY=Math.min(height-1,Math.floor((1-region.v)*height));
  for(let pass=0;pass<2;pass++){
    const updated=[];
    for(let y=loY+1;y<hiY;y++)for(let x=loX+1;x<hiX;x++){
      const i=y*width+x;
      if(used[i])continue;
      const near=[i-1,i+1,i-width,i+width].find(j=>used[j]);
      if(near===undefined)continue;
      pixels.set(pixels.subarray(near*4,near*4+4),i*4);updated.push(i);
    }
    for(const i of updated)used[i]=1;
  }
  return count;
}

export async function reconstructPhotoLivery(ai:GoogleGenAI|null,zip:Uint8Array,signal:AbortSignal) {
  const input=readWrapInputs(zip);
  if(!ai)throw new LiveryReferenceUnavailable('Photo alignment requires a configured server Gemini API key.');
  if(!(await assetExportCapabilities()).modeA)throw new LiveryReferenceUnavailable('Install the CodeWalker native exporter to reconstruct a downloadable vehicle.');
  const model=input.models.find(a=>a.name===input.activeName)!;
  const geometry=await parseUploadedVehicleBuffer(model.name,assetBuffer(model.bytes));
  if(geometry.extractionMode!=='RSC7_EXACT_GEOMETRY'||!geometry.uvLayoutAnalysis)throw new Error('The vehicle has no independently verifiable native geometry.');
  const dictionaries:PhotoDictionary[]=await Promise.all(input.dictionaries.map(async asset=>({
    ...asset,parsed:await parseRsc7BinaryArchive(asset.name,assetBuffer(asset.bytes)),
  })));
  if(dictionaries.some(d=>!d.parsed.isRsc7||d.parsed.version!==13||!d.parsed.decompressedByteLength))throw new Error('A supplied dictionary is not a readable original YTD.');
  const photos=await Promise.all(input.photos.map(decodeWrapPhoto));
  const {sheet,views,span,landmarkHints}=referenceSheet(geometry.parts);
  const pictures=[sheet,...photos.map(photoCoordinateGuide)].map(image=>({mimeType:'image/jpeg',data:image.toString('base64')}));
  let baseColor = '#FFFFFF';
  let registered: RegisteredPhoto[] = [];
  const analysis=await requestLiveryPhotoAnalysis(ai,[
    'Match real livery photographs to this exact imported vehicle. The first image is a tiled geometric reference, not a photograph. Subsequent images are photos numbered 1 onward.',
    'Some photos may include multiple vehicles or be crops of the same view. Match the body, lights and windows to the mesh and use only that vehicle in each photo, even if it is smaller or behind another vehicle.',
    'For each usable photo choose the closest numbered rendered view. Find the exact feature where each teal dot sits. Report at least eight clearly visible matches when available, with points spread across multiple surfaces. Use the horizontal and vertical photo grid to read x and y as fractions of the entire photo up to three decimals. The x.4 and y.4 lines are exactly 0.4. Omit hidden, cropped and approximate points. Use the view that faces the same direction as the photo.',
    `Landmark hints (left/right edges refer to the rendered tile): ${landmarkHints.join('; ')}`,
    'Outline only visible applied graphics on paint or glass as tightly bounded polygons in the same normalized full-image coordinates. Supply a short list of actual ink RGB hex colors for each shape. Glass includes lettering and decals, not reflections. Paint includes stripes, lettering and emblems. Ignore plates, manufacturer marks, glass reflections, equipment, shadows, background, headlights and temporary glare. Report the solid body paint color as baseColor. Omit unseen artwork and do not synthesize text.',
    'Keep each view to at most 16 markers and 16 regions. Each outline should have 3 to 18 [x,y] pairs and each region should have 1 to 8 colors.',
    input.prompt&&`User context: ${input.prompt}`,
  ].filter(Boolean).join('\n'),pictures,schema,signal,(value)=>{
    let observation: PhotoAnalysis;
    try { observation = readObservation(value); } catch { return false; }
    registered = registerWrapPhotos(photos, observation, views, geometry.parts)
      .filter(photo => photo.regions.length > 0);
    baseColor = observation.baseColor;
    return registered.length > 0;
  }).catch(error => {
    if (error instanceof LiveryReferenceUnverified) {
      throw new Error('No photo passed the 3D alignment check. Your photos are still selected. Try clear front and rear three-quarter views showing only this vehicle, or open Photo concept options for an editable draft.');
    }
    throw error;
  });
  signal.throwIfAborted();
  const notices:string[]=[];
  if(registered.length<photos.length)notices.push(`${photos.length-registered.length} photo(s) did not have a verified camera alignment.`);
  const tolerance=span*.017;
  const bodyTargets=geometry.uvLayoutAnalysis.paintableTextureTargets || [];
  const textures:PhotoTexture[]=[];
  const bodyCounts:Array<{texture:string;pixels:number}>=[];
  const byId=new Map(geometry.parts.map((part,index)=>[part.id,index]));
  const wantsBody=registered.some(photo=>photo.regions.some(region=>region.surface==='body'));
  if(wantsBody)for(const item of bodyTargets.slice(0,8)){
    const name=item.textureName;
    if(!isSafeTextureName(name))continue;
    const status=validateLiveryStudioTarget(geometry.parts,geometry.uvLayoutAnalysis,name,[]);
    if(!status.canBake||normalize(status.targetTextureName||'')!==normalize(name)){
      notices.push(`Paint ${name} skipped because its authored UVs cannot be painted independently.`);continue;
    }
    const source=findSource(name,dictionaries,vehicleAssetKey(model.name));
    const width=source?.width??2048,height=source?.height??2048;
    if(width>4096||height>4096||width%4||height%4){notices.push(`Paint ${name} has unsupported native texture dimensions.`);continue;}
    let projected=0;
    const baked=bakeLiveryStudioConcept({
      id:'aligned',title:'Photo wrap',subtitle:'',rationale:'',baseColor,
      accentColor:'#FFFFFF',secondaryColor:'#FFFFFF',stripes:[],texts:[],photoMatch:true,
    },geometry.parts,geometry.uvLayoutAnalysis,name,[],{
      targetDimensions:{width,height},sourcePixels:source?.rgbaPixels?new Uint8ClampedArray(source.rgbaPixels):undefined,
      samplePhoto:(part,point)=>{
        const sampled=photoVinyl(registered,point,byId.get(part)??-1,'body',tolerance);
        if(sampled)projected++;
        return sampled;
      },
    });
    if(projected>=24){
      textures.push({name,width,height,pixels:baked.pixels,surface:'body'});
      bodyCounts.push({texture:name,pixels:projected});
    }
  }
  if(wantsBody&&!bodyCounts.length)notices.push('The photographed graphics did not land on a usable native body paint atlas.');

  const glassCounts:Array<{part:string;texture:string;pixels:number;model:string}>=[];
  const patched=new Map(input.models.map(asset=>[asset.name,asset]));
  const wantsGlass=registered.some(p=>p.regions.some(r=>r.surface==='glass'));
  const meshes=[{name:model.name,parts:geometry.parts,views:registered}];
  if(wantsGlass)for(const companion of input.models.filter(a=>a.name!==model.name)){
    try {
      const other=await parseUploadedVehicleBuffer(companion.name,assetBuffer(companion.bytes));
      if(other.extractionMode!=='RSC7_EXACT_GEOMETRY')throw new Error('The companion has no verified geometry.');
      meshes.push({name:companion.name,parts:other.parts,views:projectAlignedViewsOnGeometry(registered,other.parts)});
    }catch(error){notices.push(`The windows of ${companion.name} were skipped. ${error instanceof Error?error.message:''}`);}
  }
  const groups=new Map<string,Array<{mesh:typeof meshes[number];id:number;right:PhotoPoint3}>>();
  if(wantsGlass)for(const mesh of meshes){
    const candidates=getGlassCandidates(mesh.parts,mesh.views,tolerance);
    if(!candidates.length)notices.push(`No window artwork projected onto a visible, supported glass part of ${mesh.name}.`);
    for(const candidate of candidates){
      const name=mesh.parts[candidate.id].diffuseTextureName!;
      if(!isSafeTextureName(name))continue;
      const group=groups.get(name)||[]; group.push({mesh,...candidate}); groups.set(name,group);
    }
  }
  for(const [name,group] of [...groups].slice(0,6)){
    signal.throwIfAborted();
    try {
      const atlas=await inspectNativeGlassAtlas([...patched.values()],[{textureName:name,count:Math.min(16,group.length)}]);
      const regions=atlas[normalize(name)]||[];
      if(!regions.length)throw new Error('The original glass atlas has no safe room for an independent decal.');
      const source=findSource(name,dictionaries,vehicleAssetKey(model.name));
      const width=source?.width??1024,height=source?.height??1024;
      if(width>4096||height>4096||width%4||height%4)throw new Error('Unsupported glass texture dimensions.');
      const original=source?.rgbaPixels?new Uint8ClampedArray(source.rgbaPixels):undefined;
      const pixels=original?.slice()||new Uint8ClampedArray(width*height*4);
      if(!original)for(let i=0;i<pixels.length;i+=4)pixels.set([27,39,57,237],i);
      const result:PhotoTexture={name,width,height,pixels,surface:'glass'};
      const counts:typeof glassCounts=[];
      let tile=0;
      for(const mesh of meshes){
        const plans:NativeGlassProjection[]=[], local:typeof glassCounts=[];
        const target:PhotoTexture={...result,pixels:result.pixels.slice()};
        for(const candidate of group.filter(entry=>entry.mesh===mesh)){
          if(tile>=regions.length)break;
          const {id,right}=candidate,part=mesh.parts[id], region=regions[tile++];
          const plan={partId:part.id,textureName:name,region,basis:glassBasis(part,right)};
          if(plan.basis.maxRight-plan.basis.minRight<1e-6||plan.basis.maxUp-plan.basis.minUp<1e-6)continue;
          const painted=paintGlassPart(target,part,id,plan,original,mesh.views,tolerance);
          if(painted>=24){plans.push(plan);local.push({part:part.id,texture:name,pixels:painted,model:mesh.name});}
        }
        if(!plans.length)continue;
        try {
          const output=await projectNativeGlass(patched.get(mesh.name)!,plans,[...patched.values()].filter(a=>a.name!==mesh.name));
          patched.set(mesh.name,output.asset);
          result.pixels=target.pixels;
          counts.push(...local);
        }catch(error){notices.push(`Glass ${name} skipped on ${mesh.name}. ${error instanceof Error?error.message:''}`);}
      }
      if(!counts.length)throw new Error('The independently mapped window did not resolve enough validated decal pixels.');
      textures.push(result);
      glassCounts.push(...counts);
      if(counts.length<group.length)notices.push(`Some glass parts using ${name} could not be separated or observed clearly.`);
      if(!original)notices.push(`${name} was missing from the imported YTD. Its external glass slot uses a neutral tinted background.`);
    }catch(error){notices.push(`Glass ${name} skipped. ${error instanceof Error?error.message:'The native projection could not be verified.'}`);}
  }
  if(!textures.length)throw new Error(notices[0]||'No editable artwork landed on the authored surfaces of this vehicle.');
  const native=await exportPhotoLivery(model.name,[...patched.values()],dictionaries,textures,signal);
  signal.throwIfAborted();
  const exportMarks=await markNativeModelExports(native.files);
  signal.throwIfAborted();
  const report={
    model:analysis.model,thinkingLevel:analysis.thinkingLevel,activeModel:model.name,photos:photos.length,
    aligned:registered.map(p=>({photo:p.index,inliers:p.camera.inliers,errorPx:Math.round(p.camera.medianError*p.photograph.width*10)/10})),
    body:bodyCounts,glass:glassCounts,notices,validation:native.validation,exportMarks,
  };
  native.files['photo-wrap-report.json']=strToU8(JSON.stringify(report,null,2));
  return {bytes:zipSync(native.files,{level:1}),filename:`${vehicleAssetKey(model.name)}-photo-wrap.zip`};
}
