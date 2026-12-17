import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runNativeAssetTool } from './nativeAssetTool.ts';
import { buildBgraMipChain } from './readyToPaintExport.ts';
import { parseRsc7BinaryArchive, rageJoaat } from '../src/utils/rsc7BinaryParser.ts';
import { resolvePaintDictionary, vehicleAssetKey } from '../src/utils/readyToPaint.ts';
import type { NativeUvAsset } from './nativeUv.ts';

export type PhotoDictionary = NativeUvAsset & { parsed:Awaited<ReturnType<typeof parseRsc7BinaryArchive>> };
export interface PhotoTexture {name:string; width:number; height:number; pixels:Uint8ClampedArray; surface:'body'|'glass'}
interface NativeReference { texture:string; shaderHash:number; samplerHash:number; embedded:boolean }
export const assetBuffer = (bytes:Uint8Array) => bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
const hash = (data:Uint8Array) => createHash('sha256').update(data).digest('hex');
const normalName=(name:string)=>name.toLowerCase();
const PAINT_SAMPLERS = new Set(['DiffuseSampler','DiffuseSampler2','DiffuseSampler3','TextureSampler','diffuseTex'].map(rageJoaat));
const bodyShaderHashes = new Set(Array.from({length:9},(_,i)=>[`vehicle_paint${i+1}`,`vehicle_paint${i+1}.sps`,`vehicle_paint${i+1}_lvr.sps`]).flat().map(rageJoaat));
const windowShaderHashes = new Set(['vehicle_vehglass','vehicle_vehglass.sps'].map(rageJoaat));

export async function exportPhotoLivery(
  activeName:string, models:NativeUvAsset[], dictionaries:PhotoDictionary[], textures:PhotoTexture[], signal:AbortSignal
) {
  const files:Record<string,Uint8Array> = Object.create(null);
  const work=await mkdtemp(path.join(tmpdir(),'skytool-photo-wrap-'));
  try {
    const modelPaths=[];
    for (const [i,model] of models.entries()) {
      const file=path.join(work,`model-${i}.yft`);
      await writeFile(file,model.bytes); modelPaths.push(file); files[model.name]=model.bytes;
    }
    const inventoryJob=path.join(work,'inspect.json'), inventoryReport=path.join(work,'models.json');
    await writeFile(inventoryJob,JSON.stringify({models:modelPaths,dictionaries:[]}));
    await runNativeAssetTool(inventoryJob,inventoryReport);
    signal.throwIfAborted();
    const inventory=JSON.parse(await readFile(inventoryReport,'utf8')) as {
      models:Array<{sha256:string; skeletonFingerprint:string; textureReferences:NativeReference[]}>
    };
    if(inventory.models?.length!==models.length||inventory.models.some((entry,i)=>entry.sha256!==hash(models[i].bytes))
       ||new Set(inventory.models.map(entry=>entry.skeletonFingerprint)).size!==1) throw new Error('The staged vehicle or its high-detail companion could not be independently verified.');
    const ownerList=dictionaries.map(d=>({name:d.name,textures:d.parsed.textures.map(t=>t.name)}));
    const jobs=[];
    for(const [index,dictionary] of dictionaries.entries()){
      const input=path.join(work,`source-${index}.ytd`),output=path.join(work,`wrapped-${index}.ytd`);
      const updates=[];
      for(const [i,t] of textures.entries()){
        if(resolvePaintDictionary(t.name,ownerList,vehicleAssetKey(activeName))!==dictionary.name)continue;
        const refs=inventory.models.flatMap(entry=>entry.textureReferences.filter(r=>normalName(r.texture)===normalName(t.name)));
        const valid=t.surface==='glass'
          ? (r:NativeReference)=>windowShaderHashes.has(r.shaderHash)&&r.samplerHash===rageJoaat('DiffuseSampler')
          : (r:NativeReference)=>bodyShaderHashes.has(r.shaderHash)&&PAINT_SAMPLERS.has(r.samplerHash);
        if(!refs.length||!refs.every(r=>!r.embedded&&valid(r)))throw new Error(`${t.name} has an embedded or unrelated material binding and cannot be overwritten.`);
        const mips=buildBgraMipChain(t.pixels,t.width,t.height);
        const file=path.join(work,`image-${i}.bgra`); await writeFile(file,mips.bytes);
        updates.push({name:t.name,width:t.width,height:t.height,file,levels:mips.levels});
      }
      if(updates.length){
        await writeFile(input,dictionary.bytes); jobs.push({input,output,updates,name:dictionary.name});
      }else files[dictionary.name]=dictionary.bytes;
    }
    const job=path.join(work,'textures.json'), report=path.join(work,'round-trip.json');
    await writeFile(job,JSON.stringify({models:[],dictionaries:jobs}));
    await runNativeAssetTool(job,report);
    signal.throwIfAborted();
    const independent=JSON.parse(await readFile(report,'utf8')) as {
      protocolVersion:number; dictionaries:Array<{sha256:string;textures:Array<{name:string;updated:boolean;sha256:string;originalSha256:string|null}>}>
    };
    if(independent.protocolVersion!==2||independent.dictionaries.length!==jobs.length)throw new Error('The native encoder did not produce a verified texture dictionary.');
    for(const [i,job] of jobs.entries()){
      const bytes=await readFile(job.output), verified=independent.dictionaries[i];
      if(verified.sha256!==hash(bytes)||verified.textures.some(t=>!t.updated&&t.sha256!==t.originalSha256)){
        throw new Error('Texture dictionary validation failed.');
      }
      const reopened=await parseRsc7BinaryArchive(job.name,assetBuffer(bytes));
      for(const update of job.updates){
        const result=reopened.textures.find(t=>normalName(t.name)===normalName(update.name));
        if(!result?.rgbaPixels||result.width!==update.width||result.height!==update.height)throw new Error(`The native texture ${update.name} could not be reloaded.`);
      }
      files[job.name]=bytes;
    }
    return {files,validation:{reader:'CodeWalker.Core',dictionaries:independent.dictionaries}};
  }finally{await rm(work,{recursive:true,force:true});}
}
