// Test data builders (ADR-0011): tests describe only what differs from these defaults.
import type { SettingsOverrides } from '@talktally/domain';
import type { AppSyncIdentity, AppSyncResolverEvent, Context } from 'aws-lambda';

import type { Log } from '../app';
import { settingsSortKey, userPartition } from '../keys';
import { settingsSchemaVersion } from '../settings/stored-settings';

export const userId = '7f3c9a52-1d0e-4b8a-9c41-2e5f6a7b8c90';

/** Identity of a Cognito user pools caller, shaped as AppSync sends it. */
export function cognitoIdentity(sub: string = userId): AppSyncIdentity {
  return {
    sub,
    issuer: 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_example',
    username: sub,
    claims: { sub, email: 'user@example.com' },
    sourceIp: ['192.0.2.1'],
    defaultAuthStrategy: 'ALLOW',
    groups: null,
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
