// GraphQL requests through Amplify's client, which signs them with the user's tokens (ADR-0005).
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { generateClient } from 'aws-amplify/api';
import type { DocumentNode } from 'graphql';

/**
 * Error types that mean "sign in again": AppSync rejected the token, there is none, or Cognito
 * rejected the refresh token for good. For the Cognito errors Amplify clears the tokens and passes
 * the error on (`isAuthenticationError` in its TokenOrchestrator).
 */
const unauthorizedTypes = new Set([
  'UnauthorizedException',
  'Unauthorized',
  'NoValidAuthTokens',
  'RefreshTokenReuseException',
  'TokenRevokedException',
  'UserNotFoundException',
  'PasswordResetRequiredException',
  'UserNotConfirmedException',
]);

/**
 * Error types that are part of normal use: no connection, input the API rejected, or data that
 * changed or was removed meanwhile, for example on another device.
 */
const expectedTypes = new Set(['NetworkError', 'ValidationFailed', 'NotFound', 'Conflict']);

/**
 * The header with the ID of a request (ADR-0015). The resolver Lambda adds it to every log line,
 * so a failure the app reports can be found in the logs.
 */
const correlationIdHeader = 'x-correlation-id';

/**
 * A failed request. `errorType` is the AppSync or domain error type (for example
 * `UnauthorizedException` or `NotFound`), `NetworkError` when the API was not reached, an
 * Amplify error name, or `Unknown`. `correlationId` is the ID the request was sent with.
 */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly correlationId: string | undefined;

  constructor(
    readonly errorType: string,
    options?: { cause?: unknown; correlationId?: string },
  ) {
    super(`GraphQL request failed: ${errorType}`, options);
    this.correlationId = options?.correlationId;
  }

  /** The caller is not signed in, or the token was rejected. */
  get isUnauthorized(): boolean {
    return unauthorizedTypes.has(this.errorType);
  }

  /**
   * A failure the owner should look into, such as an internal error of the API or a request the
   * API could not read. Not a sign-in problem, a lost connection or rejected input.
   */
  get isUnexpected(): boolean {
    return !this.isUnauthorized && !expectedTypes.has(this.errorType);
  }
}

interface ResultError {
  errorType?: unknown;
  originalError?: { name?: unknown };
}

/**
 * Amplify rejects with the GraphQL result (`{ data, errors }`): an AppSync error carries
 * `errorType`, and an HTTP or network failure is wrapped with the original error. Without tokens
 * it throws `NoValidAuthTokens` before sending the request. When refreshing expired tokens fails
 * for a passing reason (such as the network), it keeps the tokens and throws `NoSignedUser` with
 * that reason as `underlyingError`, which is what the caller should see.
 */
function toApiError(thrown: unknown, correlationId: string | undefined): ApiError {
  const errors: unknown = (thrown as { errors?: unknown } | null)?.errors;
  const first = (Array.isArray(errors) ? errors[0] : undefined) as ResultError | undefined;
  const outer = thrown as { name?: unknown; underlyingError?: { name?: unknown } } | null;
  const type =
    first?.errorType ??
    first?.originalError?.name ??
    (outer?.name === 'NoSignedUser' ? outer.underlyingError?.name : undefined) ??
    outer?.name;
  return new ApiError(typeof type === 'string' && type !== '' ? type : 'Unknown', {
    cause: thrown,
    ...(correlationId === undefined ? {} : { correlationId }),
  });
}

/**
 * The part of Amplify's client used here. Its own type also covers Amplify Gen 2 data models,
 * which TypeScript cannot compare within its depth limit. A query or mutation returns a promise,
 * a subscription a stream.
 */
interface GraphQLClient {
  graphql(
    options: { query: DocumentNode; variables?: Record<string, unknown> },
    additionalHeaders?: Record<string, string>,
  ): Promise<unknown> | ResultStream<unknown>;
}

/**
 * The results of a subscription, as Amplify's Observable delivers them: `{ data }` for each
 * message, and one error that ends the stream.
 */
export interface ResultStream<TResult> {
  subscribe(observer: {
    next: (result: { data: TResult }) => void;
    error: (error: unknown) => void;
  }): { unsubscribe(): void };
}

let client: GraphQLClient | undefined;

/**
 * `crypto.randomUUID` of the platform. Browsers and Node.js have it; React Native has it only
 * with a polyfill. It is not part of the ECMAScript library this package compiles against
 * (ADR-0010).
 */
const platform = globalThis as unknown as { crypto?: { randomUUID?: () => string } };

/**
 * A new correlation ID, or none where the platform cannot create one: the resolver Lambda then
 * uses AppSync's X-Ray trace ID.
 */
function newCorrelationId(): string | undefined {
  return platform.crypto?.randomUUID?.();
}

/**
 * Sends a query or mutation with a new correlation ID and returns its data, or rejects with an
 * `ApiError`.
 */
export async function request<TResult, TVariables extends Record<string, unknown>>(
  document: TypedDocumentNode<TResult, TVariables>,
  ...[variables]: TVariables extends Record<string, never> ? [] : [TVariables]
): Promise<TResult> {
  client ??= generateClient() as GraphQLClient;
  const correlationId = newCorrelationId();
  try {
    // https://docs.amplify.aws/react/build-a-backend/data/connect-to-API/#set-custom-request-headers
    const result = (await client.graphql(
      variables ? { query: document, variables } : { query: document },
      correlationId === undefined ? {} : { [correlationIdHeader]: correlationId },
    )) as { data: TResult };
    return result.data;
  } catch (error) {
    throw toApiError(error, correlationId);
  }
}

/**
 * Starts a subscription over AppSync's real-time WebSocket endpoint, which Amplify derives from
 * the GraphQL URL. Amplify reconnects an interrupted connection itself.
 */
export function subscribe<TResult, TVariables extends Record<string, unknown>>(
  document: TypedDocumentNode<TResult, TVariables>,
  variables: TVariables,
): ResultStream<TResult> {
  client ??= generateClient() as GraphQLClient;
  return client.graphql({ query: document, variables }) as ResultStream<TResult>;
}
