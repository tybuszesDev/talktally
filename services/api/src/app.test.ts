import {
  defaultSettings,
  demoQuotas,
  settingsWithDefaults,
  type UserSettings,
} from '@talktally/domain';
import type { AppSyncIdentity } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';

import { createHandler } from './app';
import type { ClientVersionSource } from './client-version';
import type { SettingsRepository } from './settings/settings-repository';
import { memoryProjects } from './testing/memory-projects';
import {
  appSyncEvent,
  cognitoIdentity,
  lambdaContext,
  recordingLog,
  userId,
} from './testing/builders';

function settingsRepository(settings: UserSettings = defaultSettings) {
  return {
    get: vi.fn<SettingsRepository['get']>(() => Promise.resolve(settings)),
    update: vi.fn<SettingsRepository['update']>(() => Promise.resolve(settings)),
  };
}

const unused = () => {
  throw new Error('Not used by these fields');
};

function clientVersion(version = '1.2.0'): ClientVersionSource {
  return { minimumClientVersion: () => Promise.resolve(version) };
}

function setup({
  settings = settingsRepository(),
  version = clientVersion(),
}: { settings?: SettingsRepository; version?: ClientVersionSource } = {}) {
  const log = recordingLog();
  const handler = createHandler({
    log,
    settings,
    projects: memoryProjects(),
    entries: { createUpload: unused },
    uploadForms: unused,
    clientVersion: version,
    demoQuotas: { maxAudioSecondsPerEntry: 60, dictationSecondsPerDay: 180, aiCallsPerDay: 5 },
    now: () => '2026-12-13T09:30:00.000Z',
    newId: () => '01JF0000000000000000000000',
  });
  return { log, handler };
}

async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error('Expected the handler to throw an Error');
}

describe('Query.me', () => {
  it('returns the caller with the default settings and the minimum client version', async () => {
    const { handler } = setup();

    const me = await handler(appSyncEvent(), lambdaContext());

    expect(me).toEqual({
      id: userId,
      minimumClientVersion: '1.2.0',
      settings: {
        timeZone: 'Europe/Warsaw',
        dictationLanguage: 'pl-PL',
        autoApplyThreshold: 0.85,
        dailyCapacity: { defaultMinutes: 240, weekdayOverrides: [] },
        activeProjectId: null,
      },
      quotas: { maxAudioSecondsPerEntry: 600, dictationSecondsPerDay: 1800, aiCallsPerDay: 50 },
    });
  });

  it('returns the configured demo quotas to a member of the group demo (ADR-0039)', async () => {
    const { handler } = setup();
    const me = await handler(
      appSyncEvent({ identity: cognitoIdentity(userId, ['demo']) }),
      lambdaContext(),
    );

    expect(me).toMatchObject({
      quotas: { maxAudioSecondsPerEntry: 60, dictationSecondsPerDay: 180, aiCallsPerDay: 5 },
    });
  });

  it('returns the default quotas to members of other groups', async () => {
    const { handler } = setup();
    const me = await handler(
      appSyncEvent({ identity: cognitoIdentity(userId, ['admins']) }),
      lambdaContext(),
    );

    expect(me).toMatchObject({ quotas: { maxAudioSecondsPerEntry: 600 } });
    expect(me).not.toMatchObject({ quotas: demoQuotas });
  });

  it('returns the settings the user has set', async () => {
    const stored = settingsWithDefaults({
      timeZone: 'Europe/London',
      dailyCapacity: { weekdayOverrides: [{ weekday: 'SAT', minutes: 60 }] },
      activeProjectId: 'project-1',
    });
    const { handler } = setup({ settings: settingsRepository(stored) });

    const me = await handler(appSyncEvent(), lambdaContext());

    expect(me).toMatchObject({
      settings: {
        timeZone: 'Europe/London',
        dailyCapacity: { defaultMinutes: 240, weekdayOverrides: [{ weekday: 'SAT', minutes: 60 }] },
        activeProjectId: 'project-1',
      },
    });
  });

  it('reads the settings of the caller, identified by the Cognito sub', async () => {
    const settings = settingsRepository();
    const { handler } = setup({ settings });

    await handler(appSyncEvent({ identity: cognitoIdentity('other-user') }), lambdaContext());

    expect(settings.get).toHaveBeenCalledExactlyOnceWith('other-user');
  });

  it.each<[string, AppSyncIdentity]>([
    ['no identity', null],
    [
      'an IAM identity',
      {
        accountId: '123456789012',
        cognitoIdentityPoolId: '',
        cognitoIdentityId: '',
        sourceIp: [],
        username: 'service',
        userArn: 'arn:aws:iam::123456789012:role/service',
        cognitoIdentityAuthType: '',
        cognitoIdentityAuthProvider: '',
      },
    ],
  ])('rejects a caller with %s as Unauthorized', async (_case, identity) => {
    const settings = settingsRepository();
    const { handler, log } = setup({ settings });

    const error = await rejection(handler(appSyncEvent({ identity }), lambdaContext()));

    expect(error.name).toBe('Unauthorized');
    expect(settings.get).not.toHaveBeenCalled();
    expect(log.entries).toContainEqual({
      level: 'warn',
      content: ['Request rejected', { field: 'Query.me', errorType: 'Unauthorized' }],
    });
  });
});

describe('Mutation.updateSettings', () => {
  function updateEvent(input: Record<string, unknown>, identity = cognitoIdentity()) {
    return appSyncEvent({
      typeName: 'Mutation',
      fieldName: 'updateSettings',
      identity,
      args: { input },
    });
  }

  it('saves the changes of the caller and returns the caller with all settings', async () => {
    const updated = settingsWithDefaults({ timeZone: 'America/New_York' });
    const settings = settingsRepository(updated);
    const { handler } = setup({ settings });

    const me = await handler(
      updateEvent({ timeZone: 'America/New_York', dictationLanguage: 'en-US' }),
      lambdaContext(),
    );

    expect(settings.update).toHaveBeenCalledExactlyOnceWith(userId, {
      timeZone: 'America/New_York',
      dictationLanguage: 'en-US',
    });
    expect(me).toMatchObject({
      id: userId,
      minimumClientVersion: '1.2.0',
      settings: { timeZone: 'America/New_York', dictationLanguage: 'pl-PL' },
      quotas: { maxAudioSecondsPerEntry: 600, dictationSecondsPerDay: 1800, aiCallsPerDay: 50 },
    });
  });

  it('passes null on, which returns the field to its default, and leaves out omitted fields', async () => {
    const settings = settingsRepository();
    const { handler } = setup({ settings });

    await handler(updateEvent({ timeZone: null }), lambdaContext());

    expect(settings.update).toHaveBeenCalledExactlyOnceWith(userId, { timeZone: null });
  });

  it.each<[string, Record<string, unknown>, string]>([
    ['an unknown time zone', { timeZone: 'Europe/Atlantis' }, 'timeZone'],
    ['a time zone given as an offset', { timeZone: '+01:00' }, 'timeZone'],
    [
      'a language Transcribe is not set up for',
      { dictationLanguage: 'en-GB' },
      'dictationLanguage',
    ],
  ])('rejects %s as ValidationFailed without saving', async (_case, input, field) => {
    const settings = settingsRepository();
    const { handler, log } = setup({ settings });

    const error = await rejection(handler(updateEvent(input), lambdaContext()));

    expect(error.name).toBe('ValidationFailed');
    expect(error.message).toBe(`The value of ${field} is not valid.`);
    expect(settings.update).not.toHaveBeenCalled();
    expect(JSON.stringify(log.entries)).not.toContain(String(Object.values(input)[0]));
  });

  it('accepts every time zone the runtime offers to the clients', async () => {
    const settings = settingsRepository();
    const { handler } = setup({ settings });

    for (const timeZone of Intl.supportedValuesOf('timeZone')) {
      await handler(updateEvent({ timeZone }), lambdaContext());
    }

    expect(settings.update).toHaveBeenCalledTimes(Intl.supportedValuesOf('timeZone').length);
  });

  it('changes only the settings of the caller', async () => {
    const settings = settingsRepository();
    const { handler } = setup({ settings });

    await handler(
      updateEvent({ timeZone: 'Europe/London' }, cognitoIdentity('other-user')),
      lambdaContext(),
    );

    expect(settings.update).toHaveBeenCalledExactlyOnceWith('other-user', {
      timeZone: 'Europe/London',
    });
  });

  it('rejects a caller without a Cognito identity as Unauthorized', async () => {
    const settings = settingsRepository();
    const { handler } = setup({ settings });

    const error = await rejection(
      handler(updateEvent({ timeZone: 'Europe/London' }, null), lambdaContext()),
    );

    expect(error.name).toBe('Unauthorized');
    expect(settings.update).not.toHaveBeenCalled();
  });
});

describe('errors', () => {
  it('reach the client as InternalFailure without internal details', async () => {
    const failure = new Error('ResourceNotFoundException: table talktally-dev-main');
    const { handler } = setup({
      settings: { ...settingsRepository(), get: () => Promise.reject(failure) },
    });

    const error = await rejection(handler(appSyncEvent(), lambdaContext()));

    expect(error.name).toBe('InternalFailure');
    expect(error.message).toBe('The request failed. Try again later.');
  });

  it('are logged with the field and the original error', async () => {
    const failure = new Error('ResourceNotFoundException: table talktally-dev-main');
    const { handler, log } = setup({
      settings: { ...settingsRepository(), get: () => Promise.reject(failure) },
    });

    await rejection(handler(appSyncEvent(), lambdaContext()));

    expect(log.entries).toContainEqual({
      level: 'error',
      content: ['Resolver failed', { field: 'Query.me', error: failure }],
    });
  });

  it('of a failing parameter fail the whole request', async () => {
    const version = { minimumClientVersion: () => Promise.reject(new Error('throttled')) };
    const { handler } = setup({ version });

    const error = await rejection(handler(appSyncEvent(), lambdaContext()));

    expect(error.name).toBe('InternalFailure');
  });

  it('of a field without a resolver reach the client as InternalFailure', async () => {
    const { handler } = setup();

    const error = await rejection(
      handler(appSyncEvent({ fieldName: 'notImplemented' }), lambdaContext()),
    );

    expect(error.name).toBe('InternalFailure');
  });
});

describe('logs', () => {
  it('never contain the settings or the identity claims of the user (ADR-0015)', async () => {
    const stored = settingsWithDefaults({ timeZone: 'Pacific/Chatham', activeProjectId: 'p-42' });
    const { handler, log } = setup({ settings: settingsRepository(stored) });

    await handler(appSyncEvent(), lambdaContext());
    await rejection(handler(appSyncEvent({ identity: null }), lambdaContext()));

    const logged = JSON.stringify(log.entries);
    expect(logged).not.toMatch(/Pacific\/Chatham|p-42|user@example\.com/);
  });
});

describe('correlation IDs (ADR-0015)', () => {
  const clientId = '0b5e2c1a-7d4f-4e2b-9a8c-3f1d6e5b4a21';
  const trace = 'Root=1-6759f2a1-0123456789abcdef01234567;Parent=53995c3f42cd8ad8;Sampled=1';

  it("add the client's ID to every log line of the request", async () => {
    const { handler, log } = setup();

    await handler(appSyncEvent({ headers: { 'x-correlation-id': clientId } }), lambdaContext());

    expect(log.keys).toEqual({ correlation_id: clientId });
    expect(log.entries).toContainEqual({
      level: 'info',
      content: ['Request completed', { field: 'Query.me' }],
    });
  });

  it('are stored in lower case', async () => {
    const { handler, log } = setup();

    await handler(
      appSyncEvent({ headers: { 'x-correlation-id': clientId.toUpperCase() } }),
      lambdaContext(),
    );

    expect(log.keys).toEqual({ correlation_id: clientId });
  });

  it.each([
    ['text that is not a UUID', 'drop table; \n {"level":"ERROR"}'],
    ['a UUID with more text', `${clientId}x`],
  ])('fall back to the X-Ray trace header when the client sends %s', async (_case, value) => {
    const { handler, log } = setup();

    await handler(
      appSyncEvent({ headers: { 'x-correlation-id': value, 'x-amzn-trace-id': trace } }),
      lambdaContext(),
    );

    expect(log.keys).toEqual({ correlation_id: trace });
  });

  it('are left out when neither header is usable, without the keys of the previous request', async () => {
    const { handler, log } = setup();

    await handler(appSyncEvent({ headers: { 'x-correlation-id': clientId } }), lambdaContext());
    await handler(appSyncEvent({ headers: { 'x-amzn-trace-id': 'a b' } }), lambdaContext());

    expect(log.keys).toEqual({});
  });

  it('are kept for a rejected request, which logs no completion', async () => {
    const { handler, log } = setup();

    await rejection(
      handler(
        appSyncEvent({ identity: null, headers: { 'x-correlation-id': clientId } }),
        lambdaContext(),
      ),
    );

    expect(log.keys).toEqual({ correlation_id: clientId });
    const messages = log.entries
      .filter((entry) => entry.level !== 'debug')
      .map((entry) => entry.content[0]);
    expect(messages).toEqual(['Request rejected']);
  });
});
