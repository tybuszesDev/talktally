// GraphQL requests through Amplify's client, which signs them with the user's tokens (ADR-0005).
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { generateClient } from 'aws-amplify/api';
import type { DocumentNode } from 'graphql';

/** Error types that mean "sign in again": AppSync rejected the token, or there is none. */
const unauthorizedTypes = new Set(['UnauthorizedException', 'Unauthorized', 'NoValidAuthTokens']);

/**
 * A failed request. `errorType` is the AppSync or domain error type (for example
 * `UnauthorizedException` or `NotFound`), `NetworkError` when the API was not reached, an
 * Amplify error name, or `Unknown`.
 */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly errorType: string,
    options?: { cause?: unknown },
  ) {
    super(`GraphQL request failed: ${errorType}`, options);
  }

  /** The caller is not signed in, or the token was rejected. */
  get isUnauthorized(): boolean {
    return unauthorizedTypes.has(this.errorType);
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
function toApiError(thrown: unknown): ApiError {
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
  });
}

/**
 * The part of Amplify's client used here. Its own type also covers Amplify Gen 2 data models,
 * which TypeScript cannot compare within its depth limit. A query or mutation returns a promise,
 * a subscription a stream.
 */
interface GraphQLClient {
  graphql(options: {
    query: DocumentNode;
    variables?: Record<string, unknown>;
  }): Promise<unknown> | ResultStream<unknown>;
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

/** Sends a query or mutation and returns its data, or rejects with an `ApiError`. */
export async function request<TResult, TVariables extends Record<string, unknown>>(
  document: TypedDocumentNode<TResult, TVariables>,
  ...[variables]: TVariables extends Record<string, never> ? [] : [TVariables]
): Promise<TResult> {
  client ??= generateClient() as GraphQLClient;
  try {
    const result = (await client.graphql(
      variables ? { query: document, variables } : { query: document },
    )) as { data: TResult };
    return result.data;
  } catch (error) {
    throw toApiError(error);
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
