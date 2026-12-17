import { useEffect, useRef, useState } from 'react';
import { Camera, Download, Eye, RotateCcw } from 'lucide-react';
import { requestAlignedPhotoWrap } from '../utils/liveryStudioV1Client';
import { vehicleAssetKey, type OriginalVehicleAsset } from '../utils/readyToPaint';

type WrapResult=Awaited<ReturnType<typeof requestAlignedPhotoWrap>>;
const mainButton='px-2.5 py-1.5 rounded bg-[#4772B3] hover:bg-[#5684C4] disabled:opacity-40 text-white inline-flex items-center gap-1.5';
const minorButton='px-2 py-1 rounded bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40 text-[#EEEEEE] inline-flex items-center gap-1';

export function AlignedPhotoWrap({model,assets,photos,prompt,disabled,onBusyChange,onStart,onOpen}:{
  model:string;assets:OriginalVehicleAsset[];photos:File[];prompt:string;disabled:boolean;
  onBusyChange:(busy:boolean)=>void;onStart:()=>void;onOpen:(files:File[])=>Promise<void>;
}) {
  const [busy,setBusy]=useState(false),[opening,setOpening]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState<{wrap:WrapResult;originals:File[]}|null>(null);
  const [showingResult,setShowingResult]=useState(false);
  const request=useRef<AbortController|null>(null);
  const modelKey=vehicleAssetKey(model);
  useEffect(()=>{
    return ()=>{
      request.current?.abort();
      onBusyChange(false);
    };
  },[assets,photos,model,onBusyChange]);
  useEffect(()=>{
    setError('');
    setResult(null);
    setShowingResult(false);
  },[photos,modelKey]);
  const validAssets=assets.filter(asset=>/\.(yft|ytd)$/i.test(asset.name));
  const ready=validAssets.some(asset=>asset.name===model&&/\.yft$/i.test(asset.name))
    &&validAssets.some(asset=>/\.ytd$/i.test(asset.name));

  const reconstruct=async()=>{
    if(request.current||disabled||!ready||!photos.length||showingResult)return;
    const controller=new AbortController();request.current=controller;
    onStart();
    setBusy(true);onBusyChange(true);setError('');
    try {
      const wrap=await requestAlignedPhotoWrap(model,validAssets,photos,prompt,controller.signal);
      setResult({wrap,originals:validAssets.map(asset=>new File([asset.buffer],asset.name))});
    }catch(cause){
      if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:'Photo reconstruction failed.');
    }finally{
      if(request.current===controller){request.current=null;setBusy(false);onBusyChange(false);}
    }
  };
  const open=async(useResult:boolean)=>{
    if(!result||opening)return;
    setOpening(true);setError('');
    try{
      await onOpen(useResult?result.wrap.files:result.originals);
      setShowingResult(useResult);
    }catch(cause){setError(cause instanceof Error?cause.message:'The vehicle could not be opened.');}
    finally{setOpening(false);}
  };
  const download=()=>{
    if(!result)return;
    const url=URL.createObjectURL(result.wrap.blob),link=document.createElement('a');
    link.href=url;link.download=result.wrap.filename;link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),60_000);
  };
  const report=result?.wrap.report;
  return (
    <div className="space-y-1.5 pt-1.5 mt-1 border-t border-[#3D3D3D]">
      {photos.length>0&&(
        <div className="flex items-center gap-2">
          <button type="button" className={`${mainButton} flex-1 justify-center font-semibold`} disabled={!ready||disabled||busy||opening||showingResult}
            data-testid="photo-wrap-generate" onClick={()=>void reconstruct()}>
            <Camera size={12}/>{busy?'Aligning photos…':'Align & Reconstruct'}
          </button>
          {busy&&<button type="button" className={minorButton} onClick={()=>request.current?.abort()}>Cancel alignment</button>}
        </div>
      )}
      {busy&&<p role="status" className="text-[#A8B8CC]">Matching vehicle landmarks and checking UV coverage. This can take a few minutes.</p>}
      {!ready&&photos.length>0&&<p className="text-amber-200">Import the matching original YFT and YTD to reconstruct the wrap.</p>}
      {error&&<p role="alert" className="text-amber-200" data-testid="photo-wrap-error">{error}</p>}
      {report&&(
        <div className="space-y-1.5" data-testid="photo-wrap-result">
          <p className="text-[#C4DBFA]">{report.activeModel} · {report.aligned.length}/{report.photos} photos aligned · {report.body.length} paint textures · {report.glass.length} glass parts</p>
          {report.aligned.length < report.photos && <p className="text-amber-200 font-semibold">Partial reconstruction. Check the artwork in 3D before downloading.</p>}
          <p className="text-[#AAA]">{report.model} · {report.thinkingLevel}</p>
          {report.notices.map(message=><p key={message} className="text-amber-200">{message}</p>)}
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={minorButton} disabled={disabled||opening||showingResult}
              onClick={()=>void open(true)}><Eye size={12}/>Open 3D result</button>
            {showingResult&&<button type="button" className={minorButton} disabled={disabled||opening} onClick={()=>void open(false)}>
              <RotateCcw size={12}/>Reload source vehicle
            </button>}
            <button type="button" className={minorButton} onClick={download}><Download size={12}/>Download YFT + YTD</button>
          </div>
        </div>
      )}
    </div>
  );
}
