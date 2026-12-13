// MSW mocks of Cognito and AppSync for tests and for local development without AWS. They speak
// the wire protocols that Amplify uses, so the real client code runs against them. The mock does
// not check SRP proofs: the email decides what happens, and any password is accepted.
// Cognito JSON protocol: https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/Welcome.html
import { graphql } from 'msw/graphql';
import type { RequestHandler, WebSocketHandler } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { ws } from 'msw/ws';

import type { ChangeSignal } from '../changes';
import type { ClientConfig } from '../config';
import type { MeQuery, UpdateSettingsInput } from '../generated/graphql';
import { createProjectHandlers } from './projects';

/** Configuration that points the client at the mocks. */
export const mockClientConfig: ClientConfig = {
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_mock',
  userPoolClientId: 'mockclient',
  graphqlUrl: 'https://mock.appsync-api.eu-central-1.amazonaws.com/graphql',
};

/**
 * AppSync's real-time endpoint for the mock GraphQL URL. The URL is not on an AppSync host, so
 * Amplify treats it as a custom domain and connects to the path `/realtime`.
 */
function realtimeUrl(config: ClientConfig): string {
  return `${config.graphqlUrl.replace(/^https:/, 'wss:')}/realtime`;
}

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

/** Claims of an access token, or `null` without a token. */
function tokenClaims(token: string | null | undefined): { sub?: string } | null {
  const payload = token?.split('.')[1];
  if (!payload) return null;
  const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
  return JSON.parse(json) as { sub?: string };
}

/** Claims of the access token in an Authorization header, or `null` without a token. */
function accessTokenClaims(request: Request): { sub?: string } | null {
  return tokenClaims(request.headers.get('authorization'));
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

/** A message of AppSync's real-time protocol, as far as the mock reads it. */
interface RealtimeMessage {
  type: string;
  id?: string;
  payload?: { data?: string; extensions?: { authorization?: { Authorization?: string } } };
}

/** A client of the mock real-time endpoint and the ID of one of its subscriptions. */
interface Subscriber {
  client: { send(data: string): void };
  id: string;
}

/**
 * AppSync's real-time endpoint (ADR-0018), as Amplify speaks to it: a WebSocket with the
 * `connection_init` / `start` / `data` / `stop` messages of
 * https://docs.aws.amazon.com/appsync/latest/devguide/real-time-websocket-client.html. As in
 * AppSync, a user may subscribe only to their own signals.
 */
/**
 * Subscriptions by owner, shared by every set of handlers: Amplify keeps its WebSocket open after
 * the handlers are replaced (for example by fresh ones in a test), and a subscription started on
 * that connection must still get the signals that the current handlers send.
 */
const subscribers = new Map<string, Set<Subscriber>>();

function createRealtimeHandler(config: ClientConfig) {
  const handler = ws.link(realtimeUrl(config)).addEventListener('connection', ({ client }) => {
    const own = new Set<Subscriber>();
    const send = (message: unknown) => {
      client.send(JSON.stringify(message));
    };
    // Like AppSync, a keep-alive every minute: Amplify reports a missed one after 65 seconds and
    // closes the connection after the `connectionTimeoutMs` of the acknowledgement. Unreferenced,
    // so an open mock connection never keeps a test process alive.
    const keepAlive = setInterval(() => {
      send({ type: 'ka' });
    }, 60_000) as unknown as { unref?: () => void };
    keepAlive.unref?.();
    client.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;
      const message = JSON.parse(event.data) as RealtimeMessage;
      const id = message.id ?? '';
      if (message.type === 'connection_init') {
        send({ type: 'connection_ack', payload: { connectionTimeoutMs: 300_000 } });
      } else if (message.type === 'start') {
        const { variables } = JSON.parse(message.payload?.data ?? '{}') as {
          variables?: { ownerId?: string };
        };
        const sub = tokenClaims(message.payload?.extensions?.authorization?.Authorization)?.sub;
        if (!sub || variables?.ownerId !== sub) {
          send({
            type: 'error',
            id,
            payload: { errors: [{ errorType: 'Unauthorized', message: 'Not Authorized' }] },
          });
          return;
        }
        const subscriber = { client, id };
        own.add(subscriber);
        subscribers.set(sub, (subscribers.get(sub) ?? new Set()).add(subscriber));
        send({ type: 'start_ack', id });
      } else if (message.type === 'stop') {
        for (const subscriber of own) {
          if (subscriber.id !== id) continue;
          own.delete(subscriber);
          for (const set of subscribers.values()) set.delete(subscriber);
        }
        send({ type: 'complete', id });
      }
    });
    client.addEventListener('close', () => {
      clearInterval(keepAlive as unknown as number);
      for (const set of subscribers.values()) for (const subscriber of own) set.delete(subscriber);
    });
  });

  /** Sends the signal to the subscriptions of its owner, as publishChange does. */
  function publish(signal: ChangeSignal): void {
    for (const { client, id } of subscribers.get(signal.ownerId) ?? []) {
      client.send(JSON.stringify({ type: 'data', id, payload: { data: { onChange: signal } } }));
    }
  }

  return { handler, publish };
}

/** Request handlers for the Cognito user pool and the AppSync API of `config`. */
export function createMockHandlers(
  config: ClientConfig = mockClientConfig,
): (RequestHandler | WebSocketHandler)[] {
  const api = graphql.link(config.graphqlUrl);
  const realtime = createRealtimeHandler(config);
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
      // In AppSync the signal follows through the change stream; here it is sent at once.
      realtime.publish({
        ownerId: sub,
        projectId: null,
        entityType: 'SETTINGS',
        entityId: sub,
        changeKind: 'UPDATED',
      });
      return HttpResponse.json({ data: { updateSettings: meOf(sub) } });
    }),
    ...createProjectHandlers({
      graphqlUrl: config.graphqlUrl,
      subOf: (request) => accessTokenClaims(request)?.sub,
      rejectUnauthorized: () => appSyncError('UnauthorizedException', 'Unauthorized', 401),
      appSyncError,
      publish: realtime.publish,
    }),
    realtime.handler,
  ];
}
