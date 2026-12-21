import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import {createRoot} from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import './index.css';
import { StoreSettingsProvider } from './lib/storeSettings';
import { MemberProvider } from './lib/members';

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  private readonly childContent: ReactNode;

  constructor(props: { children: ReactNode }) {
    super(props);
    this.childContent = props.children;
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Storefront render error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen flex items-center justify-center bg-background px-6 text-center">
          <div className="max-w-md">
            <h1 className="text-2xl font-bold text-on-background">We could not load the store</h1>
            <p className="mt-3 text-on-surface-variant">Please refresh the page. If the problem continues, try opening it again in a private tab.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-lg bg-primary px-5 py-3 font-semibold text-on-primary"
            >
              Reload store
            </button>
          </div>
        </main>
      );
    }

    return this.childContent;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <BrowserRouter>
        <StoreSettingsProvider>
          <MemberProvider>
            <App />
          </MemberProvider>
        </StoreSettingsProvider>
      </BrowserRouter>
    </AppErrorBoundary>
  </StrictMode>,
);
