import './index.css';

import * as Sentry from '@sentry/react';
import {
  apiFailureContext,
  configureClient,
  createQueryClient,
  createTestError,
  errorReportingOptions,
  isTestErrorRequested,
  type ApiError,
  type ClientConfig,
} from '@talktally/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './app';
import { appVersion } from './app-version';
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

// Unexpected API errors are shown by the screens, so nothing throws them: they are reported here,
// tagged with the correlation ID that finds the request in the API logs (ADR-0015). Before
// Sentry.init, or without Sentry, captureException does nothing.
function reportApiFailure(error: ApiError): void {
  Sentry.captureException(error, apiFailureContext(error));
}

const element = document.getElementById('root');
if (!element) throw new Error('Missing #root element in index.html');
// React 19 hands render errors to these handlers; Sentry reports them once it is initialized
// (ADR-0015). The callback keeps React's default logging to the console.
// https://docs.sentry.io/platforms/javascript/guides/react/#capture-react-errors-react-19
const sentryReactErrorHandler = Sentry.reactErrorHandler((error: unknown) => {
  console.error(error);
});
// React types `componentStack` as optional, Sentry's ErrorInfo as `string | null`.
function reportReactError(error: unknown, errorInfo: { componentStack?: string | undefined }) {
  sentryReactErrorHandler(error, { componentStack: errorInfo.componentStack ?? null });
}
const root = createRoot(element, {
  onUncaughtError: reportReactError,
  onCaughtError: reportReactError,
  onRecoverableError: reportReactError,
});
root.render(
  <p role="status" className="text-text-muted px-6 py-24 text-center text-sm">
    Loading…
  </p>,
);

try {
  const config = await resolveConfig();
  if (config.errorReporting) {
    Sentry.init(errorReportingOptions(config.errorReporting, appVersion));
    if (isTestErrorRequested(config.errorReporting, window.location.search)) {
      // Uncaught on purpose: Sentry's global error handler must report it.
      setTimeout(() => {
        throw createTestError();
      }, 0);
    }
  }
  configureClient(config);
  const queryClient = createQueryClient({ reportFailure: reportApiFailure });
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
