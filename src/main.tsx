import {createRoot} from 'react-dom/client';
import { lazy, Suspense } from 'react';
import LandingPage from './components/LandingPage.tsx';
import { StudioCreditsProvider } from './components/StudioCredits.tsx';
import './index.css';

const App = lazy(() => import('./App.tsx'));
const url = new URL(window.location.href);
const editor = /^\/app\/?$/.test(url.pathname) || url.searchParams.has('studioCheckout');
createRoot(document.getElementById('root')!).render(<StudioCreditsProvider>
  {editor ? <Suspense fallback={<div className="grid h-screen place-items-center text-sm text-gray-400">Opening Skytool studio…</div>}><App /></Suspense> : <LandingPage />}
</StudioCreditsProvider>);
