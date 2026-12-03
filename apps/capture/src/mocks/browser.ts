// `pnpm dev:mock`: the app runs against the MSW mocks of Cognito and AppSync, without AWS. Sign in
// as owner@example.com (any password), invited@example.com (sets a new password) or
// totp@example.com (code 123456). The MSW Vite plugin serves the worker (vite.config.ts).
import { createMockHandlers, mockClientConfig } from '@talktally/client/mocks';
import type { ClientConfig } from '@talktally/client';
import { setupWorker } from 'msw/browser';

export async function startMockApi(): Promise<ClientConfig> {
  await setupWorker(...createMockHandlers(mockClientConfig)).start({
    onUnhandledFrame: 'bypass',
  });
  return mockClientConfig;
}
