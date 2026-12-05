import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Coins, X, RefreshCw, Shield, ExternalLink } from 'lucide-react';
import { creditStatus, creditsApi, setCreditConfirmer, type CreditQuote, type CreditStatus, type CreditWallet } from '../utils/studioCredits';
import { STUDIO_FEATURES, type StudioFeature } from '../utils/studioCreditFeatures';

type Package = { id: string; name: string; credits: number; amount: number; currency: string; active?: boolean; version?: number };
type Price = { key: string; label: string; cost: number; version: number };
type Entry = { id: string; kind: string; delta: string; reserved_delta: string; balance: string; description: string; created_at: string };
type Order = { id: string; package_name: string; amount: number; currency: string; paid: boolean; refunded_amount: number; created_at: string };
type Audit = { id: string; actor: string; action: string; target: string; details: object; created_at: string };
type Admin = { prices: Price[]; packages: Package[]; audit: Audit[]; orders: Order[]; refunds: { id: string; state: string; order_id: string; amount: number; reason: string }[] };
const CreditsContext = createContext<{ open: () => void; openHistory: () => void; status?: CreditStatus; wallet?: CreditWallet; error?: string }>({ open: () => {}, openHistory: () => {} });
const button = 'rounded border border-[#555] bg-[#303030] px-2 py-1 text-xs hover:bg-[#3D3D3D] disabled:opacity-40';
const field = 'rounded border border-[#555] bg-[#181818] px-2 py-1 text-xs min-w-0';
const money = (pack: { amount: number; currency: string }) => new Intl.NumberFormat('en', { style: 'currency', currency: pack.currency }).format(pack.amount / 100);

function Modal({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); close(); }
      if (event.key === 'Tab') {
        const nodes = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,select,textarea')].filter(x => x.offsetParent !== null);
        const first = nodes[0], last = nodes.at(-1);
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('keydown', key, true); previous?.focus(); };
  }, [close]);
  return <div className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-3" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="bg-[#282828] border border-[#555] rounded-lg shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-auto text-[#DDD] text-xs outline-none">
      <div className="sticky top-0 z-10 bg-[#282828] flex items-center justify-between px-4 py-3 border-b border-[#444]"><h2 className="font-semibold text-sm">{title}</h2><button aria-label="Close Studio Credits" className={button} onClick={close}><X size={14} /></button></div>
      <div className="p-4">{children}</div>
    </div>
  </div>;
}

export function StudioCreditsProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<CreditStatus>(), [wallet, setWallet] = useState<CreditWallet>(), [open, setOpen] = useState(false);
  const [error, setError] = useState(''), [tab, setTab] = useState('wallet'), [busy, setBusy] = useState(false);
  const [packages, setPackages] = useState<Package[]>([]), [history, setHistory] = useState<Entry[]>([]), [nextPage, setNextPage] = useState<string | null>(null), [orders, setOrders] = useState<Order[]>([]), [admin, setAdmin] = useState<Admin>();
  const [operations, setOperations] = useState<{ id: string; feature: StudioFeature; cost: number; state: string; downloadable: boolean; resource_id: string | null }[]>([]);
  const [confirmations, setConfirmations] = useState<{ id: string; quote: CreditQuote; resolve: (yes: boolean) => void }[]>([]);
  const confirmationsRef = useRef(confirmations); confirmationsRef.current = confirmations;
  const [refund, setRefund] = useState({ orderId: '', amount: 0, reason: '' }), refundKey = useRef(crypto.randomUUID()), checkoutKeys = useRef(new Map<string, string>());
  const refresh = async (full = true) => {
    const current = await creditStatus(true); setStatus(current);
    if (current.enabled && current.user) {
      if (!current.user.admin) setAdmin(undefined);
      if (!full) { setWallet(await creditsApi<CreditWallet>('/api/credits/wallet')); return; }
      const [balance, packs, ledger, purchases, recent] = await Promise.all([creditsApi<CreditWallet>('/api/credits/wallet'), creditsApi<Package[]>('/api/credits/packages'), creditsApi<{ entries: Entry[]; next: string | null }>('/api/credits/history'), creditsApi<Order[]>('/api/credits/orders'), creditsApi<typeof operations>('/api/credits/operations')]);
      setWallet(balance); setPackages(packs); setHistory(ledger.entries); setNextPage(ledger.next); setOrders(purchases); setOperations(recent);
    } else { setWallet(undefined); setPackages([]); setHistory([]); setOrders([]); setOperations([]); setAdmin(undefined); }
  };
  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    if (params.has('studioCheckout') || params.get('account') === 'open') setOpen(true);
    void refresh().catch(e => setError(e.message));
    const changed = () => { void refresh().catch(e => setError(e.message)); };
    window.addEventListener('studio-credits-changed', changed);
    setCreditConfirmer((quote, signal) => new Promise(resolve => {
      if (signal?.aborted) { resolve(false); return; }
      const id = crypto.randomUUID();
      const finish = (yes: boolean) => { signal?.removeEventListener('abort', abort); setConfirmations(items => items.filter(x => x.id !== id)); resolve(yes); };
      const abort = () => finish(false);
      signal?.addEventListener('abort', abort, { once: true });
      setConfirmations(items => [...items, { id, quote, resolve: finish }]);
    }));
    return () => { window.removeEventListener('studio-credits-changed', changed); setCreditConfirmer(undefined); for (const item of confirmationsRef.current) item.resolve(false); };
  }, []);
  useEffect(() => { if (!open) return; const timer = window.setInterval(() => { void refresh(false).catch(e => setError(e.message)); }, 15000); return () => clearInterval(timer); }, [open]);
  const act = async (fn: () => Promise<unknown>, refreshAfter = true) => { setBusy(true); setError(''); try { await fn(); if (refreshAfter) await refresh(); } catch (e) { setError(e instanceof Error ? e.message : 'Studio Credits request failed.'); } finally { setBusy(false); } };
  const loadAdmin = async () => setAdmin(await creditsApi<Admin>('/api/credits/admin'));
  const mutateAdmin = async (url: string, body: unknown) => { await creditsApi(url, { method: 'PUT', body: JSON.stringify(body) }); await loadAdmin(); };
  const close = React.useCallback(() => setOpen(false), []);
  const current = confirmations[0];
  const openTab = (name: 'wallet' | 'history') => { setTab(name); setError(''); setOpen(true); void refresh().catch(e => setError(e.message)); };
  return <CreditsContext.Provider value={{ open: () => openTab('wallet'), openHistory: () => openTab('history'), status, wallet, error }}>
    {children}
    {open && !current && <Modal title="Studio Credits" close={close}>
      <div className="flex items-center justify-between gap-3 mb-3"><span>{status?.user?.name || 'Your studio wallet'}</span><button disabled={busy} className={button} onClick={() => act(refresh)} aria-label="Refresh credits"><RefreshCw size={13} /></button></div>
      {error && <p role="alert" className="rounded bg-red-950/40 border border-red-800 text-red-200 p-2 mb-3">{error}</p>}
      {!status ? <p>Unable to load Studio Credits. Refresh to retry.</p> : !status.enabled ? <p>Studio Credits is not enabled on this server. The editor is available without credit charges.</p> : !status.user ? <div className="space-y-3"><p>Sign in to view your wallet, buy credits and run priced operations.</p><a className={`${button} inline-flex`} href="/api/auth/login">Sign in securely</a></div> : <>
        <div className="grid grid-cols-3 gap-2 mb-3">{[['Available', wallet?.available], ['Reserved', wallet?.reserved], ['Balance', wallet?.balance]].map(([label, value]) => <div className="bg-[#181818] rounded p-3" key={label}><div className="text-[#AAA]">{label}</div><strong className="text-lg">{value?.toLocaleString() ?? '…'}</strong></div>)}</div>
        {(wallet?.available || 0) < 0 && <p className="text-amber-300 mb-3">A payment refund created a credit deficit. Add credits before starting new work.</p>}
        <div className="flex gap-2 border-b border-[#444] pb-3 mb-3">{['wallet', 'history', ...(status.user.admin ? ['admin'] : [])].map(name => <button key={name} disabled={busy} className={`${button} ${tab === name ? 'border-[#4772B3] text-blue-200' : ''}`} onClick={() => { setTab(name); if (name === 'admin') void act(loadAdmin); }}>{name === 'wallet' ? 'Buy credits' : name === 'history' ? 'Transactions' : 'Admin pricing'}</button>)}<button disabled={busy} className={`${button} ml-auto`} onClick={() => act(async () => { await creditsApi('/api/auth/logout', { method: 'POST' }); })}>Sign out</button></div>
        {tab === 'wallet' && <div className="space-y-3"><p className="text-[#AAA]">Credits appear after verified payment. Returning from Checkout does not confirm payment.</p><div className="grid sm:grid-cols-3 gap-3">{packages.map(pack => <div key={pack.id} className="border border-[#444] rounded p-3 space-y-2"><h3 className="font-semibold">{pack.name}</h3><p>{pack.credits.toLocaleString()} credits</p><button disabled={busy} className={`${button} w-full text-blue-200`} onClick={() => act(async () => {
          let key = checkoutKeys.current.get(pack.id); if (!key) { key = crypto.randomUUID(); checkoutKeys.current.set(pack.id, key); }
          const checkout = await creditsApi<{ url: string }>('/api/credits/checkout', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ packageId: pack.id }) });
          window.location.assign(checkout.url);
        })}>{money(pack)} · Checkout <ExternalLink size={11} className="inline" /></button></div>)}</div>{!packages.length && <p>No credit packages are currently published.</p>}
          <p className="text-[#AAA]">Local editing, previews and browser PNG/DDS/OBJ/GLB/template exports are free. Priced server operations show a confirmation before execution.</p>
        </div>}
        {tab === 'history' && <div className="space-y-3"><h3 className="font-semibold">Wallet transactions</h3><div className="overflow-x-auto"><table className="w-full text-left"><thead><tr className="text-[#AAA]"><th className="p-2">Operation</th><th>Credits</th><th>Reserved</th><th>Balance</th></tr></thead><tbody>{history.map(entry => <tr key={entry.id} className="border-t border-[#444]"><td className="p-2"><p>{entry.description}</p><small className="text-[#AAA]">{new Date(entry.created_at).toLocaleString()} · {entry.kind}</small></td><td>{Number(entry.delta).toLocaleString()}</td><td>{Number(entry.reserved_delta).toLocaleString()}</td><td>{Number(entry.balance).toLocaleString()}</td></tr>)}</tbody></table></div>{!history.length && <p>No transactions yet.</p>}{nextPage && <button disabled={busy} className={button} onClick={() => act(async () => { const page = await creditsApi<{ entries: Entry[]; next: string | null }>(`/api/credits/history?before=${nextPage}`); setHistory(items => [...items, ...page.entries]); setNextPage(page.next); }, false)}>Load earlier transactions</button>}
          <h3 className="font-semibold">Recent operations</h3>{operations.map(operation => <div key={operation.id} className="flex gap-2 items-center border-t border-[#444] py-2"><span className="flex-1">{STUDIO_FEATURES[operation.feature]} · {operation.cost} credits · {operation.state}</span>{operation.downloadable && <a className={button} href={operation.feature === 'photo.render' ? `/api/photo-render/jobs/${operation.resource_id}/image` : `/api/credits/operations/${operation.id}/result`}>Download result</a>}</div>)}<p className="text-[#AAA]">Completed operation downloads are retained for 24 hours; render files use the Photoshooting retention window. Download important work promptly.</p>
          <h3 className="font-semibold">Recent purchases</h3>{orders.map(order => <p key={order.id} className="border-t border-[#444] py-2">{order.package_name} · {money(order)} · {order.paid ? 'Paid' : 'Awaiting payment'}{order.refunded_amount > 0 ? ` · Refunded ${money({ ...order, amount: order.refunded_amount })}` : ''}</p>)}
        </div>}
        {tab === 'admin' && status.user.admin && admin && <div className="space-y-5"><h3 className="font-semibold flex gap-1"><Shield size={13} />Feature pricing</h3><p className="text-[#AAA]">Changes affect new quotes. Local browser tools cannot be priced.</p>{admin.prices.map(price => <div key={price.key} className="flex items-center gap-2"><span className="flex-1">{price.label}</span><input aria-label={`${price.label} credit cost`} type="number" min="0" max="1000000000" className={`${field} w-24`} value={price.cost} onChange={e => setAdmin({ ...admin, prices: admin.prices.map(x => x.key === price.key ? { ...x, cost: Number(e.target.value) } : x) })} /><span>credits</span><button className={button} disabled={busy} onClick={() => act(() => mutateAdmin(`/api/credits/admin/prices/${price.key}`, price))}>Save</button></div>)}
          <h3 className="font-semibold">Credit packages</h3>{admin.packages.map(pack => <div key={pack.id} className="border border-[#444] rounded p-3 space-y-2"><div className="flex flex-wrap gap-2">{(['name', 'credits', 'amount'] as const).map(key => <label key={key} className="flex-1 min-w-24">{key === 'amount' ? 'Price (minor units)' : key === 'credits' ? 'Credits' : 'Name'}<input className={`${field} block w-full mt-1`} aria-label={`Package ${key}`} type={key === 'name' ? 'text' : 'number'} value={pack[key]} onChange={e => setAdmin({ ...admin, packages: admin.packages.map(x => x.id === pack.id ? { ...x, [key]: key === 'name' ? e.target.value : Number(e.target.value) } : x) })} /></label>)}</div><div className="flex gap-3 items-center"><select aria-label="Package currency" className={field} value={pack.currency} onChange={e => setAdmin({ ...admin, packages: admin.packages.map(x => x.id === pack.id ? { ...x, currency: e.target.value } : x) })}>{['eur', 'usd', 'gbp', 'czk', 'pln'].map(x => <option key={x} value={x}>{x.toUpperCase()}</option>)}</select><label><input type="checkbox" checked={pack.active} onChange={e => setAdmin({ ...admin, packages: admin.packages.map(x => x.id === pack.id ? { ...x, active: e.target.checked } : x) })} /> Published</label><button disabled={busy} className={`${button} ml-auto`} onClick={() => act(() => mutateAdmin(`/api/credits/admin/packages/${pack.id}`, pack))}>Save package</button></div></div>)}
          <button disabled={busy} className={button} onClick={() => setAdmin({ ...admin, packages: [...admin.packages, { id: crypto.randomUUID(), name: 'Studio Pack', credits: 100, amount: 500, currency: 'eur', active: false, version: 0 }] })}>Add package</button>
          <h3 className="font-semibold">Refund a confirmed payment</h3><div className="flex flex-wrap gap-2"><select aria-label="Payment to refund" className={`${field} flex-1`} value={refund.orderId} onChange={e => { refundKey.current = crypto.randomUUID(); setRefund({ ...refund, orderId: e.target.value }); }}><option value="">Select payment</option>{admin.orders.filter(x => x.paid && x.refunded_amount < x.amount).map(x => <option key={x.id} value={x.id}>{x.id} · {money(x)} · refunded {x.refunded_amount}</option>)}</select><input aria-label="Refund amount in minor units" type="number" placeholder="Minor units" className={`${field} w-28`} value={refund.amount} onChange={e => { refundKey.current = crypto.randomUUID(); setRefund({ ...refund, amount: Number(e.target.value) }); }} /><input aria-label="Refund reason" className={`${field} w-full`} placeholder="Reason (required)" value={refund.reason} onChange={e => { refundKey.current = crypto.randomUUID(); setRefund({ ...refund, reason: e.target.value }); }} /><button disabled={busy || !refund.orderId || refund.amount <= 0 || refund.reason.trim().length < 5} className={button} onClick={() => act(async () => { await creditsApi('/api/credits/admin/refunds', { method: 'POST', headers: { 'Idempotency-Key': refundKey.current }, body: JSON.stringify(refund) }); await loadAdmin(); })}>Request refund</button></div><p className="text-[#AAA]">Successful refunds revoke proportional credits. Already spent credits may create debt; pending/failed refunds do not revoke credits.</p>
          {admin.refunds.map(item => <p key={item.id} className="text-[#AAA]">{item.order_id} · {item.amount} minor units · {item.state} · {item.reason}</p>)}
          <details><summary className="cursor-pointer font-semibold">Audit log (latest 100)</summary>{admin.audit.map(item => <div key={item.id} className="py-2 border-b border-[#444] break-words"><p>{new Date(item.created_at).toLocaleString()} · {item.action}</p><small className="text-[#AAA]">Actor {item.actor} · {item.target}</small><pre className="whitespace-pre-wrap text-[10px]">{JSON.stringify(item.details)}</pre></div>)}</details>
        </div>}
      </>}
    </Modal>}
    {current && <Modal title="Confirm Studio Credits cost" close={() => current.resolve(false)}><p className="text-sm mb-3">{current.quote.label}</p><p className="text-2xl font-semibold mb-2">{current.quote.cost.toLocaleString()} credits</p><p className="text-[#AAA] mb-3">Available: {current.quote.wallet.available.toLocaleString()}. On confirmation, credits are reserved and charged only after successful server completion. Failed work releases the reservation.</p>{current.quote.wallet.available < current.quote.cost && <p className="text-amber-300 mb-3">Insufficient credits. Open Studio Credits to add funds.</p>}<div className="flex justify-end gap-2"><button className={button} onClick={() => current.resolve(false)}>Cancel</button><button className={`${button} bg-[#4772B3] text-white`} disabled={current.quote.wallet.available < current.quote.cost || Date.now() >= Date.parse(current.quote.expires_at)} onClick={() => current.resolve(true)}>Reserve {current.quote.cost} credits &amp; run</button></div></Modal>}
  </CreditsContext.Provider>;
}
export function useStudioCredits() { return useContext(CreditsContext); }

export function StudioCreditsButton() {
  const credits = useContext(CreditsContext);
  return <button type="button" data-testid="studio-credits-button" aria-label="Studio Credits account" onClick={credits.open} className="px-2 py-1 rounded border border-[#444] bg-[#282828] hover:bg-[#3D3D3D] flex items-center gap-1.5 shrink-0" title="Studio Credits wallet and pricing"><Coins size={13} className="text-[#FF8800]" /><span className="hidden lg:inline text-[11px]">{credits.wallet ? `${credits.wallet.available.toLocaleString()} credits` : 'Studio Credits'}</span></button>;
}
