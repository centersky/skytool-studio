import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { ParsedYftPartGeometry } from '../src/utils/yftMeshParser.ts';
import { rasterizeLiveryUv, type LiveryAtlasTriangle } from '../src/utils/liveryAtlasCoverage.ts';
import { fitPhotoCamera, projectPhotoPoint, type PhotoCamera, type PhotoPoint2, type PhotoPoint3 } from '../src/utils/photoCameraFit.ts';

const dot = (a: PhotoPoint3, b: PhotoPoint3) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub = (a: PhotoPoint3, b: PhotoPoint3): PhotoPoint3 => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const cross = (a: PhotoPoint3, b: PhotoPoint3): PhotoPoint3 => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = (a: PhotoPoint3): PhotoPoint3 => { const length = Math.hypot(...a) || 1; return [a[0]/length,a[1]/length,a[2]/length]; };

export const isPhotoGlass = (part: ParsedYftPartGeometry) => /^vehicle_vehglass(?:\.sps)?$/i.test(part.authoredShader || '') && !!part.diffuseTextureName;
export interface PhotoRead { data: Uint8ClampedArray; width: number; height: number }
export interface PhotoRegion { surface: 'body' | 'glass'; outline: PhotoPoint2[]; colors: string[] }
export interface PhotoObservation { photo: number; view: number; markers: { id: string; x: number; y: number }[]; regions: PhotoRegion[] }
export interface PhotoAnalysis { baseColor: string; views: PhotoObservation[] }
export type PhotoInk = [number,number,number,number];
interface DepthBuffer { width: number; height: number; depth: Float32Array; shape: Int32Array; points?: Float32Array; shade?: Uint8Array }
interface ReferenceView { angle: number; landmarks: Map<string, PhotoPoint3> }

export async function decodeWrapPhoto(bytes: Uint8Array): Promise<PhotoRead> {
  const image = await loadImage(Buffer.from(bytes));
  if (image.width < 256 || image.height < 160 || image.width * image.height > 8_000_000) {
    throw new Error('Reference images must show the vehicle at a usable size.');
  }
  const scale = Math.min(1, 1500/Math.max(image.width,image.height));
  const width = Math.round(image.width*scale), height = Math.round(image.height*scale);
  const context = createCanvas(width,height).getContext('2d');
  context.drawImage(image, 0,0,width,height);
  return { data: context.getImageData(0,0,width,height).data, width, height };
}

// Show the vision model normalized coordinates. The projection still samples the untouched photo.
export function photoCoordinateGuide(photo: PhotoRead): Buffer {
  const { width, height } = photo;
  const canvas = createCanvas(width, height), context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  image.data.set(photo.data);
  context.putImageData(image, 0, 0);
  const labelSize = Math.max(12, Math.round(width / 65));
  context.font = `bold ${labelSize}px sans-serif`;
  context.lineWidth = 2;
  for (let i = 1; i < 10; i++) {
    const x = width * i / 10, y = height * i / 10;
    context.strokeStyle = '#091317aa';
    context.beginPath();
    context.moveTo(x, 0); context.lineTo(x, height);
    context.moveTo(0, y); context.lineTo(width, y);
    context.stroke();
    context.setLineDash([3, 5]);
    context.strokeStyle = '#a4f5ffcc';
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = '#e6fcff';
    context.strokeStyle = '#091317';
    for (const [label, left, top] of [
      [`x.${i}`, x + 3, labelSize + 1], [`x.${i}`, x + 3, height - 3],
      [`y.${i}`, 3, y - 3], [`y.${i}`, width - labelSize * 2, y - 3],
    ] as const) {
      context.strokeText(label, left, top);
      context.fillText(label, left, top);
    }
  }
  return canvas.toBuffer('image/jpeg', 87);
}

function rasterizeModel(parts: ParsedYftPartGeometry[], camera: PhotoCamera, width: number, height: number, reference = false): DepthBuffer {
  const depth = new Float32Array(width * height).fill(Infinity);
  const shape = new Int32Array(width * height).fill(-1);
  const points = reference ? new Float32Array(width*height*3) : undefined;
  const shade = reference ? new Uint8Array(width*height) : undefined;
  const light = unit([.4,.85,.53]);
  for (const [partIndex, part] of parts.entries()) {
    const positions = part.positions;
    const projected = new Float32Array(positions.length);
    for (let i=0; i<positions.length; i+=3) {
      const xy = projectPhotoPoint(camera, [positions[i], positions[i+1], positions[i+2]]);
      projected[i] = xy?.x ?? NaN;
      projected[i+1] = 1-(xy?.y ?? NaN);
      projected[i+2] = xy ? 1/xy.depth : 0;
    }
    const indices = part.indices;
    const count = indices ? indices.length : positions.length/3;
    for (let i=0; i+2<count; i+=3) {
      const a = (indices?.[i] ?? i)*3, b = (indices?.[i+1] ?? i+1)*3, c = (indices?.[i+2] ?? i+2)*3;
      const az = projected[a+2], bz = projected[b+2], cz = projected[c+2];
      if (!az || !bz || !cz) continue;
      const uv = [projected[a],projected[a+1],projected[b],projected[b+1],projected[c],projected[c+1]] as LiveryAtlasTriangle['uv'];
      // Photo rasterization clips at the view boundary. triangles do not wrap here.
      renderTriangle(uv, width, height, (pixel, wa, wb, wc) => {
        const k = wa*az+wb*bz+wc*cz;
        const d = 1/k;
        if (d>=depth[pixel]) return;
        depth[pixel] = d;
        shape[pixel] = partIndex;
        if (points && shade) {
          for(let axis=0;axis<3;axis++) points[pixel*3+axis] =
            (positions[a+axis]*wa*az+positions[b+axis]*wb*bz+positions[c+axis]*wc*cz)/k;
          const ab = [positions[b]-positions[a],positions[b+1]-positions[a+1],positions[b+2]-positions[a+2]] as PhotoPoint3;
          const ac = [positions[c]-positions[a],positions[c+1]-positions[a+1],positions[c+2]-positions[a+2]] as PhotoPoint3;
          const reflect = part.category === 'wheel' ? 45 : isPhotoGlass(part) ? 92 : part.isLiveryPaint ? 155 : 110;
          shade[pixel] = reflect+Math.round(52*Math.abs(dot(unit(cross(ab,ac)),light)));
        }
      });
    }
  }
  return { width, height, depth, shape, points, shade };
}

function renderTriangle(uv: LiveryAtlasTriangle['uv'], width: number, height: number, visit: (pixel:number,a:number,b:number,c:number)=>void) {
  const [u0,v0,u1,v1,u2,v2] = uv;
  const ax=u1-u0, ay=v1-v0, bx=u2-u0, by=v2-v0;
  const det=ax*by-ay*bx;
  if (Math.abs(det)<1e-13) return;
  const x0=Math.max(0,Math.floor(Math.min(u0,u1,u2)*width)), x1=Math.min(width-1,Math.ceil(Math.max(u0,u1,u2)*width));
  const y0=Math.max(0,Math.floor((1-Math.max(v0,v1,v2))*height)), y1=Math.min(height-1,Math.ceil((1-Math.min(v0,v1,v2))*height));
  for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){
    const u=(x+.5)/width-u0, v=1-(y+.5)/height-v0;
    const b=(u*by-v*bx)/det,c=(ax*v-ay*u)/det;
    if(b>=-1e-6&&c>=-1e-6&&b+c<=1+1e-6) visit(y*width+x,1-b-c,b,c);
  }
}

const referenceAngles = [0,.82,Math.PI/2,2.4,Math.PI,-2.4,-Math.PI/2,-.82];
export function referenceSheet(parts: ParsedYftPartGeometry[]) {
  const extents = [[Infinity,-Infinity],[Infinity,-Infinity],[Infinity,-Infinity]];
  let geometryCount = 0;
  for (const part of parts) {
    geometryCount += (part.indices?.length ?? part.positions.length/3)/3;
    for(let i=0; i<part.positions.length;i++){
      const limits=extents[i%3];
      limits[0]=Math.min(limits[0],part.positions[i]); limits[1]=Math.max(limits[1],part.positions[i]);
    }
  }
  if (!geometryCount || geometryCount>650_000) throw new Error('The active model exceeds the photo registration geometry budget.');
  const centre = extents.map(([lo,hi])=>(lo+hi)/2) as PhotoPoint3;
  const span = Math.max(...extents.map(([lo,hi])=>hi-lo));
  const width=330,height=210;
  const sheet=createCanvas(width*4,height*2), context=sheet.getContext('2d');
  const views: ReferenceView[]=[];
  const landmarkHints: string[] = [];
  for(const [index,angle] of referenceAngles.entries()){
    const back=unit([Math.sin(angle),.25,Math.cos(angle)]);
    const eye=centre.map((v,i)=>v+back[i]*span*2) as PhotoPoint3;
    const right=unit(cross([0,1,0],back)), up=unit(cross(back,right));
    const camera: PhotoCamera = { eye,right,up,forward:unit(sub(centre,eye)), cx:.5,cy:.5,
      focal:1.66,aspect:width/height,medianError:0,inliers:0 };
    const rendered=rasterizeModel(parts,camera,width,height,true);
    const ox=index%4*width,oy=Math.floor(index/4)*height;
    const image=context.createImageData(width,height);
    for(let i=0;i<rendered.shape.length;i++){
      const part=parts[rendered.shape[i]], grey=rendered.shade![i] || 27, at=i*4;
      image.data.set(part && isPhotoGlass(part) ? [grey-12,grey+5,grey+20,255] : [grey,grey,grey,255],at);
    }
    context.putImageData(image,ox,oy);
    context.fillStyle='#eddf90'; context.font='bold 15px sans-serif'; context.fillText(`View ${index+1}`,ox+9,oy+18);
    const landmarks=new Map<string,PhotoPoint3>(), picked: PhotoPoint2[]=[];
    const candidates: Array<{x:number;y:number;score:number;hint?:string}>=[];
    const featurePixels=new Map<number,Array<PhotoPoint2>>();
    for(let y=23;y<height;y+=2)for(let x=0;x<width;x+=2){
      const id=rendered.shape[y*width+x], part=parts[id];
      if(!part||!(/^(windscreen|headlight|taillight|window)/i.test(part.boneName)||part.category==='wheel'))continue;
      const pixels=featurePixels.get(id)||[]; pixels.push([x,y]); featurePixels.set(id,pixels);
    }
    for(const [id,pixels] of featurePixels){
      if(pixels.length<20)continue;
      const lowX=Math.min(...pixels.map(p=>p[0])), highX=Math.max(...pixels.map(p=>p[0]));
      const lowY=Math.min(...pixels.map(p=>p[1])), highY=Math.max(...pixels.map(p=>p[1]));
      const centre:[number,number]=[(lowX+highX)/2,(lowY+highY)/2];
      const targetPoints=parts[id].category==='wheel'?[centre]
        : /^windscreen/.test(parts[id].boneName)?[[lowX,highY],[highX,highY],[lowX,lowY],[highX,lowY]]
        : [[lowX,centre[1]],[highX,centre[1]]];
      for(const [point,[x,y]] of targetPoints.entries()){
        const [u,v]=pixels.reduce((best,p)=>Math.hypot(p[0]-x,p[1]-y)<Math.hypot(best[0]-x,best[1]-y)?p:best);
        const part = parts[id];
        const hint = part.category === 'wheel' ? 'visible wheel center'
          : /^windscreen/.test(part.boneName) ? `${part.boneName} ${['lower-left','lower-right','upper-left','upper-right'][point]} glass corner`
          : `${part.boneName} ${point ? 'right' : 'left'} visible edge`;
        candidates.push({x:u,y:v,score:13+(part.category==='wheel'?1:0),hint});
      }
    }
    // Sample visible corners distributed over the model. A usable point must sit on a real mesh.
    for(let y=29;y<height-10;y+=3) for(let x=14;x<width-14;x+=3){
      const p=y*width+x, id=rendered.shape[p];
      if(id<0)continue;
      const neighbours=[p-5,p+5,p-5*width,p+5*width];
      const horizontal=Number(rendered.shape[neighbours[0]]!==id)+Number(rendered.shape[neighbours[1]]!==id);
      const vertical=Number(rendered.shape[neighbours[2]]!==id)+Number(rendered.shape[neighbours[3]]!==id);
      if(!horizontal||!vertical)continue;
      const silhouette=neighbours.filter(at=>rendered.shape[at]<0).length;
      if(/^(extra|siren|emissive)/i.test(parts[id].boneName))continue;
      candidates.push({x,y,score:2*horizontal+2*vertical + (silhouette===0?2:0) - Math.abs(silhouette-1)*.6});
    }
    candidates.sort((a,b)=>b.score-a.score);
    for(const {x,y,hint} of candidates){
      if(picked.some(([u,v])=>Math.hypot(u-x,v-y)<18))continue;
      const at=(y*width+x)*3;
      const id=`${index+1}-${picked.length+1}`;
      picked.push([x,y]); landmarks.set(id,[rendered.points![at],rendered.points![at+1],rendered.points![at+2]]);
      if (hint) landmarkHints.push(`${id} ${hint}`);
      context.fillStyle='#76f3d9'; context.fillRect(ox+x-2,oy+y-2,4,4);
      context.font='bold 9px sans-serif'; context.lineWidth=2; context.strokeStyle='#131b1a';
      context.strokeText(id,ox+x+4,oy+y-3); context.fillText(id,ox+x+4,oy+y-3);
      if(picked.length===16)break;
    }
    views.push({angle,landmarks});
  }
  if(!views.some(view=>view.landmarks.size>=6)) throw new Error('There are too few distinctive landmarks on this geometry.');
  return { sheet:sheet.toBuffer('image/jpeg',82), views, span, landmarkHints };
}

function polygonContains(x:number,y:number, polygon:PhotoPoint2[]) {
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [a,b]=polygon[i], [c,d]=polygon[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
  }
  return inside;
}

export interface RegisteredPhoto {
  index:number;
  camera:PhotoCamera;
  depth:DepthBuffer;
  photograph:PhotoRead;
  regions: Array<PhotoRegion & { palette:PhotoPoint3[]; bounds:[number,number,number,number]; lightLimit?:number }>;
}
const color = (hex:string):PhotoPoint3 => [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];
export function registerWrapPhotos(photos:PhotoRead[], analysis:PhotoAnalysis, views:ReferenceView[], parts:ParsedYftPartGeometry[]):RegisteredPhoto[] {
  const accepted:RegisteredPhoto[]=[];
  for(const {photo,view,markers,regions} of analysis.views){
    if(accepted.some(item=>item.index===photo))continue;
    const target=photos[photo-1], reference=views[view-1];
    if(!target||!reference)continue;
    const used=new Set<string>();
    const matches=markers.flatMap(({id,x,y})=>{
      const world=reference.landmarks.get(id);
      if(!world||used.has(id))return [];
      used.add(id);
      return [{ world, photo:[x,y] as PhotoPoint2 }];
    });
    const camera=fitPhotoCamera(matches,target.width/target.height,reference.angle);
    if(!camera)continue;
    const width=Math.min(370,target.width), height=Math.max(1,Math.round(width*target.height/target.width));
    const depth=rasterizeModel(parts,camera,width,height);
    accepted.push({ index:photo,camera,depth,photograph:target,regions:regions.map(region=>{
      const xs=region.outline.map(p=>p[0]),ys=region.outline.map(p=>p[1]);
      const bounds:[number,number,number,number]=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
      const palette=region.colors.map(color);
      let lightLimit:number|undefined;
      if(palette.some(ink=>Math.max(...ink)<110&&Math.max(...ink)-Math.min(...ink)<35)){
        const lights:number[]=[];
        for(let v=1;v<16;v++)for(let u=1;u<20;u++){
          const x=bounds[0]+(bounds[2]-bounds[0])*u/20,y=bounds[1]+(bounds[3]-bounds[1])*v/16;
          if(!polygonContains(x,y,region.outline))continue;
          const at=(Math.floor(y*(target.height-1))*target.width+Math.floor(x*(target.width-1)))*4;
          lights.push((target.data[at]+target.data[at+1]+target.data[at+2])/3);
        }
        lights.sort((a,b)=>a-b);
        if(lights.length)lightLimit=lights[Math.floor((lights.length-1)*.70)]-20;
      }
      return {...region,palette,bounds,lightLimit};
    }) });
  }
  return accepted;
}

export function projectAlignedViewsOnGeometry(photos:RegisteredPhoto[],parts:ParsedYftPartGeometry[]):RegisteredPhoto[] {
  const faceCount=parts.reduce((sum,part)=>sum+(part.indices?.length??part.positions.length/3)/3,0);
  if(faceCount>650_000)throw new Error('The companion exceeds the glass projection geometry budget.');
  return photos.filter(photo=>photo.regions.some(region=>region.surface==='glass')).map(photo=>({
    ...photo,
    depth:rasterizeModel(parts,photo.camera,photo.depth.width,photo.depth.height),
  }));
}

/** Classify sampled vinyl through its local polygon, palette, actual visible mesh and depth.
 * The body color, photo background, lamps and plates are not used as a texture source. */
export function photoVinyl(photos:RegisteredPhoto[], point:PhotoPoint3, partIndex:number, surface:PhotoRegion['surface'], tolerance:number):PhotoInk | undefined {
  let best: { area:RegisteredPhoto['regions'][number][]; photo:PhotoRead; x:number; y:number } | undefined;
  let bestScore=-Infinity;
  for(const {camera,depth,regions,photograph} of photos){
    const mapped=projectPhotoPoint(camera,point);
    if(!mapped||mapped.x<0||mapped.y<0||mapped.x>=1||mapped.y>=1)continue;
    const {x,y}=mapped;
    const pixel=Math.floor(y*depth.height)*depth.width+Math.floor(x*depth.width);
    if(depth.shape[pixel]!==partIndex||Math.abs(depth.depth[pixel]-mapped.depth)>tolerance)continue;
    const area=regions.filter(r=>r.surface===surface&&x>=r.bounds[0]&&y>=r.bounds[1]&&x<=r.bounds[2]&&y<=r.bounds[3]&&polygonContains(x,y,r.outline));
    if(!area.length)continue;
    // Choose the trusted view before looking at ink pixels. Unioning colors across
    // loosely aligned photos produces doubled lettering and fringes.
    const score=Math.log(photograph.width*camera.focal/mapped.depth)-camera.medianError*45;
    if(score>bestScore){best={area,photo:photograph,x,y};bestScore=score;}
  }
  if(!best)return undefined;
  const {photo,x,y,area}=best;
  const sx=x*(photo.width-1), sy=y*(photo.height-1), i=Math.floor(sx), j=Math.floor(sy);
  const a=(j*photo.width+i)*4,b=(j*photo.width+Math.min(i+1,photo.width-1))*4;
  const c=(Math.min(j+1,photo.height-1)*photo.width+i)*4,d=c+b-a;
  const dx=sx-i,dy=sy-j;
  const rgb:[number,number,number]=[0,1,2].map(channel=>
    (photo.data[a+channel]*(1-dx)+photo.data[b+channel]*dx)*(1-dy)+
    (photo.data[c+channel]*(1-dx)+photo.data[d+channel]*dx)*dy
  ) as PhotoPoint3;
  const light=(rgb[0]+rgb[1]+rgb[2])/3,chroma=Math.max(...rgb)-Math.min(...rgb);
  let closest:PhotoPoint3|undefined, distance=63;
  for(const region of area)for(const shade of region.palette){
    const ink=(shade[0]+shade[1]+shade[2])/3, tint=Math.max(...shade)-Math.min(...shade);
    const whiteGlass=surface==='glass'&&ink>=183&&tint<32;
    const darkInk=ink<110&&tint<35&&region.lightLimit!==undefined;
    if(whiteGlass&&light<Math.max(145,ink*.62))continue;
    if(darkInk&&(light>region.lightLimit!||light>Math.min(132,ink+88)))continue;
    let delta:number;
    if(whiteGlass)delta=Math.abs(ink-light)*.42+chroma*.7;
    else if(tint>=45){
      if(chroma<Math.max(23,tint*.24))continue;
      const hue=Math.hypot(...rgb.map((value,k)=>(value-light)/chroma-(shade[k]-ink)/tint));
      delta=hue*120+Math.abs(ink-light)*.30+Math.abs(tint-chroma)*.15;
    }else if(darkInk)delta=Math.abs(ink-light)*.56+chroma*.38;
    else delta=Math.hypot(rgb[0]-shade[0],rgb[1]-shade[1],rgb[2]-shade[2]);
    if(delta<distance){distance=delta;closest=shade;}
  }
  return closest?[...closest,Math.min(1,(63-distance)/17)]:undefined;
}

export function projectUvTriangle(uv:LiveryAtlasTriangle['uv'], width:number,height:number, visit:(pixel:number,a:number,b:number,c:number)=>void){
  rasterizeLiveryUv(uv,width,height,(i,a,b,c,_u,_v,tiled)=>{if(!tiled)visit(i,a,b,c);});
}
