import './index.css';

import { configureClient, createQueryClient, type ClientConfig } from '@talktally/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './app';
import { loadConfig } from './config';
import { startupErrorMessage } from './messages';
import { createAppRouter } from './router';

async function resolveConfig(): Promise<ClientConfig> {
  // Replaced at build time: production builds contain neither the mocks nor MSW.
  if (import.meta.env.MODE === 'mock') {
    const { startMockApi } = await import('./mocks/browser');
    return startMockApi();
  }
  return loadConfig();
}

const element = document.getElementById('root');
if (!element) throw new Error('Missing #root element in index.html');
const root = createRoot(element);
root.render(
  <p role="status" className="text-text-muted px-6 py-24 text-center text-sm">
    Loading…
  </p>,
);

try {
  configureClient(await resolveConfig());
  const queryClient = createQueryClient();
  root.render(
    <StrictMode>
      <App queryClient={queryClient} router={createAppRouter({ queryClient })} />
    </StrictMode>,
  );
} catch (error) {
  console.error('Startup failed', error);
  root.render(
    <main className="mx-auto max-w-sm px-6 py-24">
      <p role="alert" className="text-danger text-sm">
        {startupErrorMessage}
      </p>
    </main>,
  );
}
