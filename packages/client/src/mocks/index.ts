// MSW mocks of Cognito and AppSync for tests and for local development without AWS. They speak
// the wire protocols that Amplify uses, so the real client code runs against them. The mock does
// not check SRP proofs: the email decides what happens, and any password is accepted.
// Cognito JSON protocol: https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/Welcome.html
import { graphql } from 'msw/graphql';
import type { RequestHandler } from 'msw';
import { http, HttpResponse } from 'msw/http';

import type { ClientConfig } from '../config';
import type { MeQuery, UpdateSettingsInput } from '../generated/graphql';

/** Configuration that points the client at the mocks. */
export const mockClientConfig: ClientConfig = {
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_mock',
  userPoolClientId: 'mockclient',
  graphqlUrl: 'https://mock.appsync-api.eu-central-1.amazonaws.com/graphql',
};

/** Users of the mock pool, by email. Any other email gets "Incorrect username or password". */
export const mockUsers = {
  /** Signs in directly. */
  signedIn: 'owner@example.com',
  /** Invited: must set a password of at least 15 characters. */
  invited: 'invited@example.com',
  /** Has an authenticator app: must enter `mockTotpCode`. */
  withTotp: 'totp@example.com',
} as const;

export const mockTotpCode = '123456';

const minimumPasswordLength = 15;

function base64Url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** An unsigned JWT; Amplify reads the claims but does not verify the signature. */
function token(claims: Record<string, unknown>): string {
  return `${base64Url({ alg: 'none' })}.${base64Url(claims)}.mock`;
}

function userId(email: string): string {
  return `mock-${email.split('@')[0] ?? 'user'}`;
}

function authenticationResult(config: ClientConfig, email: string) {
  const iat = Math.floor(Date.now() / 1000);
  const common = { sub: userId(email), iat, exp: iat + 3600 };
  return {
    AuthenticationResult: {
      AccessToken: token({
        ...common,
        token_use: 'access',
        client_id: config.userPoolClientId,
        username: userId(email),
        // Amplify revokes the refresh token at sign-out only when this claim is present.
        origin_jti: 'mock',
      }),
      IdToken: token({
        ...common,
        token_use: 'id',
        aud: config.userPoolClientId,
        'cognito:username': userId(email),
        email,
      }),
      RefreshToken: `${refreshPrefix}${email}`,
      ExpiresIn: 3600,
      TokenType: 'Bearer',
    },
  };
}

function cognitoError(type: string, message: string) {
  return HttpResponse.json({ __type: type, message }, { status: 400 });
}

interface CognitoRequest {
  AuthParameters?: { USERNAME?: string };
  ChallengeName?: string;
  ChallengeResponses?: Record<string, string>;
  Session?: string;
}

// The session string carries the email from one challenge to the next, and the refresh token
// carries it to the next refresh.
const sessionPrefix = 'mock-session:';
const refreshPrefix = 'mock-refresh:';

function respondToChallenge(config: ClientConfig, body: CognitoRequest) {
  const email = body.Session?.startsWith(sessionPrefix)
    ? body.Session.slice(sessionPrefix.length)
    : '';
  const session = `${sessionPrefix}${email}`;
  switch (body.ChallengeName) {
    case 'PASSWORD_VERIFIER':
      if (email === mockUsers.invited) {
        return HttpResponse.json({
          ChallengeName: 'NEW_PASSWORD_REQUIRED',
          ChallengeParameters: {
            userAttributes: JSON.stringify({ email }),
            requiredAttributes: '[]',
          },
          Session: session,
        });
      }
      if (email === mockUsers.withTotp) {
        return HttpResponse.json({
          ChallengeName: 'SOFTWARE_TOKEN_MFA',
          ChallengeParameters: {},
          Session: session,
        });
      }
      if (email === mockUsers.signedIn)
        return HttpResponse.json(authenticationResult(config, email));
      return cognitoError('NotAuthorizedException', 'Incorrect username or password.');
    case 'NEW_PASSWORD_REQUIRED':
      if ((body.ChallengeResponses?.NEW_PASSWORD ?? '').length < minimumPasswordLength) {
        return cognitoError(
          'InvalidPasswordException',
          'Password did not conform with policy: Password not long enough',
        );
      }
      return HttpResponse.json(authenticationResult(config, email));
    case 'SOFTWARE_TOKEN_MFA':
      if (body.ChallengeResponses?.SOFTWARE_TOKEN_MFA_CODE !== mockTotpCode) {
        return cognitoError('CodeMismatchException', 'Invalid code received for user');
      }
      return HttpResponse.json(authenticationResult(config, email));
    default:
      return cognitoError('InvalidParameterException', 'Unknown challenge');
  }
}

/** Claims of the access token in an Authorization header, or `null` without a token. */
function accessTokenClaims(request: Request): { sub?: string } | null {
  const payload = request.headers.get('authorization')?.split('.')[1];
  if (!payload) return null;
  const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
  return JSON.parse(json) as { sub?: string };
}

/** What the mocked `me` query returns for the user `sub`. */
export function mockMe(sub: string): MeQuery['me'] {
  return {
    id: sub,
    minimumClientVersion: '0.0.0',
    settings: {
      timeZone: 'Europe/Warsaw',
      dictationLanguage: 'pl-PL',
      autoApplyThreshold: 0.9,
      dailyCapacity: { defaultMinutes: 240, weekdayOverrides: [{ weekday: 'SAT', minutes: 120 }] },
      activeProjectId: null,
    },
  };
}

/**
 * A GraphQL error response as AppSync sends it, with `errorType` (which MSW's GraphQL types do not
 * know). A rejected request (status 4xx) also names the type in a header, which Amplify reads.
 */
export function appSyncError(errorType: string, message: string, status = 200): Response {
  return new Response(JSON.stringify({ data: null, errors: [{ errorType, message }] }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...(status >= 400 ? { 'x-amzn-ErrorType': errorType } : {}),
    },
  });
}

type MockSettings = MeQuery['me']['settings'];

/** Settings after the changes of `updateSettings`: `null` returns a field to its default. */
function changedSettings(
  current: MockSettings,
  defaults: MockSettings,
  { timeZone, dictationLanguage }: UpdateSettingsInput,
): MockSettings {
  return {
    ...current,
    timeZone: timeZone === null ? defaults.timeZone : (timeZone ?? current.timeZone),
    dictationLanguage:
      dictationLanguage === null
        ? defaults.dictationLanguage
        : (dictationLanguage ?? current.dictationLanguage),
  };
}

/** Request handlers for the Cognito user pool and the AppSync API of `config`. */
export function createMockHandlers(config: ClientConfig = mockClientConfig): RequestHandler[] {
  const api = graphql.link(config.graphqlUrl);
  // Settings saved through the mock, by user; they last as long as these handlers.
  const savedSettings = new Map<string, MockSettings>();
  const meOf = (sub: string): MeQuery['me'] => {
    const me = mockMe(sub);
    return { ...me, settings: savedSettings.get(sub) ?? me.settings };
  };
  return [
    http.post(`https://cognito-idp.${config.region}.amazonaws.com/`, async ({ request }) => {
      const target = request.headers.get('x-amz-target')?.split('.')[1];
      const body = (await request.json()) as CognitoRequest;
      switch (target) {
        case 'InitiateAuth':
          // Like Cognito with PreventUserExistenceErrors, an unknown email fails only at the
          // password step.
          return HttpResponse.json({
            ChallengeName: 'PASSWORD_VERIFIER',
            ChallengeParameters: {
              SALT: 'abcdef0123456789',
              SECRET_BLOCK: 'bW9jaw==',
              SRP_B: 'f'.repeat(16) + '0123456789abcdef'.repeat(32),
              USERNAME: body.AuthParameters?.USERNAME ?? '',
              USER_ID_FOR_SRP: body.AuthParameters?.USERNAME ?? '',
            },
            Session: `${sessionPrefix}${body.AuthParameters?.USERNAME ?? ''}`,
          });
        case 'RespondToAuthChallenge':
          return respondToChallenge(config, body);
        case 'GetTokensFromRefreshToken': {
          const refreshToken = (body as { RefreshToken?: string }).RefreshToken ?? '';
          if (!refreshToken.startsWith(refreshPrefix)) {
            return cognitoError('NotAuthorizedException', 'Invalid Refresh Token');
          }
          return HttpResponse.json(
            authenticationResult(config, refreshToken.slice(refreshPrefix.length)),
          );
        }
        case 'RevokeToken':
          return HttpResponse.json({});
        default:
          return cognitoError('InvalidActionException', `Not mocked: ${target ?? 'no target'}`);
      }
    }),
    api.query('Me', ({ request }) => {
      const sub = accessTokenClaims(request)?.sub;
      if (!sub) return appSyncError('UnauthorizedException', 'Unauthorized', 401);
      return HttpResponse.json({ data: { me: meOf(sub) } });
    }),
    api.mutation('UpdateSettings', ({ request, variables }) => {
      const sub = accessTokenClaims(request)?.sub;
      if (!sub) return appSyncError('UnauthorizedException', 'Unauthorized', 401);
      const { input } = variables as { input: UpdateSettingsInput };
      savedSettings.set(sub, changedSettings(meOf(sub).settings, mockMe(sub).settings, input));
      return HttpResponse.json({ data: { updateSettings: meOf(sub) } });
    }),
  ];
}
