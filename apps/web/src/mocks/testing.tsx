// Helpers of the app tests: the whole app runs in jsdom against the MSW mocks of Cognito and
// AppSync (packages/client/src/mocks).
import { configureClient, createQueryClient, signOut } from '@talktally/client';
import { createMockHandlers, mockClientConfig } from '@talktally/client/mocks';
import { createMemoryHistory } from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { graphql } from 'msw/graphql';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';

import { App } from '../app';
import { createAppRouter } from '../router';

export const api = graphql.link(mockClientConfig.graphqlUrl);

/** Starts the mock API for the tests of the calling file and resets it after each test. */
export function setUpMockApi() {
  const server = setupServer(...createMockHandlers());

  beforeAll(() => {
    server.listen({ onUnhandledFrame: 'error' });
    configureClient(mockClientConfig);
  });

  // jsdom has no scrolling; the router restores the scroll position after each navigation.
  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    vi.useRealTimers();
    cleanup();
    await signOut();
    server.resetHandlers();
  });

  afterAll(() => {
    server.close();
  });

  return server;
}

/** Renders the whole app at `path`; the query client is returned for checks of its cache. */
export function renderApp(path = '/') {
  const queryClient = createQueryClient();
  // The retry policy is tested in packages/client; here a failure shows at once.
  queryClient.setDefaultOptions({ queries: { retry: false } });
  const router = createAppRouter({
    queryClient,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<App queryClient={queryClient} router={router} />);
  return queryClient;
}

export async function signInAs(email: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), 'any password');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  return user;
}
