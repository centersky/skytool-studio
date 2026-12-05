import React, { useEffect, useRef, useState } from 'react';
import { Aperture, Download, X } from 'lucide-react';
import { cancelOfflinePhoto, offlinePhotoCapability, offlinePhotoDownload, readOfflinePhoto, startOfflinePhoto } from '../utils/offlinePhotoClient';
import type { OfflinePhotoCapability, OfflinePhotoStatus } from '../utils/offlinePhoto';

export function OfflinePhotoRender({ onSnapshot, landscape, disabled }: { onSnapshot: (signal: AbortSignal) => Promise<Uint8Array>; landscape: boolean; disabled: boolean }) {
  const [capability, setCapability] = useState<OfflinePhotoCapability | null>(null), [job, setJob] = useState<OfflinePhotoStatus | null>(null);
  const [preparing, setPreparing] = useState(false), [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null), currentJob = useRef<string | null>(null), mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    void offlinePhotoCapability().then(value => { if (mounted.current) setCapability(value); }).catch(error => { if (mounted.current) setError(error.message); });
    return () => { mounted.current = false; controller.current?.abort(); if (currentJob.current) void cancelOfflinePhoto(currentJob.current).catch(() => {}); };
  }, []);
  useEffect(() => {
    if (job?.state !== 'running') return;
    let active = true, timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try { const value = await readOfflinePhoto(job.id); if (active) { setJob(value); if (value.state === 'running') timer = setTimeout(poll, 1500); else currentJob.current = null; } }
      catch (error) { if (active) { setError(error instanceof Error ? error.message : 'Could not read render status.'); timer = setTimeout(poll, 3000); } }
    };
    timer = setTimeout(poll, 1000); return () => { active = false; clearTimeout(timer); };
  }, [job?.id, job?.state]);
  const render = async () => {
    const operation = new AbortController(); controller.current = operation; setPreparing(true); setError(''); setJob(null);
    try {
      const bytes = await onSnapshot(operation.signal);
      if (operation.signal.aborted) return;
      // Await the id even after upload cancellation, then cancel that exact child.
      const value = await startOfflinePhoto(bytes);
      if (operation.signal.aborted || !mounted.current) { await cancelOfflinePhoto(value.id); return; }
      currentJob.current = value.id; setJob(value);
    } catch (error) { if (mounted.current && !operation.signal.aborted) setError(error instanceof Error ? error.message : 'Could not prepare the original vehicle.'); }
    finally { if (mounted.current) setPreparing(false); }
  };
  const cancel = () => {
    controller.current?.abort();
    if (currentJob.current) void cancelOfflinePhoto(currentJob.current).then(value => { currentJob.current = null; if (mounted.current) setJob(value); }).catch(error => { if (mounted.current) setError(error.message); });
  };
  const busy = preparing || job?.state === 'running';
  return <div className="space-y-2 pt-3 border-t border-[#444444]" aria-label="Offline photo renderer">
    <button type="button" data-testid="ultra-photo-render" disabled={disabled || busy || !capability?.available || !landscape} onClick={render} className="w-full rounded bg-[#4772B3] hover:bg-[#5684C4] px-2 py-2 text-white disabled:opacity-40 flex items-center justify-center gap-2"><Aperture size={14} />Ultra Realistic 4K Render</button>
    <p className="text-[10px] text-[#999999]">Cycles · 3840 × 2160 · PBR material translation</p>
    {!landscape && <p className="text-amber-200">Choose Landscape 16:9 for the offline render.</p>}
    {capability && !capability.available && <p className="text-amber-200 break-words">{capability.reason}<button type="button" onClick={() => { void offlinePhotoCapability().then(setCapability).catch(error => setError(error.message)); }} className="ml-2 underline">Retry</button></p>}
    {(preparing || job) && <p role="status" className="break-words text-[#A9BDDA]">{preparing ? 'Copying original meshes and textures…' : job?.progress}</p>}
    {busy && <button type="button" onClick={cancel} className="flex items-center gap-1 px-2 py-1 rounded bg-[#3D3D3D]"><X size={12} />Cancel render</button>}
    {job?.state === 'complete' && <div className="flex gap-2"><a href={offlinePhotoDownload(job.id, 'image')} download className="flex items-center gap-1 text-[#A9BDDA] underline"><Download size={12} />4K PNG</a><a href={offlinePhotoDownload(job.id, 'report')} download className="text-[#A9BDDA] underline">Validation report</a></div>}
    {!!job?.limitations?.length && <details className="text-[10px] text-amber-200"><summary className="cursor-pointer">Source / material limitations</summary><ul className="mt-1 space-y-1 pl-3 list-disc">{job.limitations.map(value => <li key={value}>{value}</li>)}</ul></details>}
    {(error || job?.error) && <p role="alert" className="break-words text-amber-200">{error || job?.error}</p>}
  </div>;
}
