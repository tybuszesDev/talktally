// The resolver Lambda: one function routes every field by type and field name (ADR-0005).
//
// Errors must be thrown out of the handler. AppSync's direct Lambda resolvers turn a thrown
// error into a GraphQL error with `errorType` = the error's name; a returned value is always
// data. The Powertools router catches errors and returns them as `{ error }`, which AppSync
// would treat as data, so every resolver here is wrapped: a failure is passed through the router
// as a `ResolverFailure` value and thrown by the handler.
import { AppSyncGraphQLResolver } from '@aws-lambda-powertools/event-handler/appsync-graphql';
import type { AppSyncResolverEvent, Context } from 'aws-lambda';

import type { ClientVersionSource } from './client-version';
import { ClientError, InternalFailure } from './errors';
import { createMeResolver } from './me';
import { createUpdateSettingsResolver } from './update-settings';
import type { SettingsRepository } from './settings/settings-repository';

/** Structured logger; the Powertools Logger in Lambda. Arguments never hold user content. */
export interface Log {
  debug(...content: unknown[]): void;
  info(...content: unknown[]): void;
  warn(...content: unknown[]): void;
  error(...content: unknown[]): void;
}

export interface Dependencies {
  log: Log;
  settings: SettingsRepository;
  clientVersion: ClientVersionSource;
}

export type Handler = (event: unknown, context: Context) => Promise<unknown>;

class ResolverFailure {
  constructor(
    readonly field: string,
    readonly error: unknown,
  ) {}
}

type Resolve = (event: AppSyncResolverEvent<Record<string, unknown>>) => Promise<unknown>;

/**
 * Logs a failure and returns the error the client sees: a `ClientError` as it is, anything else
 * as `InternalFailure`, so internal messages never reach the client.
 */
function toClientError(log: Log, field: string, error: unknown): Error {
  if (error instanceof ClientError) {
    log.warn('Request rejected', { field, errorType: error.name });
    return error;
  }
  log.error('Resolver failed', { field, error });
  return new InternalFailure();
}

export function createHandler({ log, settings, clientVersion }: Dependencies): Handler {
  const app = new AppSyncGraphQLResolver({ logger: log });

  /** Registers a field whose errors leave the router as values. */
  function on(typeName: 'Query' | 'Mutation', fieldName: string, resolve: Resolve): void {
    app.resolver(
      async (_args, { event }) => {
        try {
          return await resolve(event);
        } catch (error) {
          return new ResolverFailure(`${event.info.parentTypeName}.${event.info.fieldName}`, error);
        }
      },
      { typeName, fieldName },
    );
  }

  const me = createMeResolver({ settings, clientVersion });
  on('Query', 'me', (event) => me(event.identity));

  const updateSettings = createUpdateSettingsResolver({ settings, clientVersion });
  on('Mutation', 'updateSettings', (event) => updateSettings(event.identity, event.arguments));

  return async (event, context) => {
    let result: unknown;
    try {
      result = await app.resolve(event, context);
    } catch {
      // The router throws only for a field without a resolver, and logs that error itself.
      throw new InternalFailure();
    }
    if (result instanceof ResolverFailure) {
      throw toClientError(log, result.field, result.error);
    }
    return result;
  };
}
