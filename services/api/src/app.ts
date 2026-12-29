// The resolver Lambda: one function routes every field by type and field name (ADR-0005).
//
// Errors must be thrown out of the handler. AppSync's direct Lambda resolvers turn a thrown
// error into a GraphQL error with `errorType` = the error's name; a returned value is always
// data. The Powertools router catches errors and returns them as `{ error }`, which AppSync
// would treat as data, so every resolver here is wrapped: a failure is passed through the router
// as a `ResolverFailure` value and thrown by the handler.
import { AppSyncGraphQLResolver } from '@aws-lambda-powertools/event-handler/appsync-graphql';
import type { Quotas } from '@talktally/domain';
import type { AppSyncResolverEvent, Context } from 'aws-lambda';

import type { ClientVersionSource } from './client-version';
import { createEntryResolvers } from './entries/entries';
import type { EntryRepository } from './entries/entry-repository';
import type { UploadForms } from './entries/upload-forms';
import { ClientError, InternalFailure } from './errors';
import { createMeResolver } from './me';
import type { ProjectRepository } from './projects/project-repository';
import { createProjectResolvers } from './projects/projects';
import { createUpdateSettingsResolver } from './update-settings';
import type { SettingsRepository } from './settings/settings-repository';

/** Structured logger; the Powertools Logger in Lambda. Arguments never hold user content. */
export interface Log {
  debug(...content: unknown[]): void;
  info(...content: unknown[]): void;
  warn(...content: unknown[]): void;
  error(...content: unknown[]): void;
  /** Adds `correlation_id` to every following line, until `resetKeys`. */
  setCorrelationId(value: unknown): void;
  /** Removes the keys of the previous request, such as `correlation_id`. */
  resetKeys(): void;
}

export interface Dependencies {
  log: Log;
  settings: SettingsRepository;
  projects: ProjectRepository;
  entries: EntryRepository;
  /** Presigned POST forms for recordings in the audio bucket. */
  uploadForms: UploadForms;
  clientVersion: ClientVersionSource;
  /** Quotas of the members of the Cognito group `demo` (ADR-0039). */
  demoQuotas: Quotas;
  /** The current time as a UTC ISO 8601 timestamp. */
  now: () => string;
  /** A new ULID. */
  newId: () => string;
}

export type Handler = (event: unknown, context: Context) => Promise<unknown>;

class ResolverFailure {
  constructor(
    readonly field: string,
    readonly error: unknown,
  ) {}
}

type Resolve = (event: AppSyncResolverEvent<Record<string, unknown>>) => Promise<unknown>;

/** The header in which the clients send a new ID with every request (ADR-0015). */
const correlationIdHeader = 'x-correlation-id';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// AppSync's X-Ray trace header, for example `Root=1-6759…;Parent=…;Sampled=1`.
const traceHeader = /^[\w=;.-]{1,256}$/;

function header(event: unknown, name: string): unknown {
  const request = (event as { request?: { headers?: Record<string, unknown> } } | null)?.request;
  return request?.headers?.[name];
}

/**
 * The correlation ID of a request: the client's ID when it is a UUID, otherwise the X-Ray trace
 * header that AppSync adds. Anything else in the headers is ignored, so a caller cannot write
 * arbitrary text into the logs.
 */
function correlationIdOf(event: unknown): string | undefined {
  const fromClient = header(event, correlationIdHeader);
  if (typeof fromClient === 'string' && uuid.test(fromClient)) return fromClient.toLowerCase();
  const trace = header(event, 'x-amzn-trace-id');
  return typeof trace === 'string' && traceHeader.test(trace) ? trace : undefined;
}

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

export function createHandler({
  log,
  settings,
  projects,
  entries,
  uploadForms,
  clientVersion,
  demoQuotas,
  now,
  newId,
}: Dependencies): Handler {
  const app = new AppSyncGraphQLResolver({ logger: log });

  /** Registers a field whose errors leave the router as values. */
  function on(typeName: 'Query' | 'Mutation', fieldName: string, resolve: Resolve): void {
    app.resolver(
      async (_args, { event }) => {
        const field = `${event.info.parentTypeName}.${event.info.fieldName}`;
        try {
          const result = await resolve(event);
          log.info('Request completed', { field });
          return result;
        } catch (error) {
          return new ResolverFailure(field, error);
        }
      },
      { typeName, fieldName },
    );
  }

  const me = createMeResolver({ settings, clientVersion, demoQuotas });
  on('Query', 'me', (event) => me(event.identity));

  const updateSettings = createUpdateSettingsResolver({ settings, clientVersion, demoQuotas });
  on('Mutation', 'updateSettings', (event) => updateSettings(event.identity, event.arguments));

  const project = createProjectResolvers({ projects, now, newId });
  on('Query', 'templates', () => Promise.resolve(project.templates()));
  on('Query', 'projects', (event) => project.list(event.identity, event.arguments));
  on('Query', 'project', (event) => project.get(event.identity, event.arguments));
  on('Mutation', 'createProject', (event) => project.create(event.identity, event.arguments));
  on('Mutation', 'updateProject', (event) => project.update(event.identity, event.arguments));
  on('Mutation', 'archiveProject', (event) => project.archive(event.identity, event.arguments));
  on('Mutation', 'setEngagement', (event) =>
    project.setEngagement(event.identity, event.arguments),
  );

  const entry = createEntryResolvers({
    entries,
    projects,
    settings,
    uploadForms,
    demoQuotas,
    now,
    newId,
  });
  on('Mutation', 'createEntryUpload', (event) =>
    entry.createUpload(event.identity, event.arguments),
  );

  return async (event, context) => {
    // A warm Lambda instance keeps the keys of the previous request.
    log.resetKeys();
    const correlationId = correlationIdOf(event);
    if (correlationId !== undefined) log.setCorrelationId(correlationId);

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
