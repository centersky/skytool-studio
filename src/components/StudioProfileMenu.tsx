import { useCallback, useEffect, useRef, useState } from 'react';
import { UserCircle, Coins, FolderOpen, History, Settings, LogOut, RefreshCw, ArrowLeft, X } from 'lucide-react';
import { creditsApi, type CreditStatus, type CreditWallet } from '../utils/studioCredits';
import { useStudioCredits } from './StudioCredits';
import { resetPanelLayout } from './ResizablePanels';
import { AccountProjects, type AccountProjectActions } from './AccountProjects';

export type StudioProfileProps = AccountProjectActions & {
  projectName: string;
  onImport: () => void;
  importLocked: boolean;
  dockVisible: boolean;
  onToggleDock: () => void;
};
const action = 'w-full flex items-center gap-2.5 rounded px-3 py-2 text-left text-xs text-[#DDD] hover:bg-[#3D3D3D] focus-visible:outline focus-visible:outline-[#4772B3] disabled:opacity-40 disabled:cursor-not-allowed';

export function StudioProfileMenu({ projectName, onImport, importLocked, dockVisible, onToggleDock, onSaveProject, onLoadProject }: StudioProfileProps) {
  const credits = useStudioCredits();
  const [open, setOpen] = useState(false), [view, setView] = useState<'account' | 'projects' | 'settings'>('account');
  const [account, setAccount] = useState<CreditStatus>(), [wallet, setWallet] = useState<CreditWallet>();
  const [loading, setLoading] = useState(false), [error, setError] = useState(''), [signingOut, setSigningOut] = useState(false), [notice, setNotice] = useState('');
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError('');
    try {
      const current = await creditsApi<CreditStatus>('/api/credits/status', { signal: controller.signal, cache: 'no-store' });
      if (controller.signal.aborted) return;
      setAccount(current); setWallet(undefined);
      if (current.enabled && current.user) {
        const balance = await creditsApi<CreditWallet>('/api/credits/wallet', { signal: controller.signal, cache: 'no-store' });
        if (!controller.signal.aborted) setWallet(balance);
      }
    } catch (e) {
      if (!controller.signal.aborted) { setAccount(undefined); setWallet(undefined); setError(e instanceof Error ? e.message : 'Unable to load account.'); }
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    if (!open) return;
    void refresh(); panel.current?.focus();
    const update = () => { if (!document.hidden) void refresh(); };
    const timer = window.setInterval(update, 15000);
    window.addEventListener('studio-credits-changed', update); window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); setOpen(false); trigger.current?.focus(); return; }
      if (!root.current?.contains(event.target as Node)) return;
      // The editor uses document-level shortcuts; account controls own their keyboard input.
      event.stopPropagation();
      if (event.key === 'Tab') {
        const controls = [...panel.current!.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input')];
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', keys, true);
    return () => { request.current?.abort(); clearInterval(timer); window.removeEventListener('studio-credits-changed', update); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', keys, true); };
  }, [open, refresh]);
  const launch = (fn: () => void) => { setOpen(false); trigger.current?.focus(); fn(); };
  const logout = async () => {
    request.current?.abort(); setSigningOut(true); setError('');
    try {
      await creditsApi('/api/auth/logout', { method: 'POST' });
      setAccount({ enabled: true, user: null }); setWallet(undefined);
      window.dispatchEvent(new Event('studio-credits-changed'));
      setOpen(false); trigger.current?.focus();
    } catch (e) { setError(e instanceof Error ? e.message : 'Sign out failed. Try again.'); }
    finally { setSigningOut(false); }
  };
  return <div ref={root} className="relative">
    <button ref={trigger} type="button" aria-label="Profile" aria-haspopup="dialog" aria-expanded={open} aria-controls="studio-profile" onClick={() => { setView('account'); setNotice(''); setOpen(value => !value); }} className="p-1.5 rounded text-[#AAA] hover:text-[#FF8800] hover:bg-[#303030] focus-visible:outline focus-visible:outline-[#4772B3]"><UserCircle size={19} /></button>
    {open && <div ref={panel} id="studio-profile" role="dialog" aria-label="Skytool profile" tabIndex={-1} className="fixed right-3 top-12 z-[90] w-[310px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-70px)] overflow-auto rounded-lg border border-[#444] bg-[#282828] shadow-2xl text-[#DDD] outline-none">
      <div className="flex items-center justify-between border-b border-[#3D3D3D] p-3"><span className="text-xs font-semibold">{view === 'account' ? 'Your account' : view === 'projects' ? 'My Projects' : 'Settings'}</span><div className="flex gap-1">{view !== 'account' && <button aria-label="Back to account" onClick={() => setView('account')} className="p-1 hover:bg-[#3D3D3D] rounded"><ArrowLeft size={14} /></button>}<button aria-label="Close profile" onClick={() => launch(() => {})} className="p-1 hover:bg-[#3D3D3D] rounded"><X size={14} /></button></div></div>
      {view === 'account' ? <>
        <div className="p-4 space-y-2" aria-live="polite" aria-busy={loading}>
          {loading && <p className="text-xs text-[#AAA] flex gap-2 items-center"><RefreshCw size={12} className="animate-spin" />Updating account…</p>}
          {account && <><p className="text-sm font-semibold break-words">{account.user?.name || (account.enabled ? 'Not signed in' : 'Local studio')}</p>{account.user && <p className="text-[10px] text-[#AAA]">{account.user.admin ? 'Administrator' : 'Studio account'}</p>}<p className="text-[11px] text-[#AAA]">Current plan: <span className="text-[#DDD]">{account.enabled ? 'Studio Credits · pay as you go' : 'Local tools · billing disabled'}</span></p><p className="text-[10px] text-[#888]">No subscription plan is configured.</p>
          <button className="w-full flex justify-between items-center rounded border border-[#FF8800]/25 bg-[#181818] p-3 text-xs" onClick={() => launch(credits.open)}><span className="flex items-center gap-2"><Coins size={15} className="text-[#FF8800]" />Studio Credits</span><strong>{wallet ? wallet.available.toLocaleString() : account.enabled ? account.user ? 'Loading…' : 'Sign in' : 'Not enabled'}</strong></button>
          {wallet && <p className="text-[10px] text-[#AAA]">Available balance · {wallet.reserved.toLocaleString()} reserved<br />Updates every 15 seconds while open.</p>}</>}
          {error && <div role="alert" className="text-xs text-red-200 break-words"><p>{error}</p><button onClick={() => void refresh()} disabled={loading || signingOut} className="mt-2 underline">Retry account</button></div>}
        </div>
        <div className="p-1.5 border-t border-[#3D3D3D]">
          <button className={action} onClick={() => setView('projects')}><FolderOpen size={15} />My Projects</button>
          <button className={action} onClick={() => launch(credits.openHistory)}><History size={15} />Transaction History</button>
          <button className={action} onClick={() => { setNotice(''); setView('settings'); }}><Settings size={15} />Settings</button>
        </div>
        <div className="p-1.5 border-t border-[#3D3D3D]">{account?.user ? <button disabled={signingOut} className={`${action} text-red-300`} onClick={() => void logout()}><LogOut size={15} />{signingOut ? 'Signing out…' : 'Sign Out'}</button> : account?.enabled ? <a href="/api/auth/login" className={action}>Sign in securely</a> : <p className="px-3 py-2 text-[10px] text-[#999]">{account ? 'Accounts are not enabled on this server.' : 'Account actions require a successful connection.'}</p>}</div>
      </> : view === 'projects' ? account?.user ? <AccountProjects key={account.user.id} userId={account.user.id} projectName={projectName} onSaveProject={onSaveProject} onLoadProject={onLoadProject} /> : <div className="p-4 space-y-3"><p className="text-xs text-[#AAA]">{account?.enabled ? 'Sign in to save and open projects in your account.' : 'Account project storage requires configured authentication and PostgreSQL on this server.'}</p>{account?.enabled && <a className={action} href="/api/auth/login">Sign in securely</a>}<p className="text-xs">Current scene: {projectName}</p><button disabled={importLocked} className={action} onClick={() => launch(onImport)}>Import vehicle files</button></div> : <div className="p-4 space-y-3"><p className="text-[10px] uppercase tracking-wider text-[#AAA]">Editor preferences</p><label className="flex items-center justify-between gap-3 text-xs"><span>Scene Outliner and Properties</span><input type="checkbox" checked={dockVisible} onChange={onToggleDock} /></label><button className={action} onClick={() => { resetPanelLayout(); setNotice('Panel sizes restored.'); }}>Reset panel sizes</button><p className="text-[11px] text-[#AAA]">Panel sizes are saved in this browser. Account identity is managed by your sign-in provider.</p>{notice && <p role="status" className="text-xs text-orange-300">{notice}</p>}</div>}
    </div>}
  </div>;
}
