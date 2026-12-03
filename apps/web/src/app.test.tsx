import { configureClient, createQueryClient, currentSession, signOut } from '@talktally/client';
import {
  appSyncError,
  createMockHandlers,
  mockClientConfig,
  mockTotpCode,
  mockUsers,
} from '@talktally/client/mocks';
import { createMemoryHistory } from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { graphql } from 'msw/graphql';
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './app';
import { createAppRouter } from './router';

const server = setupServer(...createMockHandlers());
const api = graphql.link(mockClientConfig.graphqlUrl);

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

function renderApp(path = '/') {
  const queryClient = createQueryClient();
  // The retry policy is tested in packages/client; here a failure shows at once.
  queryClient.setDefaultOptions({ queries: { retry: false } });
  const router = createAppRouter({
    queryClient,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<App queryClient={queryClient} router={router} />);
}

async function signInAs(email: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), 'any password');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  return user;
}

async function expectAccountOf(email: string) {
  expect(await screen.findByRole('heading', { name: 'Account' })).toBeDefined();
  expect(screen.getByTestId('account-email').textContent).toBe(email);
}

describe('sign-in', () => {
  it('sends a signed-out visitor to the sign-in page', async () => {
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
  });

  it('signs in and shows the settings from me', async () => {
    renderApp('/sign-in');
    await signInAs(mockUsers.signedIn);
    await expectAccountOf(mockUsers.signedIn);
    expect(await screen.findByText('Polish (Poland)')).toBeDefined();
    expect(screen.getByText('240 min, Sat 120 min')).toBeDefined();
    expect(screen.getByText('90% confidence')).toBeDefined();
  });

  it('says when the email or password is wrong', async () => {
    renderApp('/sign-in');
    await signInAs('nobody@example.com');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The email or password is incorrect.',
    );
  });

  it('lets an invited user choose a password of at least 15 characters', async () => {
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.invited);
    const password = await screen.findByLabelText('New password');
    await user.type(password, 'too short');
    await user.click(screen.getByRole('button', { name: 'Set password' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Use at least 15 characters.');
    await user.clear(password);
    await user.type(password, 'a long enough passphrase');
    await user.click(screen.getByRole('button', { name: 'Set password' }));
    await expectAccountOf(mockUsers.invited);
  });

  it('asks a user with an authenticator app for the code', async () => {
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.withTotp);
    const code = await screen.findByLabelText('Code');
    await user.type(code, '000000');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/code is incorrect/);
    await user.clear(code);
    await user.type(code, mockTotpCode);
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    await expectAccountOf(mockUsers.withTotp);
  });

  it('offers a retry when the session cannot be checked', async () => {
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.signedIn);
    await expectAccountOf(mockUsers.signedIn);
    cleanup();
    // Two hours later the tokens have expired, and the refresh cannot reach Cognito.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
    server.use(
      http.post(`https://cognito-idp.${mockClientConfig.region}.amazonaws.com/`, () =>
        HttpResponse.error(),
      ),
    );
    renderApp('/');
    expect((await screen.findByTestId('session-error')).textContent).toMatch(/could not check/);
    server.resetHandlers();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await expectAccountOf(mockUsers.signedIn);
  });

  it('sends a signed-in visitor from the sign-in page to the account', async () => {
    renderApp('/sign-in');
    await signInAs(mockUsers.signedIn);
    await expectAccountOf(mockUsers.signedIn);
    cleanup();
    renderApp('/sign-in');
    await expectAccountOf(mockUsers.signedIn);
  });
});

describe('account', () => {
  it('signs out', async () => {
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.signedIn);
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
    expect(await currentSession()).toBeNull();
  });

  it('offers a retry when the settings cannot be loaded', async () => {
    server.use(api.query('Me', () => appSyncError('InternalFailure', 'Internal failure')));
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.signedIn);
    expect((await screen.findByTestId('account-error')).textContent).toMatch(/could not be loaded/);
    server.resetHandlers();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Europe/Warsaw')).toBeDefined();
  });

  it('asks to sign in again when the API rejects the token', async () => {
    server.use(api.query('Me', () => appSyncError('UnauthorizedException', 'Unauthorized', 401)));
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.signedIn);
    expect((await screen.findByTestId('account-error')).textContent).toMatch(/session has ended/);
    await user.click(screen.getByRole('button', { name: 'Sign in again' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
  });
});
