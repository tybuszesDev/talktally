import {
  configureClient,
  createQueryClient,
  currentSession,
  signOut,
  updateSettings,
} from '@talktally/client';
import {
  appSyncError,
  createMockHandlers,
  mockClientConfig,
  mockMe,
  mockTotpCode,
  mockUsers,
} from '@talktally/client/mocks';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { graphql } from 'msw/graphql';
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { App } from './app';
import { appVersion } from './app-version';

const server = setupServer(...createMockHandlers());
const api = graphql.link(mockClientConfig.graphqlUrl);
const cognitoUrl = `https://cognito-idp.${mockClientConfig.region}.amazonaws.com/`;

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
  configureClient(mockClientConfig);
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

function renderApp() {
  const queryClient = createQueryClient();
  // The retry policy is tested in packages/client; here a failure shows at once.
  queryClient.setDefaultOptions({ queries: { retry: false } });
  render(<App queryClient={queryClient} />);
}

async function signInAs(email: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), 'any password');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  return user;
}

async function expectHomeOf(email: string) {
  expect((await screen.findByTestId('home-email')).textContent).toBe(email);
}

describe('sign-in', () => {
  it('shows the sign-in form to a signed-out visitor', async () => {
    renderApp();
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
  });

  it('signs in and shows who is signed in', async () => {
    renderApp();
    await signInAs(mockUsers.signedIn);
    await expectHomeOf(mockUsers.signedIn);
    expect(screen.getByTestId('home-note').textContent).toMatch(/Recording arrives/);
  });

  it('says when the email or password is wrong', async () => {
    renderApp();
    await signInAs('nobody@example.com');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The email or password is incorrect.',
    );
  });

  it('lets an invited user choose a password of at least 15 characters', async () => {
    renderApp();
    const user = await signInAs(mockUsers.invited);
    const password = await screen.findByLabelText('New password');
    await user.type(password, 'too short');
    await user.click(screen.getByRole('button', { name: 'Set password' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Use at least 15 characters.');
    await user.clear(password);
    await user.type(password, 'a long enough passphrase');
    await user.click(screen.getByRole('button', { name: 'Set password' }));
    await expectHomeOf(mockUsers.invited);
  });

  it('asks a user with an authenticator app for the code', async () => {
    renderApp();
    const user = await signInAs(mockUsers.withTotp);
    const code = await screen.findByLabelText('Code');
    await user.type(code, '000000');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/code is incorrect/);
    await user.clear(code);
    await user.type(code, mockTotpCode);
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    await expectHomeOf(mockUsers.withTotp);
  });

  it('keeps a signed-in user signed in after a reload', async () => {
    renderApp();
    await signInAs(mockUsers.signedIn);
    await expectHomeOf(mockUsers.signedIn);
    cleanup();
    renderApp();
    await expectHomeOf(mockUsers.signedIn);
  });

  it('offers a retry when the session cannot be checked', async () => {
    renderApp();
    const user = await signInAs(mockUsers.signedIn);
    await expectHomeOf(mockUsers.signedIn);
    cleanup();
    // Two hours later the tokens have expired, and the refresh cannot reach Cognito.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
    server.use(http.post(cognitoUrl, () => HttpResponse.error()));
    renderApp();
    expect((await screen.findByTestId('session-error')).textContent).toMatch(/could not check/);
    server.resetHandlers();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await expectHomeOf(mockUsers.signedIn);
  });
});

describe('signed in', () => {
  it('shows the time zone and dictation language of dictations', async () => {
    renderApp();
    await signInAs(mockUsers.signedIn);
    expect((await screen.findByTestId('home-time-zone')).textContent).toBe('Europe/Warsaw');
    expect(screen.getByTestId('home-dictation-language').textContent).toBe('Polish (Poland)');
  });

  // ADR-0018: a save on the web sends a change signal over AppSync's WebSocket, and the capture
  // app refetches its settings. The mock sends the signal at once. The subscription starts with
  // the home screen, so the save repeats until a signal shows the change.
  it('shows settings changed on another device without a reload', async () => {
    renderApp();
    await signInAs(mockUsers.signedIn);
    expect((await screen.findByTestId('home-time-zone')).textContent).toBe('Europe/Warsaw');

    try {
      await vi.waitFor(
        async () => {
          await updateSettings({ timeZone: 'America/New_York', dictationLanguage: 'en-US' });
          expect(screen.getByTestId('home-time-zone').textContent).toBe('America/New_York');
        },
        { timeout: 10_000, interval: 100 },
      );
      expect(screen.getByTestId('home-dictation-language').textContent).toBe(
        'English (United States)',
      );
    } finally {
      // The mock keeps saved settings for the other tests.
      await updateSettings({ timeZone: null, dictationLanguage: null });
    }
  });

  it('signs out and revokes the refresh token', async () => {
    const targets: string[] = [];
    server.events.on('request:start', ({ request }) => {
      const target = request.headers.get('x-amz-target');
      if (target) targets.push(target);
    });
    renderApp();
    const user = await signInAs(mockUsers.signedIn);
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
    expect(await currentSession()).toBeNull();
    expect(targets.some((target) => target.endsWith('.RevokeToken'))).toBe(true);
    server.events.removeAllListeners();
  });

  it('blocks an app older than the minimum client version', async () => {
    server.use(
      api.query('Me', () =>
        HttpResponse.json({
          data: { me: { ...mockMe('mock-owner'), minimumClientVersion: '999.0.0' } },
        }),
      ),
    );
    renderApp();
    await signInAs(mockUsers.signedIn);
    expect(await screen.findByRole('heading', { name: 'Update required' })).toBeDefined();
    expect(screen.getByTestId('update-required-message').textContent).toContain(appVersion);
    expect(screen.queryByTestId('home-email')).toBeNull();
  });

  it('offers a retry when the server cannot be reached', async () => {
    server.use(api.query('Me', () => appSyncError('InternalFailure', 'Internal failure')));
    renderApp();
    const user = await signInAs(mockUsers.signedIn);
    expect((await screen.findByTestId('me-error')).textContent).toMatch(/could not reach/);
    server.resetHandlers();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await expectHomeOf(mockUsers.signedIn);
  });

  it('asks to sign in again when the API rejects the token', async () => {
    server.use(api.query('Me', () => appSyncError('UnauthorizedException', 'Unauthorized', 401)));
    renderApp();
    const user = await signInAs(mockUsers.signedIn);
    expect((await screen.findByTestId('me-error')).textContent).toMatch(/session has ended/);
    await user.click(screen.getByRole('button', { name: 'Sign in again' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
  });
});
