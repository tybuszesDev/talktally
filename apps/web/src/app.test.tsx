import { currentSession, updateSettings } from '@talktally/client';
import {
  appSyncError,
  createMockHandlers,
  mockClientConfig,
  mockMe,
  mockTotpCode,
  mockUsers,
} from '@talktally/client/mocks';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api, renderApp, setUpMockApi, signInAs } from './mocks/testing';

const server = setUpMockApi();

/** Opens the account page from the navigation, as after a sign-in on the projects page. */
async function openAccount() {
  await userEvent.setup().click(await screen.findByRole('link', { name: 'Account' }));
}

async function selectValue(label: string): Promise<string> {
  const select = await screen.findByLabelText(label);
  if (!(select instanceof HTMLSelectElement)) throw new Error(`${label} is not a select`);
  return select.value;
}

/** The user is signed in: the projects page opens, and the account shows their email. */
async function expectAccountOf(email: string) {
  expect(await screen.findByRole('heading', { name: 'Projects' })).toBeDefined();
  await openAccount();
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
    expect(await selectValue('Time zone')).toBe('Europe/Warsaw');
    expect(await selectValue('Dictation language')).toBe('pl-PL');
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
  // ADR-0018: a save on another device sends a change signal over AppSync's WebSocket, and the
  // page refetches the settings. The mock sends the signal at once. The subscription starts once
  // `me` has loaded, so the save repeats until a signal shows the change.
  it('shows settings changed on another device without a reload', async () => {
    renderApp('/sign-in');
    await signInAs(mockUsers.signedIn);
    await openAccount();
    expect(await selectValue('Time zone')).toBe('Europe/Warsaw');

    try {
      await vi.waitFor(
        async () => {
          await updateSettings({ timeZone: 'America/New_York', dictationLanguage: 'en-US' });
          expect(await selectValue('Time zone')).toBe('America/New_York');
        },
        { timeout: 10_000, interval: 100 },
      );
      expect(await selectValue('Dictation language')).toBe('en-US');
    } finally {
      // The mock keeps saved settings for the other tests.
      await updateSettings({ timeZone: null, dictationLanguage: null });
    }
  });

  it('signs out', async () => {
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.signedIn);
    await openAccount();
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
    expect(await currentSession()).toBeNull();
  });

  it('offers a retry when the settings cannot be loaded', async () => {
    server.use(api.query('Me', () => appSyncError('InternalFailure', 'Internal failure')));
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.signedIn);
    await openAccount();
    expect((await screen.findByTestId('account-error')).textContent).toMatch(/could not be loaded/);
    server.resetHandlers();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await selectValue('Time zone')).toBe('Europe/Warsaw');
  });

  it('asks to sign in again when the API rejects the token', async () => {
    server.use(api.query('Me', () => appSyncError('UnauthorizedException', 'Unauthorized', 401)));
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.signedIn);
    await openAccount();
    expect((await screen.findByTestId('account-error')).textContent).toMatch(/session has ended/);
    await user.click(screen.getByRole('button', { name: 'Sign in again' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
  });
});

describe('dictation settings', () => {
  // Fresh handlers, so the settings saved here never reach other tests.
  beforeEach(() => {
    server.use(...createMockHandlers());
  });

  it('saves a new time zone and dictation language at once', async () => {
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.signedIn);
    await openAccount();

    await user.selectOptions(await screen.findByLabelText('Time zone'), 'America/New_York');
    expect(await screen.findByText('Saved')).toBeDefined();
    await user.selectOptions(
      screen.getByLabelText('Dictation language'),
      'English (United States)',
    );
    expect(await screen.findByText('Saved')).toBeDefined();

    cleanup();
    renderApp('/account');
    expect(await selectValue('Time zone')).toBe('America/New_York');
    expect(await selectValue('Dictation language')).toBe('en-US');
  });

  it('saves overlapping changes in the order they were made', async () => {
    // The first save answers late, after the second change was made.
    const saved = { ...mockMe('mock-owner').settings };
    const { promise: firstDone, resolve: firstAnswered } = Promise.withResolvers<undefined>();
    server.use(
      api.mutation('UpdateSettings', async ({ variables }) => {
        const { input } = variables as { input: Partial<typeof saved> };
        Object.assign(saved, input);
        const me = { ...mockMe('mock-owner'), settings: { ...saved } };
        if (input.timeZone !== undefined) {
          await delay(200);
          firstAnswered(undefined);
        }
        return HttpResponse.json({ data: { updateSettings: me } });
      }),
    );
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.signedIn);
    await openAccount();

    await user.selectOptions(await screen.findByLabelText('Time zone'), 'America/New_York');
    await user.selectOptions(screen.getByLabelText('Dictation language'), 'en-US');
    await firstDone;
    expect(await screen.findByText('Saved')).toBeDefined();
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(await selectValue('Time zone')).toBe('America/New_York');
    expect(await selectValue('Dictation language')).toBe('en-US');
  });

  it.each<[string, string, RegExp]>([
    ['InternalFailure', 'a failure', /could not be saved/],
    ['ValidationFailed', 'a rejected value', /cannot be saved/],
  ])(
    'says what happened after %s (%s) and shows the saved value',
    async (errorType, _case, message) => {
      server.use(api.mutation('UpdateSettings', () => appSyncError(errorType, 'Failed')));
      renderApp('/sign-in');
      const user = await signInAs(mockUsers.signedIn);
      await openAccount();

      await user.selectOptions(await screen.findByLabelText('Time zone'), 'Asia/Tokyo');

      expect((await screen.findByTestId('settings-error')).textContent).toMatch(message);
      expect(await selectValue('Time zone')).toBe('Europe/Warsaw');
    },
  );

  it('asks to sign in again when the session has ended', async () => {
    server.use(
      api.mutation('UpdateSettings', () =>
        appSyncError('UnauthorizedException', 'Unauthorized', 401),
      ),
    );
    renderApp('/sign-in');
    const user = await signInAs(mockUsers.signedIn);
    await openAccount();

    await user.selectOptions(await screen.findByLabelText('Dictation language'), 'en-US');

    expect((await screen.findByTestId('settings-error')).textContent).toMatch(/Sign in again/);
  });
});
