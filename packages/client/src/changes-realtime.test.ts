// watchChanges with the real Amplify client against the MSW mock of AppSync's real-time endpoint:
// the WebSocket protocol, the Hub event of an acknowledged subscription and a signal after a save.
import { QueryClient } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

import { signIn, signOut } from './auth';
import { watchChanges } from './changes';
import { configureClient } from './config';
import { meQueryKey, updateSettings } from './me';
import { createMockHandlers, mockClientConfig, mockMe, mockUsers } from './mocks';

const server = setupServer(...createMockHandlers());
const owner = 'mock-owner';
let stop: (() => void) | undefined;

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
  configureClient(mockClientConfig);
});

afterEach(async () => {
  stop?.();
  stop = undefined;
  await signOut();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

function cachedSettings() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(meQueryKey, mockMe(owner));
  return queryClient;
}

const isStale = (queryClient: QueryClient) =>
  queryClient.getQueryState(meQueryKey)?.isInvalidated ?? false;

it('refetches the settings once AppSync acknowledges the subscription, and on each signal', async () => {
  await signIn(mockUsers.signedIn, 'any password');
  const queryClient = cachedSettings();
  stop = watchChanges(queryClient, owner);

  // A change saved before the subscription was acknowledged sent no signal here.
  await vi.waitFor(
    () => {
      expect(isStale(queryClient)).toBe(true);
    },
    { timeout: 10_000 },
  );

  queryClient.setQueryData(meQueryKey, mockMe(owner));
  expect(isStale(queryClient)).toBe(false);
  try {
    await updateSettings({ timeZone: 'America/New_York' });
    await vi.waitFor(() => {
      expect(isStale(queryClient)).toBe(true);
    });
  } finally {
    await updateSettings({ timeZone: null });
  }
});
