import { graphql } from 'msw/graphql';
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from './api';
import { signIn, signOut } from './auth';
import { configureClient } from './config';
import { fetchMe, updateSettings } from './me';
import { appSyncError, createMockHandlers, mockClientConfig, mockUsers } from './mocks';

const server = setupServer(...createMockHandlers());
const api = graphql.link(mockClientConfig.graphqlUrl);

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
  configureClient(mockClientConfig);
});

afterEach(async () => {
  vi.useRealTimers();
  await signOut();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

async function apiErrorOf(attempt: Promise<unknown>): Promise<ApiError> {
  const error = await attempt.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe('fetchMe', () => {
  it('returns the signed-in user, requested with their access token', async () => {
    await signIn(mockUsers.signedIn, 'any password');
    const me = await fetchMe();
    expect(me.id).toBe('mock-owner');
    expect(me.settings.dictationLanguage).toBe('pl-PL');
  });

  it('is unauthorized without a session', async () => {
    const error = await apiErrorOf(fetchMe());
    expect(error.isUnauthorized).toBe(true);
  });

  it('is unauthorized when AppSync rejects the token', async () => {
    await signIn(mockUsers.signedIn, 'any password');
    server.use(api.query('Me', () => appSyncError('UnauthorizedException', 'Unauthorized', 401)));
    expect((await apiErrorOf(fetchMe())).isUnauthorized).toBe(true);
  });

  it('passes the error type of a failed field to the caller', async () => {
    await signIn(mockUsers.signedIn, 'any password');
    server.use(api.query('Me', () => appSyncError('InternalFailure', 'Internal failure')));
    const error = await apiErrorOf(fetchMe());
    expect(error.errorType).toBe('InternalFailure');
    expect(error.isUnauthorized).toBe(false);
  });

  it('keeps a failed token refresh retryable instead of signing out', async () => {
    await signIn(mockUsers.signedIn, 'any password');
    // Two hours later the tokens have expired, and the refresh cannot reach Cognito.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
    server.use(
      http.post(`https://cognito-idp.${mockClientConfig.region}.amazonaws.com/`, () =>
        HttpResponse.error(),
      ),
    );
    const error = await apiErrorOf(fetchMe());
    expect(error.errorType).toBe('NetworkError');
    expect(error.isUnauthorized).toBe(false);
    server.resetHandlers();
    expect((await fetchMe()).id).toBe('mock-owner');
  });

  it.each([
    'RefreshTokenReuseException',
    'TokenRevokedException',
    'UserNotFoundException',
    'PasswordResetRequiredException',
    'UserNotConfirmedException',
  ])('is unauthorized when the token refresh fails with %s', async (errorType) => {
    await signIn(mockUsers.signedIn, 'any password');
    // Two hours later the tokens have expired, and Cognito rejects the refresh token. Amplify
    // then clears the tokens: the user has to sign in again.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
    server.use(
      http.post(`https://cognito-idp.${mockClientConfig.region}.amazonaws.com/`, () =>
        HttpResponse.json({ __type: errorType, message: 'Rejected' }, { status: 400 }),
      ),
    );
    const error = await apiErrorOf(fetchMe());
    expect(error.errorType).toBe(errorType);
    expect(error.isUnauthorized).toBe(true);
    expect(error.isUnexpected).toBe(false);
  });

  it('reports a request that does not reach the API', async () => {
    await signIn(mockUsers.signedIn, 'any password');
    server.use(http.post(mockClientConfig.graphqlUrl, () => HttpResponse.error()));
    expect((await apiErrorOf(fetchMe())).errorType).toBe('NetworkError');
  });

  it('sends a new correlation ID with every request (ADR-0015)', async () => {
    await signIn(mockUsers.signedIn, 'any password');
    const sent: (string | null)[] = [];
    server.use(
      // Records the header and falls through to the mock handler.
      api.query('Me', ({ request }) => {
        sent.push(request.headers.get('x-correlation-id'));
      }),
    );

    await fetchMe();
    await fetchMe();

    expect(sent).toHaveLength(2);
    for (const id of sent) expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent[0]).not.toBe(sent[1]);
  });

  it('passes the correlation ID of a failed request to the caller', async () => {
    await signIn(mockUsers.signedIn, 'any password');
    let sent: string | null = null;
    server.use(
      api.query('Me', ({ request }) => {
        sent = request.headers.get('x-correlation-id');
        return appSyncError('InternalFailure', 'Internal failure');
      }),
    );

    const error = await apiErrorOf(fetchMe());

    expect(sent).not.toBeNull();
    expect(error.correlationId).toBe(sent);
    expect(error.isUnexpected).toBe(true);
  });
});

describe('updateSettings', () => {
  // Fresh handlers, so the settings saved here never reach other tests.
  beforeEach(() => {
    server.use(...createMockHandlers());
  });

  it('saves the changes and returns the user with all settings', async () => {
    await signIn(mockUsers.signedIn, 'any password');

    const me = await updateSettings({ timeZone: 'America/New_York', dictationLanguage: 'en-US' });

    expect(me.id).toBe('mock-owner');
    expect(me.settings).toMatchObject({ timeZone: 'America/New_York', dictationLanguage: 'en-US' });
    expect((await fetchMe()).settings.timeZone).toBe('America/New_York');
  });

  it('returns a field set to null to its default and keeps the omitted ones', async () => {
    await signIn(mockUsers.signedIn, 'any password');
    await updateSettings({ timeZone: 'Asia/Tokyo', dictationLanguage: 'en-US' });

    const me = await updateSettings({ timeZone: null });

    expect(me.settings).toMatchObject({ timeZone: 'Europe/Warsaw', dictationLanguage: 'en-US' });
  });

  it('passes a rejected value on as ValidationFailed', async () => {
    await signIn(mockUsers.signedIn, 'any password');
    server.use(
      api.mutation('UpdateSettings', () =>
        appSyncError('ValidationFailed', 'The value of timeZone is not valid.'),
      ),
    );

    const error = await apiErrorOf(updateSettings({ timeZone: 'Europe/Atlantis' }));

    expect(error.errorType).toBe('ValidationFailed');
  });

  it('is unauthorized without a session', async () => {
    const error = await apiErrorOf(updateSettings({ timeZone: 'Asia/Tokyo' }));
    expect(error.isUnauthorized).toBe(true);
  });
});
