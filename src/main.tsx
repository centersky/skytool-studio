import { createRoot } from 'react-dom/client';
import { Component, lazy, Suspense, type ReactNode } from 'react';
import LandingPage from './components/LandingPage.tsx';
import { StudioCreditsProvider } from './components/StudioCredits.tsx';
import './index.css';

async function loadAppWithRetry(attempts = 3): Promise<typeof import('./App.tsx')> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await import('./App.tsx');
    } catch (error) {
      lastError = error;
      if (i < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, i)));
      }
    }
  }
  throw lastError;
}

class StudioLoadBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="grid h-screen place-items-center bg-[#181818] px-6 text-center text-gray-200">
          <div className="max-w-sm rounded border border-[#3D3D3D] bg-[#282828] p-5 shadow-lg">
            <h1 className="text-sm font-semibold text-white">Could not load Skytool studio</h1>
            <p className="mt-2 text-xs text-gray-400">
              {this.state.error.message || 'A studio module failed to load.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded bg-[#4772B3] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#5682C4]"
            >
              Reload studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const App = lazy(() => loadAppWithRetry());
const url = new URL(window.location.href);
const editor = /^\/app\/?$/.test(url.pathname) || url.searchParams.has('studioCheckout');
createRoot(document.getElementById('root')!).render(
  <StudioCreditsProvider>
    {editor ? (
      <StudioLoadBoundary>
        <Suspense
          fallback={
            <div className="grid h-screen place-items-center bg-[#181818] text-sm text-gray-400">
              Opening Skytool studio…
            </div>
          }
        >
          <App />
        </Suspense>
      </StudioLoadBoundary>
    ) : (
      <LandingPage />
    )}
  </StudioCreditsProvider>
);
