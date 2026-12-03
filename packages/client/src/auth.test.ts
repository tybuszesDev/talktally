import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import {
  AuthError,
  currentSession,
  signIn,
  signOut,
  submitNewPassword,
  submitTotpCode,
} from './auth';
import { configureClient } from './config';
import { createMockHandlers, mockClientConfig, mockTotpCode, mockUsers } from './mocks';

const cognitoUrl = `https://cognito-idp.${mockClientConfig.region}.amazonaws.com/`;
const server = setupServer(...createMockHandlers());
const cognitoTargets: string[] = [];

server.events.on('request:start', ({ request }) => {
  const target = request.headers.get('x-amz-target');
  if (target) cognitoTargets.push(target.split('.')[1] ?? target);
});

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
  configureClient(mockClientConfig);
});

afterEach(async () => {
  await signOut();
  server.resetHandlers();
  cognitoTargets.length = 0;
});

afterAll(() => {
  server.close();
});

async function failureOf(attempt: Promise<unknown>): Promise<string> {
  const error = await attempt.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(AuthError);
  return (error as AuthError).failure;
}

describe('signIn', () => {
  it('signs in with SRP and exposes the session', async () => {
    expect(await signIn(mockUsers.signedIn, 'any password')).toEqual({ step: 'done' });
    expect(cognitoTargets).toEqual(['InitiateAuth', 'RespondToAuthChallenge']);
    expect(await currentSession()).toEqual({ userId: 'mock-owner', email: mockUsers.signedIn });
  });

  it('rejects an unknown email or a wrong password', async () => {
    expect(await failureOf(signIn('nobody@example.com', 'wrong password'))).toBe(
      'wrongCredentials',
    );
    expect(await currentSession()).toBeNull();
  });

  it('asks an invited user for a new password of at least 15 characters', async () => {
    expect(await signIn(mockUsers.invited, 'temporary')).toEqual({ step: 'newPassword' });
    expect(await failureOf(submitNewPassword('too short'))).toBe('passwordRejected');
    expect(await submitNewPassword('a long enough passphrase')).toEqual({ step: 'done' });
    expect(await currentSession()).toMatchObject({ email: mockUsers.invited });
  });

  it('asks a user with an authenticator app for the code', async () => {
    expect(await signIn(mockUsers.withTotp, 'any password')).toEqual({ step: 'totpCode' });
    expect(await failureOf(submitTotpCode('000000'))).toBe('wrongCode');
    expect(await submitTotpCode(mockTotpCode)).toEqual({ step: 'done' });
  });

  it('reports an expired sign-in session', async () => {
    expect(await signIn(mockUsers.invited, 'temporary')).toEqual({ step: 'newPassword' });
    server.use(
      http.post(cognitoUrl, () =>
        HttpResponse.json(
          {
            __type: 'NotAuthorizedException',
            message: 'Invalid session for the user, session is expired.',
          },
          { status: 400 },
        ),
      ),
    );
    expect(await failureOf(submitNewPassword('a long enough passphrase'))).toBe('sessionExpired');
  });

  it('reports a step the screens do not offer', async () => {
    server.use(
      http.post(cognitoUrl, ({ request }) => {
        if (request.headers.get('x-amz-target')?.endsWith('.InitiateAuth')) {
          return HttpResponse.json({
            ChallengeName: 'SMS_MFA',
            ChallengeParameters: { CODE_DELIVERY_DESTINATION: '+48*******00' },
            Session: 'session',
          });
        }
        return HttpResponse.json({}, { status: 500 });
      }),
    );
    expect(await signIn(mockUsers.signedIn, 'any password')).toEqual({
      step: 'unsupported',
      name: 'CONFIRM_SIGN_IN_WITH_SMS_CODE',
    });
  });

  it('drops a stored session before a new sign-in', async () => {
    await signIn(mockUsers.signedIn, 'any password');
    expect(await failureOf(signIn('nobody@example.com', 'wrong password'))).toBe(
      'wrongCredentials',
    );
    expect(await currentSession()).toBeNull();
  });

  it('maps throttling to too many attempts', async () => {
    server.use(
      http.post(cognitoUrl, () =>
        HttpResponse.json(
          { __type: 'NotAuthorizedException', message: 'Password attempts exceeded' },
          { status: 400 },
        ),
      ),
    );
    expect(await failureOf(signIn(mockUsers.signedIn, 'any password'))).toBe('tooManyAttempts');
  });
});

describe('signOut', () => {
  it('revokes the refresh token and ends the session', async () => {
    await signIn(mockUsers.signedIn, 'any password');
    cognitoTargets.length = 0;
    await signOut();
    expect(cognitoTargets).toEqual(['RevokeToken']);
    expect(await currentSession()).toBeNull();
  });
});
