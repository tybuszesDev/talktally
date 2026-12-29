// Test data builders (ADR-0011): tests describe only what differs from these defaults.
import type { Project, SettingsOverrides } from '@talktally/domain';
import type { AppSyncIdentity, AppSyncResolverEvent, Context } from 'aws-lambda';

import type { Log } from '../app';
import { settingsSortKey, userPartition } from '../keys';
import { settingsSchemaVersion } from '../settings/stored-settings';

export const userId = '7f3c9a52-1d0e-4b8a-9c41-2e5f6a7b8c90';

/** A second user, for the ownership tests. */
export const otherUserId = '2b8e4f10-6c3a-4d7e-9f21-0a1b2c3d4e5f';

/** A function that returns new ULIDs in order, like `ulid()` within one millisecond. */
export function ulidSequence(prefix = '01JF'): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `${prefix}${String(next).padStart(22, '0')}`;
  };
}

/** A project of the test user, created from the Blank template. */
export function project(overrides: Partial<Project> = {}): Project {
  return {
    id: '01JF0000000000000000000P01',
    ownerId: userId,
    name: 'Renovation',
    status: 'ACTIVE',
    engagementPercent: 100,
    templateId: 'blank',
    templateVersion: 1,
    modules: ['workItems', 'resources', 'metrics', 'routines'],
    attributeDefinitions: [],
    vocabulary: [],
    createdAt: '2026-12-01T08:00:00Z',
    updatedAt: '2026-12-01T08:00:00Z',
    version: 1,
    ...overrides,
  };
}

/**
 * Identity of a Cognito user pools caller, shaped as AppSync sends it, with the groups of the
 * `cognito:groups` claim (`null` for a user in no group).
 */
export function cognitoIdentity(
  sub: string = userId,
  groups: string[] | null = null,
): AppSyncIdentity {
  return {
    sub,
    issuer: 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_example',
    username: sub,
    claims: { sub, email: 'user@example.com' },
    sourceIp: ['192.0.2.1'],
    defaultAuthStrategy: 'ALLOW',
    groups,
  };
}

/** The event a direct Lambda resolver receives: the whole AppSync context. */
export function appSyncEvent({
  typeName = 'Query',
  fieldName = 'me',
  identity = cognitoIdentity(),
  args = {},
  headers = {},
}: {
  typeName?: string;
  fieldName?: string;
  identity?: AppSyncIdentity;
  args?: Record<string, unknown>;
  headers?: Record<string, string>;
} = {}): AppSyncResolverEvent<Record<string, unknown>> {
  return {
    arguments: args,
    identity,
    source: null,
    request: { headers, domainName: null },
    info: {
      parentTypeName: typeName,
      fieldName,
      variables: {},
      selectionSetList: ['id'],
      selectionSetGraphQL: '{ id }',
    },
    prev: null,
    stash: {},
  };
}

export function lambdaContext(): Context {
  // The deprecated callback methods (done, fail, succeed) are left out: no handler calls them.
  return {
    callbackWaitsForEmptyEventLoop: true,
    functionName: 'talktally-test-api',
    functionVersion: '$LATEST',
    invokedFunctionArn: 'arn:aws:lambda:eu-central-1:123456789012:function:talktally-test-api',
    memoryLimitInMB: '512',
    awsRequestId: 'request-1',
    logGroupName: '/aws/lambda/talktally-test-api',
    logStreamName: 'stream-1',
    getRemainingTimeInMillis: () => 10_000,
  } as Context;
}

/** A settings item as writers store it, with only the fields the user has set. */
export function storedSettingsItem(
  owner: string = userId,
  settings: SettingsOverrides = {},
): Record<string, unknown> {
  return {
    PK: userPartition(owner),
    SK: settingsSortKey,
    schemaVersion: settingsSchemaVersion,
    ownerId: owner,
    ...settings,
  };
}

export interface RecordingLog extends Log {
  /** Every line, without the keys. */
  entries: { level: string; content: unknown[] }[];
  /** The keys added to every line, as the Powertools Logger keeps them. */
  keys: Record<string, unknown>;
}

/** A log that keeps every call, so tests can check what was logged. */
export function recordingLog(): RecordingLog {
  const entries: { level: string; content: unknown[] }[] = [];
  const record =
    (level: string) =>
    (...content: unknown[]) => {
      entries.push({ level, content });
    };
  const log: RecordingLog = {
    entries,
    keys: {},
    debug: record('debug'),
    info: record('info'),
    warn: record('warn'),
    error: record('error'),
    setCorrelationId: (value) => {
      log.keys = { ...log.keys, correlation_id: value };
    },
    resetKeys: () => {
      log.keys = {};
    },
  };
  return log;
}
