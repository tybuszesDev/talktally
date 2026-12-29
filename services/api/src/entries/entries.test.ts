// Mutation.createEntryUpload through the whole handler, with in-memory repositories that keep the
// ownership, status and quota rules of the DynamoDB ones and a fake form signer.
import {
  defaultSettings,
  settingsWithDefaults,
  type Project,
  type UserSettings,
} from '@talktally/domain';
import type { AppSyncIdentity } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';

import { createHandler } from '../app';
import type { ClientVersionSource } from '../client-version';
import type { SettingsRepository } from '../settings/settings-repository';
import {
  appSyncEvent,
  cognitoIdentity,
  lambdaContext,
  otherUserId,
  project,
  recordingLog,
  ulidSequence,
  userId,
} from '../testing/builders';
import { memoryEntries, usageId } from '../testing/memory-entries';
import { memoryProjects } from '../testing/memory-projects';
import type { UploadForm, UploadForms } from './upload-forms';

const now = '2026-12-29T18:00:00.000Z';

const demoQuotas = { maxAudioSecondsPerEntry: 120, dictationSecondsPerDay: 300, aiCallsPerDay: 10 };

const signedForm: UploadForm = {
  url: 'https://talktally-test-audio.s3.eu-central-1.amazonaws.com/',
  fields: {
    'Content-Type': 'audio/webm',
    'x-amz-meta-project-id': '01JF0000000000000000000P01',
    key: 'uploads/key',
    Policy: 'cG9saWN5',
    'X-Amz-Signature': 'signature',
    'X-Amz-Security-Token': 'session-token',
  },
};

const unused = () => {
  throw new Error('Not used by the entry fields');
};

function setup({
  projects = [project()],
  settings = defaultSettings,
  at = now,
}: { projects?: Project[]; settings?: UserSettings; at?: string } = {}) {
  const log = recordingLog();
  const projectStore = memoryProjects(projects);
  const entries = memoryEntries(projectStore);
  const uploadForms = vi.fn<UploadForms>(() => Promise.resolve(signedForm));
  const handler = createHandler({
    log,
    settings: {
      get: () => Promise.resolve(settings),
      update: unused,
    } satisfies SettingsRepository,
    projects: projectStore,
    entries,
    uploadForms,
    clientVersion: { minimumClientVersion: unused } satisfies ClientVersionSource,
    demoQuotas,
    now: () => at,
    newId: ulidSequence('01JG'),
  });
  const createUpload = (
    input: Record<string, unknown> = {},
    identity: AppSyncIdentity = cognitoIdentity(),
  ) =>
    handler(
      appSyncEvent({
        typeName: 'Mutation',
        fieldName: 'createEntryUpload',
        args: {
          input: { projectId: '01JF0000000000000000000P01', contentType: 'audio/webm', ...input },
        },
        identity,
      }),
      lambdaContext(),
    );
  return { createUpload, entries, uploadForms, log };
}

async function errorType(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error) return error.name;
  }
  throw new Error('Expected the handler to throw an Error');
}

const entryId = '01JG0000000000000000000001';

describe('Mutation.createEntryUpload', () => {
  it('creates a voice entry in UPLOADING and returns it with the upload form', async () => {
    const { createUpload, entries } = setup();

    const result = await createUpload({ contentType: 'audio/webm;codecs=opus' });

    expect(result).toEqual({
      entry: {
        id: entryId,
        projectId: '01JF0000000000000000000P01',
        source: 'VOICE',
        status: 'UPLOADING',
        occurredOn: '2026-12-29',
        createdAt: now,
        updatedAt: now,
        version: 1,
      },
      upload: {
        url: signedForm.url,
        fields: Object.entries(signedForm.fields).map(([name, value]) => ({ name, value })),
        maxBytes: 600 * 192_000 + 1_048_576,
        expiresAt: '2026-12-29T18:15:00.000Z',
      },
    });
    expect(entries.stored).toEqual([
      expect.objectContaining({
        id: entryId,
        ownerId: userId,
        audio: { key: `users/${userId}/entries/${entryId}.webm`, state: 'AVAILABLE' },
      }),
    ]);
  });

  it('asks for a form for the upload key, the content type without parameters and the project', async () => {
    const { createUpload, uploadForms } = setup();

    await createUpload({ contentType: 'Audio/MP4' });

    expect(uploadForms).toHaveBeenCalledExactlyOnceWith({
      key: `uploads/${userId}/${entryId}.mp4`,
      contentType: 'audio/mp4',
      projectId: '01JF0000000000000000000P01',
      maxBytes: 600 * 192_000 + 1_048_576,
      expiresInSeconds: 900,
    });
  });

  it('gives the expiry in whole seconds, never after the policy’s expiration', async () => {
    const { createUpload } = setup({ at: '2026-12-29T18:00:00.999Z' });

    const result = await createUpload();

    expect(result).toMatchObject({ upload: { expiresAt: '2026-12-29T18:15:00.000Z' } });
  });

  it('dates the entry and counts it on the day of the user’s time zone', async () => {
    const { createUpload, entries } = setup({
      at: '2026-12-29T23:30:00.000Z',
      settings: settingsWithDefaults({ timeZone: 'Europe/Warsaw' }),
    });

    await createUpload();

    expect(entries.stored[0]?.occurredOn).toBe('2026-12-30');
    expect(entries.usage.get(usageId(userId, '2026-12-30'))).toMatchObject({ entries: 1 });
  });

  it('counts every entry of the day', async () => {
    const { createUpload, entries } = setup();

    await createUpload();
    await createUpload();

    expect(entries.usage.get(usageId(userId, '2026-12-29'))).toMatchObject({ entries: 2 });
  });

  it('fails with QuotaExceeded once the dictation time of the day is used up', async () => {
    const { createUpload, entries } = setup();
    entries.usage.set(usageId(userId, '2026-12-29'), {
      date: '2026-12-29',
      dictationSeconds: 1800,
      entries: 3,
      aiCalls: 0,
    });

    expect(await errorType(createUpload())).toBe('QuotaExceeded');
    expect(entries.stored).toEqual([]);
  });

  it('applies the demo quotas to a member of the group demo (ADR-0039)', async () => {
    const { createUpload, entries, uploadForms } = setup();
    const demo = cognitoIdentity(userId, ['demo']);

    await createUpload({}, demo);
    expect(uploadForms).toHaveBeenCalledWith(
      expect.objectContaining({ maxBytes: 120 * 192_000 + 1_048_576 }),
    );

    entries.usage.set(usageId(userId, '2026-12-29'), {
      date: '2026-12-29',
      dictationSeconds: 300,
      entries: 1,
      aiCalls: 0,
    });
    expect(await errorType(createUpload({}, demo))).toBe('QuotaExceeded');
    // Without the group, the same usage is still below the default limit.
    await createUpload();
    expect(entries.stored).toHaveLength(2);
  });

  it.each(['audio/aac', 'video/mp4', 'text/plain', ''])(
    'rejects the content type %j with ValidationFailed, storing and signing nothing',
    async (contentType) => {
      const { createUpload, entries, uploadForms } = setup();

      expect(await errorType(createUpload({ contentType }))).toBe('ValidationFailed');
      expect(entries.stored).toEqual([]);
      expect(uploadForms).not.toHaveBeenCalled();
    },
  );

  it('rejects an archived project with ValidationFailed', async () => {
    const { createUpload, entries } = setup({
      projects: [project({ status: 'ARCHIVED', engagementPercent: 0 })],
    });

    expect(await errorType(createUpload())).toBe('ValidationFailed');
    expect(entries.stored).toEqual([]);
  });

  it('treats a project of another user like a missing one', async () => {
    const { createUpload, entries } = setup({ projects: [project({ ownerId: otherUserId })] });

    expect(await errorType(createUpload())).toBe('NotFound');
    expect(await errorType(createUpload({ projectId: '01JF0000000000000000000P99' }))).toBe(
      'NotFound',
    );
    expect(entries.stored).toEqual([]);
  });

  it('rejects a caller without a Cognito identity as Unauthorized', async () => {
    const { createUpload } = setup();

    expect(await errorType(createUpload({}, null))).toBe('Unauthorized');
  });

  it('logs neither the form nor the content type (ADR-0015)', async () => {
    const { createUpload, log } = setup();

    await createUpload({ contentType: 'audio/webm;codecs=opus' });

    const logged = JSON.stringify(log.entries);
    expect(logged).not.toContain('session-token');
    expect(logged).not.toContain(signedForm.url);
    expect(logged).not.toContain('audio/webm');
    expect(logged).not.toContain(userId);
  });
});
