import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowUpRight, ArrowRight, Box, Check, ChevronDown, ChevronsLeftRight, Coins, Focus, Grid2X2, Layers, Menu, Palette, Pause, Play, ShieldCheck, SlidersHorizontal, Sparkles, Upload, X, Zap } from 'lucide-react';
import { useStudioCredits } from './StudioCredits';
import { creditsApi } from '../utils/studioCredits';
import '../landing.css';

const landingImage = (file: string) => `/assets/landing/${file}?v=rav4pz-e5109fbd-3ee33bdb`;
const features = [
  { name: 'UV Editor', icon: Grid2X2, tag: 'Precision, unfolded.', text: 'See the whole picture. Work with your vehicle’s original UVs in a connected 3D and template view.', detail: 'Export clean PNG templates. Edit supported native UVs with explicit validation.', image: 'uv.jpg' },
  { name: 'Materials', icon: Layers, tag: 'Every surface matters.', text: 'Dial in the finish. Inspect actual texture targets and preview supported material and color changes.', detail: 'Shared textures stay shared. Unsupported native material changes are identified before export.', image: 'materials.jpg' },
  { name: 'Emergency Lights', icon: Zap, tag: 'Make an entrance.', text: 'Find authored emergency lights, select groups and tune flash patterns, intensity and synchronization.', detail: 'Preview supported META configurations. ELS and custom script systems are not emulated.', image: 'lights.jpg' },
  { name: 'Photoshoot', icon: Focus, tag: 'Built for the spotlight.', text: 'Find your angle in a purpose-built garage. Shape the lighting and capture your actual vehicle in HD or 4K.', detail: 'Offline Cycles rendering requires a configured local renderer. Preview quality depends on your source assets.', image: 'editor.jpg' },
  { name: 'Livery Studio', icon: Palette, tag: 'A smarter canvas. In progress.', text: 'Intelligent placement needs to understand the vehicle. We’re holding automatic livery creation until it does.', detail: 'Currently paused. Imported artwork and existing texture/UV tools remain available; automatic design generation is disabled.', image: 'uv.jpg', paused: true },
];
const faqs = [
  ['What can I import?', 'Skytool supports vehicle YFT and YTD files, associated META configurations, and supported OBJ / GLB / glTF models. Native compatibility is checked during import; unsupported data is reported instead of reconstructed.'],
  ['Does Skytool generate liveries with AI?', 'Not currently. Livery Studio’s automatic generation and application are paused while reliable vehicle-part targeting is developed. The comparison on this page shows existing imported artwork, not an AI-generated design.'],
  ['Are my exports ready for FiveM?', 'Ready-to-Paint export supports validated native vehicles and texture edits while preserving original YFT data. Bounded UV and lighting edits have their own validation. New geometry, new native shader assignments and unsupported controllers are not a complete native export path. Always test your resource in FiveM.'],
  ['How do Studio Credits work?', 'Local editing, previews and browser exports are free. When billing is enabled, supported server operations show an exact credit quote before running. Credits are reserved and charged only after success; failed operations release the reservation. Packages and prices are managed by the server administrator.'],
  ['What do I need for a 4K photoshoot?', 'The interactive photo studio can capture a 4K PNG. The separate offline Cycles option requires the configured Blender 4.5 LTS bridge. RAGE materials are translated within supported PBR limits, and missing texture maps cannot be recreated.'],
];

export default function LandingPage() {
  const { status, error: accountError, open: openCredits } = useStudioCredits();
  const [menu, setMenu] = useState(false), [active, setActive] = useState(0), [comparison, setComparison] = useState(50);
  const [motionPaused, setMotionPaused] = useState(false);
  const [packs, setPacks] = useState<{ id: string; name: string; credits: number; amount: number; currency: string }[]>([]);
  const [packageState, setPackageState] = useState<'loading' | 'ready' | 'error'>('loading');
  const page = useRef<HTMLDivElement>(null);
  const isLogin = window.location.pathname.replace(/\/$/, '') === '/login';
  useEffect(() => {
    const container = page.current;
    const target = window.location.pathname.replace(/\/$/, '') === '/pricing' ? 'pricing' : window.location.hash.slice(1);
    if (target) document.getElementById(target)?.scrollIntoView();
    const nodes = container?.querySelectorAll('.landing-reveal, .section-heading, .faq-section > div, .workflow-grid article, .pricing-card, .final-cta > :not(.final-grid)');
    nodes?.forEach((node, index) => {
      node.classList.add('motion-enter');
      (node as HTMLElement).style.setProperty('--enter-delay', `${node.matches('article') ? index % 3 * 100 : 0}ms`);
    });
    const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('revealed'); observer.unobserve(entry.target); } }), { root: container, threshold: .08 });
    nodes?.forEach(node => observer.observe(node));
    const hero = container?.querySelector('.landing-hero');
    const visibility = new IntersectionObserver(entries => entries.forEach(entry => entry.target.classList.toggle('motion-visible', entry.isIntersecting)), { root: container });
    if (hero) visibility.observe(hero);
    const onVisibility = () => container?.classList.toggle('motion-background', document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    onVisibility();
    return () => { observer.disconnect(); visibility.disconnect(); document.removeEventListener('visibilitychange', onVisibility); };
  }, []);
  useEffect(() => {
    if (!status?.enabled || !status.user) return;
    let cancelled = false;
    setPackageState('loading');
    creditsApi<typeof packs>('/api/credits/packages').then(value => { if (!cancelled) { setPacks(value); setPackageState('ready'); } }).catch(() => { if (!cancelled) setPackageState('error'); });
    return () => { cancelled = true; };
  }, [status?.enabled, status?.user?.id]);
  const feature = features[active];
  const launch = (label = 'Launch the studio') => <a className="landing-button primary" href="/app">{label}<ArrowUpRight size={18} /></a>;
  const pricingMessage = !status ? accountError ? 'Studio Credits is temporarily unavailable. Open the wallet to retry; no price or balance is assumed.' : 'Checking Studio Credits availability…' : !status.enabled ? 'Credit purchases are not enabled on this server. Explore the editor without credit charges.' : !status.user ? 'Sign in to see the current credit packages and your wallet. Prices come directly from this server.' : 'Choose a published package in your wallet. You’ll see the total before continuing to Stripe Checkout.';
  const accountMessage = !status ? accountError ? 'Account service is temporarily unavailable. Check availability to retry, or launch the editor.' : 'Checking account availability…' : !status.enabled ? 'Accounts and Studio Credits are not enabled on this server. You can still launch the editor without signing in.' : status.user ? `Signed in as ${status.user.name}. Open your wallet to manage credits, purchases and transactions.` : 'Sign in through the secure identity provider configured for this studio.';

  return <div ref={page} className={`skytool-landing${motionPaused ? ' motion-paused' : ''}`} onKeyDown={e => { if (e.key === 'Escape') setMenu(false); }}>
    <a href="#main" className="landing-skip">Skip to content</a>
    <header className="landing-nav"><div className="landing-container nav-inner">
      <a className="landing-logo" href="/" aria-label="Skytool home"><img src="/skytool.svg" width="29" height="29" alt="" />skytool<span className="logo-dot">.</span></a>
      <nav className="desktop-links" aria-label="Main navigation"><a href="/#features">Features</a><a href="/pricing">Pricing</a><a href="/#workflow">How it works</a></nav>
      <div className="nav-actions"><a className="login-link" href="/login">{status?.user ? 'Account' : 'Login'}</a>{launch('Launch App')}<button className="mobile-toggle" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} aria-controls="mobile-nav" onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button></div>
    </div>{menu && <nav id="mobile-nav" className="mobile-links" aria-label="Mobile navigation"><a onClick={() => setMenu(false)} href="/#features">Features</a><a href="/pricing">Pricing</a><a onClick={() => setMenu(false)} href="/#workflow">How it works</a><a href="/login">{status?.user ? 'Account' : 'Login'}</a></nav>}</header>

    <main id="main">
      {isLogin ? <section className="landing-account landing-container"><span className="eyebrow"><ShieldCheck size={14} />YOUR STUDIO ACCOUNT</span><h1>{status?.user ? 'Welcome back.' : 'Your next build starts here.'}</h1><p>{accountMessage}</p><div className="landing-cta-row">{status?.enabled && !status.user ? <a className="landing-button primary" href="/api/auth/login">Continue to secure login<ArrowUpRight size={18} /></a> : status?.user ? <button className="landing-button primary" onClick={openCredits}>Open account & wallet<Coins size={18} /></button> : <button className="landing-button secondary" onClick={openCredits}>Check account availability</button>}{launch()}</div><a className="text-link" href="/">Back to Skytool<ArrowRight size={15} /></a></section> : <>
      <section className="landing-hero landing-container">
        <div className="hero-orbit" aria-hidden="true" />
        <div className="hero-copy"><div className="hero-badge"><span />THE WORKSPACE FOR YOUR NEXT FIVEM BUILD<ArrowUpRight size={12} /></div>
          <h1 aria-label="Build. Customize. Export."><span className="hero-word" aria-hidden="true">Build.</span>{' '}<span className="hero-word" aria-hidden="true">Customize.</span><br /><span className="hero-word hero-export" aria-hidden="true">Export.</span></h1>
          <div className="living-copy" aria-label="Built for your next vision, detail and build."><span aria-hidden="true">Built for your next</span><span className="living-window" aria-hidden="true"><span className="living-track"><span>vision.</span><span>detail.</span><span>build.</span><span>vision.</span></span></span></div>
          <p>Your vehicle. Your vision. One studio.<br className="desktop-break" /> Go from original assets to a finish that’s unmistakably yours.</p>
          <div className="landing-cta-row">{launch()}<a className="landing-button secondary" href="#editor">Explore the workspace<ArrowRight size={17} /></a></div>
          <div className="hero-notes"><span><Check size={13} />Browser-based editor</span><span><Check size={13} />Original vehicle assets</span><span><Check size={13} />Free local tools</span></div>
          <button className="motion-toggle" aria-pressed={motionPaused} onClick={() => setMotionPaused(value => !value)}>{motionPaused ? <Play size={11} /> : <Pause size={11} />}{motionPaused ? 'Resume animations' : 'Pause animations'}</button>
        </div>
        <figure id="editor" className="editor-preview"><div className="preview-chrome"><span className="window-dots"><i /><i /><i /></span><span><Box size={12} /> SKYTOOL / VEHICLE WORKSPACE</span><span className="preview-live"><i />ACTUAL EDITOR</span></div><img src={landingImage('editor.jpg')} width="1600" height="1000" alt="Actual Skytool editor with an imported police vehicle in the Photoshoot garage, Scene Outliner and lighting properties" fetchPriority="high" /><figcaption><span><Focus size={13} />From the actual Skytool workspace</span><span>Original geometry. Original detail.</span></figcaption></figure>
        <div className="format-strip"><span>BUILT AROUND YOUR ASSETS</span><div>YFT <b>/</b> YTD <b>/</b> META <b>/</b> OBJ <b>/</b> GLB</div><span>ONE CONNECTED WORKFLOW<ArrowDownMark /></span></div>
      </section>

      <section id="features" className="landing-container landing-section landing-reveal"><div className="section-heading"><div><span className="eyebrow">01 / THE TOOLKIT</span><h2>Every detail.<br /><span>Under your control.</span></h2></div><p>A focused workspace for every part of the build.<br />Less switching tools. More making it yours.</p></div>
        <div className="feature-tabs" role="tablist" aria-label="Explore Skytool features">{features.map((item, index) => <button key={item.name} id={`feature-tab-${index}`} role="tab" aria-selected={active === index} aria-controls="feature-panel" tabIndex={active === index ? 0 : -1} onKeyDown={e => { let next = index; if (e.key === 'ArrowRight') next = (index + 1) % features.length; else if (e.key === 'ArrowLeft') next = (index + features.length - 1) % features.length; else if (e.key === 'Home') next = 0; else if (e.key === 'End') next = features.length - 1; else return; e.preventDefault(); setActive(next); document.getElementById(`feature-tab-${next}`)?.focus(); }} onClick={() => setActive(index)}><item.icon size={16} />{item.name}{item.paused && <small>PAUSED</small>}</button>)}</div>
        <div key={active} className="feature-panel" id="feature-panel" role="tabpanel" aria-labelledby={`feature-tab-${active}`} tabIndex={0}><div className="feature-copy"><div className="feature-icon"><feature.icon size={23} /></div><span className="eyebrow">{feature.paused ? 'IN DEVELOPMENT' : 'IN THE STUDIO'}</span><h3>{feature.tag}</h3><p>{feature.text}</p><p className="feature-detail">{feature.detail}</p>{!feature.paused && <a className="text-link" href="/app">Open the workspace<ArrowUpRight size={16} /></a>}</div><div className="feature-image"><img src={landingImage(feature.image)} loading="lazy" width="1600" height="1000" alt={`Actual Skytool ${feature.image === 'uv.jpg' ? 'UV Editor' : feature.name} workspace`} /></div></div>
      </section>

      <section className="landing-container landing-section landing-reveal" id="comparison"><div className="section-heading"><div><span className="eyebrow">02 / THE DIFFERENCE IS IN THE DETAIL</span><h2>Same vehicle.<br /><span>A different identity.</span></h2></div><div className="comparison-intro"><p>Slide to reveal the original imported livery.</p><span><ChevronsLeftRight size={15} />DRAG TO COMPARE</span></div></div>
        <div className="livery-comparison" style={{ '--comparison': `${comparison}%` } as CSSProperties}>
          <img src={landingImage('livery-after.jpg')} width="1240" height="698" loading="lazy" alt="Vehicle with its original imported police livery" />
          <img className="comparison-before" src={landingImage('livery-before.jpg')} width="1240" height="698" loading="lazy" alt="Same vehicle and camera with its livery paint artwork hidden" />
          <div className="comparison-labels" aria-hidden="true"><span>BASE / ARTWORK HIDDEN</span><span>IMPORTED LIVERY</span></div>
          <div className="comparison-divider" aria-hidden="true"><span><ChevronsLeftRight size={23} /></span></div>
          <input type="range" min="0" max="100" value={comparison} onChange={e => setComparison(Number(e.target.value))} aria-label="Compare vehicle before and after imported livery" aria-valuetext={`${comparison}% base vehicle, ${100 - comparison}% imported livery`} />
        </div><div className="comparison-caption"><span><ShieldCheck size={14} />Actual viewport captures. Same model. Same camera.</span><p>Existing imported artwork shown with paint artwork hidden / visible. Automatic Livery Studio generation is currently paused.</p></div>
      </section>

      <section id="workflow" className="workflow-section landing-reveal"><div className="landing-container"><div className="section-heading"><div><span className="eyebrow">03 / FROM FILE TO FINISH</span><h2>Your next build.<br /><span>Three clear steps.</span></h2></div><a className="text-link" href="/app">Start in the studio<ArrowUpRight size={17} /></a></div><div className="workflow-grid">{[
        { n: '01', title: 'Import', icon: Upload, text: 'Bring in your vehicle and texture files. Inspect the actual geometry, materials and original UV mapping.' },
        { n: '02', title: 'Customize', icon: SlidersHorizontal, text: 'Refine supported textures, UVs and lighting. Check every angle in a live 3D workspace.' },
        { n: '03', title: 'Export', icon: ArrowUpRight, text: 'Choose your output. Native exports are validated against supported edits before your files leave the studio.' },
      ].map(item => <article key={item.n}><div className="step-top"><item.icon size={25} /><span>{item.n}</span></div><h3>{item.title}<span>.</span></h3><p>{item.text}</p></article>)}</div></div></section>

      <section id="pricing" className="landing-container landing-section landing-reveal"><div className="section-heading"><div><span className="eyebrow">04 / STUDIO CREDITS</span><h2>Make more.<br /><span>Know what it costs.</span></h2></div><p>Free local tools. Clear quotes for priced operations.<br />You stay in control of every credit.</p></div><div className="pricing-grid"><article className="pricing-card"><div className="pricing-icon"><Box size={20} /></div><span className="eyebrow">THE CORE WORKSPACE</span><h3>Start creating.</h3><div className="price">Free<span>local tools</span></div><p>Your workspace for exploring, refining and previewing.</p><ul><li><Check />Local editing and real-time previews</li><li><Check />UV template PNG export</li><li><Check />Browser PNG, DDS, OBJ and GLB exports</li></ul>{launch('Open the editor')}</article>
        <article className="pricing-card featured"><span className="pricing-label">PAY-PER-OPERATION</span><div className="pricing-icon"><Coins size={20} /></div><span className="eyebrow">WHEN YOU NEED MORE</span><h3>Studio Credits.</h3><div className="credit-status"><span className={`status-dot ${status?.enabled ? 'enabled' : ''}`} />{!status ? accountError ? 'Temporarily unavailable' : 'Checking availability' : status.enabled ? 'Wallet available' : 'Not enabled on this server'}</div><p role="status">{pricingMessage}</p><ul><li><Check />Exact cost shown before execution</li><li><Check />Charged only after successful operations</li><li><Check />Wallet and transaction history</li></ul><button onClick={openCredits} className="landing-button primary">{status?.enabled ? 'Open Studio Credits' : 'View availability'}<ArrowUpRight size={18} /></button></article></div>
        {status?.enabled && status.user && <div className="published-packages" aria-label="Published credit packages">{packageState === 'loading' ? <p>Loading current packages…</p> : packageState === 'error' ? <p>Package prices could not be loaded. Open your wallet to retry.</p> : packs.length === 0 ? <p>No credit packages are currently published.</p> : packs.map(pack => <button key={pack.id} onClick={openCredits}><Coins size={18} /><span><strong>{pack.name}</strong>{pack.credits.toLocaleString()} credits</span><b>{new Intl.NumberFormat('en', { style: 'currency', currency: pack.currency }).format(pack.amount / 100)}</b><ArrowUpRight size={16} /></button>)}</div>}
        <p className="pricing-footnote"><ShieldCheck size={13} />Availability and prices are server-controlled. Native exports and offline renders depend on supported assets and configured services.</p>
      </section>

      <section id="faq" className="landing-container landing-section faq-section landing-reveal"><div><span className="eyebrow">THE DETAILS</span><h2>Good questions.<br /><span>Straight answers.</span></h2><p>A little clarity before your next build.</p></div><div className="faq-list">{faqs.map(([question, answer]) => <details key={question}><summary>{question}<ChevronDown size={18} /></summary><p>{answer}</p></details>)}</div></section>
      <section className="landing-container final-cta landing-reveal"><div className="final-grid" aria-hidden="true" /><span className="eyebrow"><Sparkles size={14} />YOUR NEXT BUILD IS WAITING</span><h2>Make it unmistakably<br /><span>yours.</span></h2><p>Bring your vehicle. Find your finish.</p>{launch('Launch Skytool')}<small>Start with the free local editing tools.</small></section>
      </>}
    </main>
    <footer className="landing-footer landing-container"><div><a className="landing-logo" href="/"><img src="/skytool.svg" width="25" height="25" alt="" />skytool<span className="logo-dot">.</span></a><p>A focused studio for FiveM vehicle creators.</p></div><nav aria-label="Footer"><a href="/#features">Features</a><a href="/pricing">Pricing</a><a href="/#faq">FAQ</a><a href="/app">Launch App<ArrowUpRight size={13} /></a></nav><div className="footer-bottom"><span>© {new Date().getFullYear()} Skytool.</span><span>Independent software. Not affiliated with Rockstar Games or Cfx.re.</span><span>BUILT FOR THE DETAILS.</span></div></footer>
  </div>;
}

function ArrowDownMark() { return <span aria-hidden="true">↘</span>; }
