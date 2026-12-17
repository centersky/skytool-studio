import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Check,
  ChevronDown,
  ChevronsLeftRight,
  Coins,
  Focus,
  Grid2X2,
  Layers,
  Menu,
  Palette,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useStudioCredits } from './StudioCredits';
import { creditsApi } from '../utils/studioCredits';
import {
  FORMAT_MARQUEE_ITEMS,
  HERO_STAGE_MODES,
  SHOWCASE_FEATURES,
  SIREN_DEMO_PATTERNS,
  computeHeroParallaxLayers,
  computeHeroScrollFactor,
  computeScrollProgress,
  interpolateSplit,
  sampleSirenLedFrame,
  type HeroStageModeId,
} from '../utils/landingShowcase';
import '../landing.css';

const HERO_EASE = [0.16, 1, 0.3, 1] as const;
const HERO_HEADLINE_LINES = ['Your vision.', 'Your vehicle.', 'Your rules.'] as const;

const landingImage = (file: string) => `/assets/landing/${file}?v=rav4pz-e5109fbd-3ee33bdb`;

const FEATURE_ICONS = {
  uv: Grid2X2,
  materials: Layers,
  lights: Zap,
  photoshoot: Focus,
  livery: Palette,
} as const;

const FAQS: Array<[string, string]> = [
  [
    'What can I import?',
    'Skytool supports vehicle YFT and YTD files, associated META configurations, and supported OBJ / GLB / glTF models. Native compatibility is checked during import; unsupported data is reported instead of reconstructed.',
  ],
  [
    'Does Skytool generate liveries with AI?',
    'Yes. Livery Studio generates three concepts for a supported vehicle and projects stripes and lettering onto verified UV panels. You can preview each concept before applying it. This comparison shows existing imported artwork.',
  ],
  [
    'Are my exports ready for FiveM?',
    'Ready-to-Paint export supports validated native vehicles and texture edits while preserving original YFT data. Bounded UV, Emergency Lights, and Non-ELS exports run strict validation and complete missing META files before packaging.',
  ],
  [
    'How do Studio Credits work?',
    'Local editing, previews and browser exports are free. When billing is enabled, supported server operations show an exact credit quote before running. Credits are reserved and charged only after success; failed operations release the reservation.',
  ],
  [
    'What do I need for a 4K photoshoot?',
    'The interactive photo studio captures 4K PNGs directly in your browser. The separate offline Cycles option requires the configured Blender 4.5 LTS bridge. RAGE materials are translated within supported PBR limits.',
  ],
];

const WORKFLOW_STEPS = [
  {
    n: '01',
    title: 'Import',
    subtitle: 'Native RSC7 & 3D assets',
    icon: Upload,
    text: 'Drop in YFT, YTD, META, OBJ, or GLB files. Skytool inspects real geometry, bones, shaders, and original UV channels without altering source buffers.',
  },
  {
    n: '02',
    title: 'Customize',
    subtitle: 'UVs, materials & lightbars',
    icon: SlidersHorizontal,
    text: 'Export clean UV templates, preview paint finishes, tune siren BPM and flash patterns, or convert ELS lightbars to Non-ELS in a connected 3D viewport.',
  },
  {
    n: '03',
    title: 'Export',
    subtitle: 'Validated FiveM delivery',
    icon: ArrowUpRight,
    text: 'Package your finished build with verified binaries, complete META files, and 4K garage captures—ready to drop into your server resource folder.',
  },
] as const;

export default function LandingPage() {
  const { status, error: accountError, open: openCredits } = useStudioCredits();
  const [menu, setMenu] = useState(false);
  const [heroStageIndex, setHeroStageIndex] = useState(0);
  const [heroStageAuto, setHeroStageAuto] = useState(true);
  const [heroStageHover, setHeroStageHover] = useState(false);
  const [heroInView, setHeroInView] = useState(true);

  const [activeFeature, setActiveFeature] = useState(0);
  const [activeHotspotIndex, setActiveHotspotIndex] = useState(0);
  const [sirenPatternIndex, setSirenPatternIndex] = useState(0);
  const [sirenStep, setSirenStep] = useState(0);

  const [comparison, setComparison] = useState(50);
  const [comparisonTouched, setComparisonTouched] = useState(false);

  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [motionPaused, setMotionPaused] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [packs, setPacks] = useState<{ id: string; name: string; credits: number; amount: number; currency: string }[]>([]);
  const [packageState, setPackageState] = useState<'loading' | 'ready' | 'error'>('loading');

  const pageRef = useRef<HTMLDivElement>(null);
  const heroSectionRef = useRef<HTMLElement>(null);
  const heroStageRef = useRef<HTMLDivElement>(null);
  const comparisonSectionRef = useRef<HTMLElement>(null);
  const comparisonAnimRef = useRef<number | null>(null);
  const comparisonValueRef = useRef(50);
  const autoSweepPlayedRef = useRef(false);
  const parallaxRafRef = useRef<number | null>(null);
  const isLogin = window.location.pathname.replace(/\/$/, '') === '/login';

  useEffect(() => {
    comparisonValueRef.current = comparison;
  }, [comparison]);

  // Auto-cycle the 4 genuine Skytool workspace views unless paused, hovered, offscreen, or hidden.
  useEffect(() => {
    if (isLogin || motionPaused || !heroStageAuto || heroStageHover || !heroInView) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setHeroStageIndex(prev => (prev + 1) % HERO_STAGE_MODES.length);
    }, 5600);
    return () => window.clearInterval(id);
  }, [heroInView, heroStageAuto, heroStageHover, isLogin, motionPaused]);

  const cancelComparisonAnim = useCallback(() => {
    if (comparisonAnimRef.current !== null) {
      cancelAnimationFrame(comparisonAnimRef.current);
      comparisonAnimRef.current = null;
    }
  }, []);

  const animateComparisonTo = useCallback(
    (target: number, durationMs = 520) => {
      cancelComparisonAnim();
      const clamped = Math.max(0, Math.min(100, target));
      if (motionPaused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setComparison(clamped);
        return;
      }
      const startValue = comparisonValueRef.current;
      const startTime = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - startTime) / durationMs);
        const next = interpolateSplit(startValue, clamped, progress);
        setComparison(Math.round(next * 10) / 10);
        if (progress < 1) {
          comparisonAnimRef.current = requestAnimationFrame(step);
        } else {
          comparisonAnimRef.current = null;
          setComparison(clamped);
        }
      };
      comparisonAnimRef.current = requestAnimationFrame(step);
    },
    [cancelComparisonAnim, motionPaused],
  );

  const playComparisonSweep = useCallback(() => {
    cancelComparisonAnim();
    if (motionPaused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setComparison(50);
      return;
    }
    const startTime = performance.now();
    const totalMs = 2400;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / totalMs);
      let next: number;
      if (t < 0.35) {
        next = interpolateSplit(50, 14, t / 0.35);
      } else if (t < 0.75) {
        next = interpolateSplit(14, 86, (t - 0.35) / 0.4);
      } else {
        next = interpolateSplit(86, 50, (t - 0.75) / 0.25);
      }
      setComparison(Math.round(next * 10) / 10);
      if (t < 1) {
        comparisonAnimRef.current = requestAnimationFrame(step);
      } else {
        comparisonAnimRef.current = null;
        setComparison(50);
      }
    };
    comparisonAnimRef.current = requestAnimationFrame(step);
  }, [cancelComparisonAnim, motionPaused]);

  // Reset active hotspot when switching toolkit feature tab.
  useEffect(() => {
    setActiveHotspotIndex(0);
  }, [activeFeature]);

  // Live Emergency Lights LED preview ticker when Lights tab is active.
  useEffect(() => {
    if (isLogin || motionPaused) return;
    if (SHOWCASE_FEATURES[activeFeature]?.id !== 'lights') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const pattern = SIREN_DEMO_PATTERNS[sirenPatternIndex] || SIREN_DEMO_PATTERNS[0];
    const stepMs = Math.max(45, Math.round(60000 / (pattern.bpm * 2)));
    const id = window.setInterval(() => {
      setSirenStep(prev => (prev + 1) % 32);
    }, stepMs);
    return () => window.clearInterval(id);
  }, [isLogin, motionPaused, activeFeature, sirenPatternIndex]);

  // Scroll progress bar, reveal observer, hero offscreen pause, and one-time comparison sweep.
  useEffect(() => {
    const container = pageRef.current;
    if (!container) return;

    const target = window.location.pathname.replace(/\/$/, '') === '/pricing' ? 'pricing' : window.location.hash.slice(1);
    if (target) document.getElementById(target)?.scrollIntoView();

    const nodes = container.querySelectorAll(
      '.landing-reveal, .section-heading, .faq-section > div, .workflow-grid article, .pricing-card, .final-cta > :not(.final-grid)',
    );
    nodes.forEach((node, index) => {
      node.classList.add('motion-enter');
      const delay = node.matches('.workflow-grid article')
        ? (index % 3) * 110
        : node.matches('.pricing-card')
          ? (index % 2) * 110
          : 0;
      (node as HTMLElement).style.setProperty('--enter-delay', `${delay}ms`);
    });

    const revealObserver = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('revealed');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { root: container, rootMargin: '120px 0px 160px 0px', threshold: 0.01 },
    );
    nodes.forEach(node => revealObserver.observe(node));

    const hero = container.querySelector('.landing-hero');
    const heroVisibility = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          entry.target.classList.toggle('motion-visible', entry.isIntersecting);
          setHeroInView(entry.isIntersecting);
        });
      },
      { root: container },
    );
    if (hero) heroVisibility.observe(hero);

    const compSection = comparisonSectionRef.current;
    const compObserver = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (entry.isIntersecting && !autoSweepPlayedRef.current && !comparisonTouched) {
            autoSweepPlayedRef.current = true;
            playComparisonSweep();
            compObserver.disconnect();
          }
        }
      },
      { root: container, threshold: 0.35 },
    );
    if (compSection) compObserver.observe(compSection);

    let scrollRaf: number | null = null;
    const onScroll = () => {
      if (scrollRaf !== null) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = null;
        const progress = computeScrollProgress(container.scrollTop, container.scrollHeight, container.clientHeight);
        container.style.setProperty('--scroll-progress', String(progress));
        const heroEl = heroSectionRef.current;
        if (heroEl) {
          const heroFactor = computeHeroScrollFactor(container.scrollTop, heroEl.offsetHeight || window.innerHeight);
          heroEl.style.setProperty('--hero-scroll', String(heroFactor));
        }
        setScrolled(container.scrollTop > 24);
        const viewBottom = container.getBoundingClientRect().bottom + 140;
        nodes.forEach(node => {
          if (!node.classList.contains('revealed') && node.getBoundingClientRect().top <= viewBottom) {
            node.classList.add('revealed');
            revealObserver.unobserve(node);
          }
        });
      });
    };
    container.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    const onVisibility = () => container.classList.toggle('motion-background', document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    onVisibility();

    return () => {
      revealObserver.disconnect();
      heroVisibility.disconnect();
      compObserver.disconnect();
      container.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      if (scrollRaf !== null) cancelAnimationFrame(scrollRaf);
      if (parallaxRafRef.current !== null) cancelAnimationFrame(parallaxRafRef.current);
      cancelComparisonAnim();
    };
  }, [cancelComparisonAnim, comparisonTouched, playComparisonSweep]);

  useEffect(() => {
    if (!status?.enabled || !status.user) return;
    let cancelled = false;
    setPackageState('loading');
    creditsApi<typeof packs>('/api/credits/packages')
      .then(value => {
        if (!cancelled) {
          setPacks(value);
          setPackageState('ready');
        }
      })
      .catch(() => {
        if (!cancelled) setPackageState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [status?.enabled, status?.user?.id]);

  // Smooth rAF-throttled multi-depth mouse parallax across background, stage, and floating detail panels.
  const handleHeroPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (motionPaused || !heroInView) return;
      const el = heroStageRef.current;
      const section = heroSectionRef.current;
      if (!el || !section) return;
      const rect = section.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      if (parallaxRafRef.current !== null) cancelAnimationFrame(parallaxRafRef.current);
      parallaxRafRef.current = requestAnimationFrame(() => {
        parallaxRafRef.current = null;
        const layers = computeHeroParallaxLayers(nx, ny);
        el.style.setProperty('--back-x', `${layers.backX}px`);
        el.style.setProperty('--back-y', `${layers.backY}px`);
        el.style.setProperty('--tilt-x', `${layers.stageRotateX}deg`);
        el.style.setProperty('--tilt-y', `${layers.stageRotateY}deg`);
        el.style.setProperty('--card1-x', `${layers.primaryCardX}px`);
        el.style.setProperty('--card1-y', `${layers.primaryCardY}px`);
        el.style.setProperty('--card2-x', `${layers.secondaryCardX}px`);
        el.style.setProperty('--card2-y', `${layers.secondaryCardY}px`);
        el.style.setProperty('--spot-x', `${layers.spotX}%`);
        el.style.setProperty('--spot-y', `${layers.spotY}%`);
      });
    },
    [heroInView, motionPaused],
  );

  const handleHeroPointerLeave = useCallback(() => {
    const el = heroStageRef.current;
    if (!el) return;
    el.style.setProperty('--back-x', '0px');
    el.style.setProperty('--back-y', '0px');
    el.style.setProperty('--tilt-x', '0deg');
    el.style.setProperty('--tilt-y', '0deg');
    el.style.setProperty('--card1-x', '0px');
    el.style.setProperty('--card1-y', '0px');
    el.style.setProperty('--card2-x', '0px');
    el.style.setProperty('--card2-y', '0px');
    el.style.setProperty('--spot-x', '60%');
    el.style.setProperty('--spot-y', '24%');
  }, []);

  const selectHeroModeById = useCallback((modeId: HeroStageModeId) => {
    const idx = HERO_STAGE_MODES.findIndex(m => m.id === modeId);
    if (idx >= 0) {
      setHeroStageIndex(idx);
      setHeroStageAuto(false);
    }
  }, []);

  const handleCardSpotlight = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (motionPaused) return;
      const target = event.currentTarget;
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const x = ((event.clientX - rect.left) / rect.width) * 100;
      const y = ((event.clientY - rect.top) / rect.height) * 100;
      target.style.setProperty('--card-x', `${x.toFixed(1)}%`);
      target.style.setProperty('--card-y', `${y.toFixed(1)}%`);
    },
    [motionPaused],
  );

  const activeHeroStage = HERO_STAGE_MODES[heroStageIndex] || HERO_STAGE_MODES[0];

  const feature = SHOWCASE_FEATURES[activeFeature] || SHOWCASE_FEATURES[0];
  const FeatureIcon = FEATURE_ICONS[feature.id as keyof typeof FEATURE_ICONS] || Grid2X2;
  const activeHotspot = feature.hotspots[activeHotspotIndex] || feature.hotspots[0];
  const activeSirenPattern = SIREN_DEMO_PATTERNS[sirenPatternIndex] || SIREN_DEMO_PATTERNS[0];
  const sirenLeds = sampleSirenLedFrame(activeSirenPattern, sirenStep);

  const launch = (label = 'Launch the studio') => (
    <a className="landing-button primary" href="/app">
      {label}
      <ArrowUpRight size={17} />
    </a>
  );

  const pricingMessage = !status
    ? accountError
      ? 'Studio Credits is temporarily unavailable. Open the wallet to retry; no price or balance is assumed.'
      : 'Checking Studio Credits availability…'
    : !status.enabled
      ? 'Credit purchases are not enabled on this server. Explore the editor without credit charges.'
      : !status.user
        ? 'Sign in to see the current credit packages and your wallet. Prices come directly from this server.'
        : 'Choose a published package in your wallet. You’ll see the total before continuing to Stripe Checkout.';

  const accountMessage = !status
    ? accountError
      ? 'Account service is temporarily unavailable. Check availability to retry, or launch the editor.'
      : 'Checking account availability…'
    : !status.enabled
      ? 'Accounts and Studio Credits are not enabled on this server. You can still launch the editor without signing in.'
      : status.user
        ? `Signed in as ${status.user.name}. Open your wallet to manage credits, purchases and transactions.`
        : 'Sign in through the secure identity provider configured for this studio.';

  return (
    <div
      ref={pageRef}
      className={`skytool-landing${motionPaused ? ' motion-paused' : ''}${scrolled ? ' is-scrolled' : ''}`}
      onKeyDown={e => {
        if (e.key === 'Escape') setMenu(false);
      }}
    >
      <a href="#main" className="landing-skip">
        Skip to content
      </a>

      <header className="landing-nav">
        <div className="landing-container nav-inner">
          <a className="landing-logo" href="/" aria-label="Skytool home">
            <img src="/skytool.svg" width="28" height="28" alt="" />
            <span>
              skytool<span className="logo-dot">.</span>
            </span>
          </a>

          <nav className="desktop-links" aria-label="Main navigation">
            <a href="/#features">Features</a>
            <a href="/#comparison">Showcase</a>
            <a href="/#workflow">Workflow</a>
            <a href="/pricing">Pricing</a>
            <a href="/login">{status?.user ? 'Account' : 'Login'}</a>
          </nav>

          <div className="nav-actions">
            {launch('Launch App')}
            <button
              type="button"
              className="mobile-toggle"
              aria-label={menu ? 'Close menu' : 'Open menu'}
              aria-expanded={menu}
              aria-controls="mobile-nav"
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        <div className="nav-scroll-progress" aria-hidden="true" />

        {menu && (
          <nav id="mobile-nav" className="mobile-links" aria-label="Mobile navigation">
            <a onClick={() => setMenu(false)} href="/#features">
              Features
            </a>
            <a onClick={() => setMenu(false)} href="/#comparison">
              Showcase
            </a>
            <a onClick={() => setMenu(false)} href="/#workflow">
              Workflow
            </a>
            <a onClick={() => setMenu(false)} href="/pricing">
              Pricing
            </a>
            <a onClick={() => setMenu(false)} href="/login">
              {status?.user ? 'Account' : 'Login'}
            </a>
          </nav>
        )}
      </header>

      <main id="main">
        {isLogin ? (
          <section className="landing-account landing-container">
            <p className="kicker-line">Studio Account</p>
            <h1>{status?.user ? 'Welcome back.' : 'Your next build starts here.'}</h1>
            <p>{accountMessage}</p>
            <div className="landing-cta-row">
              {status?.enabled && !status.user ? (
                <a className="landing-button primary" href="/api/auth/login">
                  Continue to secure login
                  <ArrowUpRight size={17} />
                </a>
              ) : status?.user ? (
                <button type="button" className="landing-button primary" onClick={openCredits}>
                  Open account &amp; wallet
                  <Coins size={17} />
                </button>
              ) : (
                <button type="button" className="landing-button secondary" onClick={openCredits}>
                  Check account availability
                </button>
              )}
              {launch()}
            </div>
            <a className="text-link" href="/">
              Back to Skytool
              <ArrowRight size={15} />
            </a>
          </section>
        ) : (
          <>
            {/* CINEMATIC ART-DIRECTED HERO */}
            <MotionConfig reducedMotion={motionPaused ? 'always' : 'user'}>
              <section
                ref={heroSectionRef}
                className="landing-hero motion-visible"
                onPointerMove={handleHeroPointerMove}
                onPointerLeave={handleHeroPointerLeave}
              >
                <div className="hero-atmosphere" aria-hidden="true">
                  <div className="hero-key-light" />
                  <div className="hero-rim-light" />
                  <div className="hero-blueprint-grid" />
                  <div className="hero-floor-horizon" />
                </div>

                <div className="landing-container hero-cinema-grid">
                  {/* LEFT COLUMN: Editorial Category, Expressive Headline, CTAs & Synchronized Workspace Rail */}
                  <div className="hero-editorial">
                    <motion.div
                      className="hero-category-label"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.65, delay: 0.04, ease: HERO_EASE }}
                    >
                      <span className="hero-category-rule" aria-hidden="true" />
                      <span>3D Vehicle Studio · FiveM</span>
                    </motion.div>

                    <h1 className="hero-display-title" aria-label="Your vision. Your vehicle. Your rules.">
                      {HERO_HEADLINE_LINES.map((line, idx) => (
                        <span key={line} className="hero-line-mask" aria-hidden="true">
                          <motion.span
                            className={`hero-line${idx === 2 ? ' hero-line-accent' : ''}`}
                            initial={{ y: '108%', opacity: 0.01 }}
                            animate={{ y: '0%', opacity: 1 }}
                            transition={{ duration: 0.84, delay: 0.09 + idx * 0.095, ease: HERO_EASE }}
                          >
                            {line}
                          </motion.span>
                        </span>
                      ))}
                    </h1>

                    <motion.p
                      className="hero-subtitle"
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.72, delay: 0.34, ease: HERO_EASE }}
                    >
                      The professional vehicle customization studio built for FiveM creators.
                    </motion.p>

                    <motion.div
                      className="hero-cta-group"
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.72, delay: 0.42, ease: HERO_EASE }}
                    >
                      <a className="landing-button primary hero-primary-cta" href="/app">
                        <span>Launch Studio</span>
                        <ArrowUpRight size={17} />
                      </a>
                      <a className="landing-button secondary hero-secondary-cta" href="/#features">
                        <span>Explore Features</span>
                        <ArrowRight size={15} />
                      </a>
                    </motion.div>

                    {/* Synchronized Workspace Selector Rail */}
                    <motion.div
                      className="hero-workspace-rail"
                      initial={{ opacity: 0, y: 18 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.75, delay: 0.52, ease: HERO_EASE }}
                    >
                      <div className="hero-rail-header">
                        <span className="hero-rail-title">Active Workspace</span>
                        <button
                          type="button"
                          className="motion-toggle"
                          aria-pressed={motionPaused}
                          onClick={() => setMotionPaused(value => !value)}
                        >
                          {motionPaused ? <Play size={11} /> : <Pause size={11} />}
                          {motionPaused ? 'Resume motion' : 'Pause motion'}
                        </button>
                      </div>

                      <div className="hero-workspace-tabs" role="tablist" aria-label="Switch Skytool workspace showcase">
                        {HERO_STAGE_MODES.map((mode, idx) => {
                          const isActive = heroStageIndex === idx;
                          const isCycling = isActive && heroStageAuto && !heroStageHover && !motionPaused && heroInView;
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              role="tab"
                              aria-selected={isActive}
                              className={`hero-ws-tab${isActive ? ' is-active' : ''}${isCycling ? ' is-cycling' : ''}`}
                              onClick={() => {
                                setHeroStageIndex(idx);
                                setHeroStageAuto(false);
                              }}
                            >
                              {isActive && (
                                <motion.span
                                  layoutId="heroWorkspaceIndicator"
                                  className="hero-ws-indicator"
                                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                                />
                              )}
                              <span className="hero-ws-code">{mode.code}</span>
                              <span className="hero-ws-label">{mode.label}</span>
                              {isActive && <span className="hero-ws-progress" aria-hidden="true" />}
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  </div>

                  {/* RIGHT COLUMN: Layered Perspective Showcase with Genuine Cropped Detail Panels */}
                  <div
                    ref={heroStageRef}
                    className="hero-stage-composition"
                    onPointerEnter={() => setHeroStageHover(true)}
                    onPointerLeave={() => setHeroStageHover(false)}
                  >
                    {/* Depth Plane 1: Atmospheric Studio Backplate */}
                    <div className="hero-stage-backplate" aria-hidden="true">
                      <div className="hero-backplate-glow" />
                      <div className="hero-backplate-reflection" />
                    </div>

                    {/* Depth Plane 2: Angled Perspective Studio Viewport */}
                    <motion.figure
                      id="editor"
                      className="hero-stage-perspective-wrap"
                      initial={{ opacity: 0, y: 34, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.96, delay: 0.16, ease: HERO_EASE }}
                    >
                      <div className="hero-stage-bezel">
                        <div className="stage-spotlight" aria-hidden="true" />
                        <div className="hero-glass-sheen" aria-hidden="true" />

                        <div className="hero-stage-viewport">
                          <AnimatePresence mode="sync" initial={false}>
                            <motion.img
                              key={activeHeroStage.id}
                              src={landingImage(activeHeroStage.image)}
                              width="1600"
                              height="1000"
                              alt={activeHeroStage.alt}
                              fetchPriority="high"
                              loading="eager"
                              className="hero-stage-image"
                              initial={{ opacity: 0, scale: 1.032, x: 12 }}
                              animate={{ opacity: 1, scale: 1, x: 0 }}
                              exit={{ opacity: 0, scale: 0.985, x: -10 }}
                              transition={{ duration: 0.62, ease: HERO_EASE }}
                            />
                          </AnimatePresence>
                          <div className="hero-stage-vignette" aria-hidden="true" />
                        </div>

                        <figcaption className="hero-stage-readout">
                          <span className="hero-readout-index">
                            {activeHeroStage.code} / 04 · <strong>{activeHeroStage.label}</strong>
                          </span>
                          <span className="hero-readout-caption">{activeHeroStage.caption}</span>
                        </figcaption>
                      </div>
                    </motion.figure>

                    {/* Depth Plane 3A: Lower-Left Floating Genuine Product Detail Panel */}
                    <motion.div
                      className="hero-detail-anchor anchor-primary"
                      initial={{ opacity: 0, y: 28, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.85, delay: 0.42, ease: HERO_EASE }}
                    >
                      <AnimatePresence mode="wait">
                        <motion.button
                          key={`${activeHeroStage.id}-${activeHeroStage.primaryDetail.id}`}
                          type="button"
                          className="hero-detail-card"
                          onClick={() => selectHeroModeById(activeHeroStage.primaryDetail.targetModeId)}
                          aria-label={`Inspect ${activeHeroStage.primaryDetail.title} workspace`}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.36, ease: HERO_EASE }}
                        >
                          <div className="hero-detail-head">
                            <strong>{activeHeroStage.primaryDetail.title}</strong>
                            <span>{activeHeroStage.primaryDetail.meta}</span>
                          </div>
                          <div className="hero-detail-crop">
                            <img
                              src={landingImage(activeHeroStage.primaryDetail.image)}
                              width="1600"
                              height="1000"
                              alt={activeHeroStage.primaryDetail.alt}
                              loading="eager"
                              style={{
                                transformOrigin: `${activeHeroStage.primaryDetail.originX}% ${activeHeroStage.primaryDetail.originY}%`,
                                transform: `scale(${activeHeroStage.primaryDetail.scale})`,
                              }}
                            />
                          </div>
                        </motion.button>
                      </AnimatePresence>
                    </motion.div>

                    {/* Depth Plane 3B: Upper-Right Floating Genuine Product Detail Panel */}
                    <motion.div
                      className="hero-detail-anchor anchor-secondary"
                      initial={{ opacity: 0, y: -22, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.85, delay: 0.52, ease: HERO_EASE }}
                    >
                      <AnimatePresence mode="wait">
                        <motion.button
                          key={`${activeHeroStage.id}-${activeHeroStage.secondaryDetail.id}`}
                          type="button"
                          className="hero-detail-card"
                          onClick={() => selectHeroModeById(activeHeroStage.secondaryDetail.targetModeId)}
                          aria-label={`Inspect ${activeHeroStage.secondaryDetail.title} workspace`}
                          initial={{ opacity: 0, y: -10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 8 }}
                          transition={{ duration: 0.36, ease: HERO_EASE }}
                        >
                          <div className="hero-detail-head">
                            <strong>{activeHeroStage.secondaryDetail.title}</strong>
                            <span>{activeHeroStage.secondaryDetail.meta}</span>
                          </div>
                          <div className="hero-detail-crop">
                            <img
                              src={landingImage(activeHeroStage.secondaryDetail.image)}
                              width="1600"
                              height="1000"
                              alt={activeHeroStage.secondaryDetail.alt}
                              loading="eager"
                              style={{
                                transformOrigin: `${activeHeroStage.secondaryDetail.originX}% ${activeHeroStage.secondaryDetail.originY}%`,
                                transform: `scale(${activeHeroStage.secondaryDetail.scale})`,
                              }}
                            />
                          </div>
                        </motion.button>
                      </AnimatePresence>
                    </motion.div>
                  </div>
                </div>

                {/* CONTINUOUS FORMAT MARQUEE BRIDGING HERO INTO TOOLKIT */}
                <div className="landing-container">
                  <div className="format-marquee" aria-label="Supported FiveM and 3D file formats">
                    <div className="format-marquee-track">
                      {[0, 1].map(copyIdx => (
                        <div key={copyIdx} className="format-marquee-group" aria-hidden={copyIdx === 1}>
                          {FORMAT_MARQUEE_ITEMS.map(item => (
                            <span key={`${copyIdx}-${item}`} className="format-marquee-item">
                              {item}
                              <b aria-hidden="true">·</b>
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            </MotionConfig>

            {/* 01. INTERACTIVE TOOLKIT SHOWCASE */}
            <section id="features" className="landing-container landing-section landing-reveal">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">01. The Toolkit</p>
                  <h2>
                    Every detail.
                    <br />
                    <span>Under your control.</span>
                  </h2>
                </div>
                <p>
                  Switch workspaces or click numbered callouts on the live captures to inspect each tool up close.
                </p>
              </div>

              <div className="feature-tabs" role="tablist" aria-label="Explore Skytool features">
                {SHOWCASE_FEATURES.map((item, index) => {
                  const TabIcon = FEATURE_ICONS[item.id as keyof typeof FEATURE_ICONS] || Grid2X2;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      id={`feature-tab-${index}`}
                      role="tab"
                      aria-selected={activeFeature === index}
                      aria-controls="feature-panel"
                      tabIndex={activeFeature === index ? 0 : -1}
                      onKeyDown={e => {
                        let next = index;
                        if (e.key === 'ArrowRight') next = (index + 1) % SHOWCASE_FEATURES.length;
                        else if (e.key === 'ArrowLeft') next = (index + SHOWCASE_FEATURES.length - 1) % SHOWCASE_FEATURES.length;
                        else if (e.key === 'Home') next = 0;
                        else if (e.key === 'End') next = SHOWCASE_FEATURES.length - 1;
                        else return;
                        e.preventDefault();
                        setActiveFeature(next);
                        document.getElementById(`feature-tab-${next}`)?.focus();
                      }}
                      onClick={() => setActiveFeature(index)}
                    >
                      <TabIcon size={15} />
                      <span>{item.name}</span>
                      {item.paused && <span className="tab-paused-note">· Paused</span>}
                    </button>
                  );
                })}
              </div>

              <div
                key={feature.id}
                className="feature-panel"
                id="feature-panel"
                role="tabpanel"
                aria-labelledby={`feature-tab-${activeFeature}`}
                tabIndex={0}
              >
                <div className="feature-copy">
                  <div className="feature-header-row">
                    <div className="feature-icon">
                      <FeatureIcon size={22} />
                    </div>
                    <p className="feature-status-line">
                      {feature.paused ? 'In Development · Manual tools active' : `${feature.shortLabel} · Live in studio`}
                    </p>
                  </div>

                  <h3>{feature.tag}</h3>
                  <p>{feature.text}</p>
                  <p className="feature-detail">{feature.detail}</p>

                  {/* Interactive hotspot inspector list */}
                  <div className="hotspot-inspector" role="group" aria-label={`${feature.name} workspace highlights`}>
                    {feature.hotspots.map((spot, idx) => (
                      <button
                        key={spot.id}
                        type="button"
                        className={`hotspot-item${activeHotspotIndex === idx ? ' is-active' : ''}`}
                        aria-pressed={activeHotspotIndex === idx}
                        onClick={() => setActiveHotspotIndex(idx)}
                        onMouseEnter={() => setActiveHotspotIndex(idx)}
                      >
                        <span className="hotspot-num">{spot.index}</span>
                        <span>
                          <strong>{spot.label}</strong>
                          <small>{spot.detail}</small>
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Live interactive LED siren preview strictly on Emergency Lights showcase */}
                  {feature.id === 'lights' && (
                    <div className="siren-live-demo" aria-label="Interactive emergency lightbar pattern preview">
                      <div className="siren-demo-header">
                        <span>Live siren pattern preview</span>
                        <span className="siren-demo-bpm">{activeSirenPattern.bpm} BPM</span>
                      </div>
                      <div className="siren-led-bar" aria-hidden="true">
                        {sirenLeds.map((led, idx) => (
                          <span
                            key={idx}
                            className={`siren-led zone-${led.zone}${led.lit ? ' is-lit' : ''}`}
                          />
                        ))}
                      </div>
                      <div className="siren-preset-row">
                        {SIREN_DEMO_PATTERNS.map((preset, idx) => (
                          <button
                            key={preset.id}
                            type="button"
                            className={sirenPatternIndex === idx ? 'is-active' : ''}
                            aria-pressed={sirenPatternIndex === idx}
                            onClick={() => {
                              setSirenPatternIndex(idx);
                              setSirenStep(0);
                            }}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!feature.paused && (
                    <a className="text-link" href="/app">
                      Open {feature.name} in studio
                      <ArrowUpRight size={15} />
                    </a>
                  )}
                </div>

                {/* Interactive annotated workspace stage */}
                <div className="feature-stage">
                  <div className="feature-image">
                    <img
                      src={landingImage(feature.image)}
                      loading="lazy"
                      width="1600"
                      height="1000"
                      alt={feature.alt}
                    />
                    <div className="feature-hotspot-layer">
                      {feature.hotspots.map((spot, idx) => (
                        <button
                          key={spot.id}
                          type="button"
                          className={`hotspot-pin${activeHotspotIndex === idx ? ' is-active' : ''}`}
                          style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
                          aria-label={`Inspect ${spot.label}`}
                          aria-pressed={activeHotspotIndex === idx}
                          onClick={() => setActiveHotspotIndex(idx)}
                          onMouseEnter={() => setActiveHotspotIndex(idx)}
                        >
                          <span className="hotspot-pin-ring" aria-hidden="true" />
                          <span>{spot.index}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="feature-stage-bar">
                    <span>{feature.workspaceCaption}</span>
                    {activeHotspot && <span className="feature-stage-focus">Selected: {activeHotspot.label}</span>}
                  </div>
                </div>
              </div>
            </section>

            {/* 02. ANIMATED 4K BEFORE / AFTER SHOWCASE */}
            <section
              ref={comparisonSectionRef}
              className="landing-container landing-section landing-reveal"
              id="comparison"
            >
              <div className="section-heading">
                <div>
                  <p className="eyebrow">02. Livery Showcase</p>
                  <h2>
                    Same vehicle.
                    <br />
                    <span>A different identity.</span>
                  </h2>
                </div>
                <div className="comparison-controls">
                  <p>Drag across the garage capture or jump to a split view.</p>
                  <div className="comparison-presets" role="group" aria-label="Comparison split presets">
                    <button
                      type="button"
                      className={comparison >= 95 ? 'is-active' : ''}
                      onClick={() => {
                        setComparisonTouched(true);
                        animateComparisonTo(100);
                      }}
                    >
                      Base Only
                    </button>
                    <button
                      type="button"
                      className={comparison > 42 && comparison < 58 ? 'is-active' : ''}
                      onClick={() => {
                        setComparisonTouched(true);
                        animateComparisonTo(50);
                      }}
                    >
                      50 / 50 Split
                    </button>
                    <button
                      type="button"
                      className={comparison <= 5 ? 'is-active' : ''}
                      onClick={() => {
                        setComparisonTouched(true);
                        animateComparisonTo(0);
                      }}
                    >
                      Full Livery
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setComparisonTouched(true);
                        playComparisonSweep();
                      }}
                    >
                      <RotateCcw size={12} />
                      Sweep
                    </button>
                  </div>
                </div>
              </div>

              <div className="livery-comparison" style={{ '--comparison': `${comparison}%` } as CSSProperties}>
                <img
                  src={landingImage('livery-after.jpg')}
                  width="1240"
                  height="698"
                  loading="lazy"
                  alt="Slovak Police vehicle with imported livery"
                />
                <img
                  className="comparison-before"
                  src={landingImage('livery-before.jpg')}
                  width="1240"
                  height="698"
                  loading="lazy"
                  alt="Same vehicle and camera in clean pearl-white base paint"
                />
                <div className="comparison-labels" aria-hidden="true">
                  <span>Pearl White Base</span>
                  <span>Imported Livery</span>
                </div>
                <div className="comparison-divider" aria-hidden="true">
                  <span>
                    <ChevronsLeftRight size={21} />
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(comparison)}
                  onPointerDown={() => {
                    setComparisonTouched(true);
                    cancelComparisonAnim();
                  }}
                  onChange={e => {
                    setComparisonTouched(true);
                    cancelComparisonAnim();
                    setComparison(Number(e.target.value));
                  }}
                  aria-label="Compare vehicle before and after imported livery"
                  aria-valuetext={`${Math.round(comparison)}% base vehicle, ${Math.round(100 - comparison)}% imported livery`}
                />
              </div>

              <div className="comparison-caption">
                <span>
                  <ShieldCheck size={14} />
                  Same model · Same camera · Clean pearl-white base vs. Slovak Polícia livery
                </span>
                <p>
                  Studio comparison of the original base paint and imported artwork.
                </p>
              </div>
            </section>

            {/* 03. ANIMATED WORKFLOW PIPELINE */}
            <section id="workflow" className="workflow-section landing-reveal">
              <div className="landing-container">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">03. From File to Finish</p>
                    <h2>
                      Your next build.
                      <br />
                      <span>Three clear steps.</span>
                    </h2>
                  </div>
                  <a className="text-link" href="/app">
                    Start in the studio
                    <ArrowUpRight size={16} />
                  </a>
                </div>

                <div className="workflow-stage">
                  <div className="workflow-connector" aria-hidden="true">
                    <span className="workflow-beam" />
                  </div>
                  <div className="workflow-grid">
                    {WORKFLOW_STEPS.map(item => (
                      <article
                        key={item.n}
                        className="workflow-card"
                        onPointerMove={handleCardSpotlight}
                      >
                        <div className="step-top">
                          <span className="step-icon-box">
                            <item.icon size={20} />
                          </span>
                          <span className="step-number">{item.n}</span>
                        </div>
                        <p className="step-subtitle">{item.subtitle}</p>
                        <h3>
                          {item.title}
                          <span>.</span>
                        </h3>
                        <p>{item.text}</p>
                      </article>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* 04. PRICING & STUDIO CREDITS */}
            <section id="pricing" className="landing-container landing-section landing-reveal">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">04. Studio Credits</p>
                  <h2>
                    Make more.
                    <br />
                    <span>Know what it costs.</span>
                  </h2>
                </div>
                <p>
                  Free local tools. Exact quotes before priced operations run.
                  <br />
                  You stay in control of every credit.
                </p>
              </div>

              <div className="pricing-grid">
                <article className="pricing-card" onPointerMove={handleCardSpotlight}>
                  <div className="pricing-icon">
                    <Box size={20} />
                  </div>
                  <p className="pricing-kicker">The Core Workspace</p>
                  <h3>Start creating.</h3>
                  <div className="price">
                    Free<span>local tools</span>
                  </div>
                  <p>Your workspace for inspecting, refining, and previewing builds directly in the browser.</p>
                  <ul>
                    <li>
                      <Check size={14} />
                      Local 3D editing and real-time previews
                    </li>
                    <li>
                      <Check size={14} />
                      Clean UV template PNG exports
                    </li>
                    <li>
                      <Check size={14} />
                      Browser PNG, DDS, OBJ, and GLB exports
                    </li>
                  </ul>
                  {launch('Open the editor')}
                </article>

                <article className="pricing-card featured" onPointerMove={handleCardSpotlight}>
                  <div className="pricing-icon">
                    <Coins size={20} />
                  </div>
                  <p className="pricing-kicker">Pay-per-operation · When you need more</p>
                  <h3>Studio Credits.</h3>
                  <div className="credit-status">
                    <ShieldCheck size={15} className={status?.enabled ? 'status-ready' : 'status-muted'} />
                    <span>
                      {!status
                        ? accountError
                          ? 'Temporarily unavailable'
                          : 'Checking availability'
                        : status.enabled
                          ? 'Wallet available on this server'
                          : 'Not enabled on this server'}
                    </span>
                  </div>
                  <p role="status">{pricingMessage}</p>
                  <ul>
                    <li>
                      <Check size={14} />
                      Exact credit quote shown before execution
                    </li>
                    <li>
                      <Check size={14} />
                      Charged only after verified completion
                    </li>
                    <li>
                      <Check size={14} />
                      Wallet balance and transaction history
                    </li>
                  </ul>
                  <button type="button" onClick={openCredits} className="landing-button primary">
                    {status?.enabled ? 'Open Studio Credits' : 'View availability'}
                    <ArrowUpRight size={17} />
                  </button>
                </article>
              </div>

              {status?.enabled && status.user && (
                <div className="published-packages" aria-label="Published credit packages">
                  {packageState === 'loading' ? (
                    <p>Loading current packages…</p>
                  ) : packageState === 'error' ? (
                    <p>Package prices could not be loaded. Open your wallet to retry.</p>
                  ) : packs.length === 0 ? (
                    <p>No credit packages are currently published.</p>
                  ) : (
                    packs.map(pack => (
                      <button type="button" key={pack.id} onClick={openCredits}>
                        <Coins size={18} />
                        <span>
                          <strong>{pack.name}</strong>
                          {pack.credits.toLocaleString()} credits
                        </span>
                        <b>
                          {new Intl.NumberFormat('en', { style: 'currency', currency: pack.currency }).format(
                            pack.amount / 100,
                          )}
                        </b>
                        <ArrowUpRight size={16} />
                      </button>
                    ))
                  )}
                </div>
              )}

              <p className="pricing-footnote">
                <ShieldCheck size={13} />
                Availability and prices are server-controlled. Native exports and offline renders depend on supported assets and configured services.
              </p>
            </section>

            {/* ANIMATED FAQ SECTION */}
            <section id="faq" className="landing-container landing-section faq-section landing-reveal">
              <div>
                <p className="eyebrow">05. Frequently Asked</p>
                <h2>
                  Good questions.
                  <br />
                  <span>Straight answers.</span>
                </h2>
                <p>Clear technical boundaries before you start your next build.</p>
              </div>

              <div className="faq-list">
                {FAQS.map(([question, answer], idx) => {
                  const isOpen = openFaqIndex === idx;
                  const panelId = `faq-answer-${idx}`;
                  return (
                    <div key={question} className={`faq-item${isOpen ? ' is-open' : ''}`}>
                      <button
                        type="button"
                        className="faq-trigger"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      >
                        <span>{question}</span>
                        <ChevronDown size={17} />
                      </button>
                      <div id={panelId} className="faq-body" aria-hidden={!isOpen}>
                        <div>
                          <p>{answer}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* FINAL CTA */}
            <section className="landing-container final-cta landing-reveal">
              <div className="final-grid" aria-hidden="true" />
              <div className="final-horizon" aria-hidden="true" />
              <p className="eyebrow">Ready when you are</p>
              <h2>
                Make it unmistakably
                <br />
                <span>yours.</span>
              </h2>
              <p>Bring your vehicle. Shape every panel, material, and lightbar in one studio.</p>
              {launch('Launch Skytool')}
              <small>Start immediately with free local editing tools.</small>
            </section>
          </>
        )}
      </main>

      <footer className="landing-footer landing-container">
        <div>
          <a className="landing-logo" href="/">
            <img src="/skytool.svg" width="24" height="24" alt="" />
            <span>
              skytool<span className="logo-dot">.</span>
            </span>
          </a>
          <p>A focused studio for FiveM vehicle creators.</p>
        </div>

        <nav aria-label="Footer">
          <a href="/#features">Features</a>
          <a href="/#comparison">Showcase</a>
          <a href="/pricing">Pricing</a>
          <a href="/#faq">FAQ</a>
          <a href="/app">
            Launch App
            <ArrowUpRight size={13} />
          </a>
        </nav>

        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Skytool.</span>
          <span>Independent software. Not affiliated with Rockstar Games or Cfx.re.</span>
        </div>
      </footer>
    </div>
  );
}
