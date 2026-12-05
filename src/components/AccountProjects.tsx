import { useEffect, useRef, useState } from 'react';
import { creditsApi } from '../utils/studioCredits';

type Project = { id: string; name: string; version: number; bytes: number; updated_at: string };
export type AccountProjectActions = { onSaveProject: () => Promise<Uint8Array>; onLoadProject: (bytes: Uint8Array, signal?: AbortSignal) => Promise<void> };
export function AccountProjects({ userId, projectName, onSaveProject, onLoadProject }: AccountProjectActions & { userId: string; projectName: string }) {
  const [items, setItems] = useState<Project[]>([]), [name, setName] = useState(projectName), [error, setError] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  const [current, setCurrent] = useState<{ id: string; version: number } | null>(null), [confirm, setConfirm] = useState<{ action: 'open' | 'delete'; project: Project } | null>(null);
  const alive = useRef(true), pendingId = useRef(crypto.randomUUID());
  const lifetime = useRef(new AbortController());
  const refresh = async () => { const list = await creditsApi<Project[]>('/api/credits/projects'); if (alive.current) setItems(list); };
  useEffect(() => { alive.current = true; lifetime.current = new AbortController(); setBusy(true); void refresh().catch(e => { if (alive.current) setError(e.message); }).finally(() => { if (alive.current) setBusy(false); }); return () => { alive.current = false; lifetime.current.abort(); }; }, [userId]);
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(''); setNotice(''); try { await work(); if (alive.current) await refresh(); } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'Project operation failed.'); } finally { if (alive.current) setBusy(false); } };
  const save = async (copy: boolean) => {
    if (!name.trim() || name.length > 120) throw Error('Enter a project name (1–120 characters).');
    const archive = await onSaveProject(), identity = !copy && current ? current : { id: pendingId.current, version: 0 };
    const response = await fetch(`/api/credits/projects/${identity.id}?name=${encodeURIComponent(name.trim())}`, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/zip', 'If-Match': String(identity.version) }, body: archive.slice().buffer });
    const result = await response.json(); if (!response.ok) throw Error(result.error || 'Project save failed.');
    if (alive.current) { setCurrent(result); pendingId.current = crypto.randomUUID(); setNotice('Project saved to your account.'); }
  };
  const execute = async () => {
    if (!confirm) return;
    const { project, action } = confirm;
    if (action === 'delete') {
      await creditsApi(`/api/credits/projects/${project.id}`, { method: 'DELETE', headers: { 'If-Match': String(project.version) } });
      if (alive.current) { if (current?.id === project.id) setCurrent(null); setNotice('Saved project deleted. Your current scene is unchanged.'); }
    } else {
      const response = await fetch(`/api/credits/projects/${project.id}`, { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) { const result = await response.json(); throw Error(result.error || 'Unable to open project.'); }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!alive.current) return;
      await onLoadProject(bytes, lifetime.current.signal);
      if (alive.current) { setCurrent({ id: project.id, version: Number(response.headers.get('X-Project-Version')) }); setName(project.name); setNotice('Project opened.'); }
    }
    if (alive.current) setConfirm(null);
  };
  const button = 'rounded border border-[#444] bg-[#303030] px-2 py-1.5 text-xs hover:bg-[#3D3D3D] disabled:opacity-40';
  return <div className="p-3 space-y-3 text-xs" aria-busy={busy}>
    <label className="block">Project name<input aria-label="Project name" maxLength={120} value={name} onChange={e => setName(e.target.value)} className="block mt-1 w-full rounded border border-[#444] bg-[#181818] p-2" /></label>
    <div className="flex gap-2"><button className={button} disabled={busy} onClick={() => void run(() => save(false))}>{current ? 'Save changes' : 'Save to account'}</button>{current && <button className={button} disabled={busy} onClick={() => void run(() => save(true))}>Save a copy</button>}<button className={button} disabled={busy} onClick={() => void run(refresh)}>Refresh</button></div>
    <p className="text-[10px] text-[#999]">Includes source files, geometry, textures and saved edits. Save or cancel UV drafts first. Up to 50 projects / 1 GiB per account; 128 MiB per saved project. Camera orbit and transient selections are not saved.</p>
    {busy && <p role="status">Working on your project…</p>}{error && <p role="alert" className="text-red-300 break-words">{error}</p>}{notice && <p role="status" className="text-orange-300">{notice}</p>}
    {confirm && <div className="rounded border border-orange-500/40 p-2 space-y-2"><p>{confirm.action === 'open' ? 'Replace the current scene? Export or save your current work first.' : 'Permanently delete this saved project?'} <strong>{confirm.project.name}</strong></p><button disabled={busy} className={button} onClick={() => void run(execute)}>{confirm.action === 'open' ? 'Open and replace scene' : 'Confirm delete'}</button> <button disabled={busy} className={button} onClick={() => setConfirm(null)}>Cancel</button></div>}
    {!busy && !items.length && !error && <p className="text-[#AAA]">No saved projects yet.</p>}
    {items.map(project => <div key={project.id} className="border-t border-[#444] pt-2 space-y-1"><p className="font-medium break-words">{project.name}</p><p className="text-[10px] text-[#999]">{new Date(project.updated_at).toLocaleString()} · {(project.bytes / 1048576).toFixed(1)} MiB</p><div className="flex gap-2"><button disabled={busy} className={button} onClick={() => setConfirm({ action: 'open', project })}>Open</button><button disabled={busy} className={button} onClick={() => setConfirm({ action: 'delete', project })}>Delete</button></div></div>)}
  </div>;
}
