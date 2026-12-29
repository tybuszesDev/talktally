// Entries (docs/DOMAIN.md, "Entry and change set"): Mutation.createEntryUpload, step 1 of the
// voice pipeline (ADR-0007, ADR-0031, ADR-0039). It creates the entry in UPLOADING, counts it in
// the caller's usage of today and returns a presigned POST for the recording; the pipeline starts
// when the upload arrives (F-42).
import {
  audioFormatOf,
  entrySchema,
  localDateAt,
  maxUploadBytes,
  type Entry,
  type Quotas,
} from '@talktally/domain';
import type {
  Entry as GraphQLEntry,
  EntryUpload as GraphQLEntryUpload,
} from '@talktally/graphql-schema';
import type { AppSyncIdentity } from 'aws-lambda';
import { z } from 'zod';

import { NotFound, ValidationFailed } from '../errors';
import { recordingKey, uploadKey } from '../keys';
import { callerId } from '../me';
import type { ProjectRepository } from '../projects/project-repository';
import { quotasOf } from '../quotas';
import type { SettingsRepository } from '../settings/settings-repository';
import type { EntryRepository } from './entry-repository';
import type { UploadForms } from './upload-forms';

export interface EntryDependencies {
  entries: EntryRepository;
  projects: ProjectRepository;
  settings: SettingsRepository;
  uploadForms: UploadForms;
  demoQuotas: Quotas;
  /** The current time as a UTC ISO 8601 timestamp. */
  now: () => string;
  /** A new ULID. */
  newId: () => string;
}

/** How long a client has to start the upload (ADR-0039); after that it asks again. */
const uploadFormLifetimeSeconds = 15 * 60;

// AppSync has already checked the arguments against CreateEntryUploadInput; this parse gives them
// a type, and a mismatch means the schema and this code differ.
const createUploadArguments = z.object({
  input: z.object({ projectId: z.string(), contentType: z.string() }),
});

function toGraphQLEntry(entry: Entry): GraphQLEntry {
  return {
    id: entry.id,
    projectId: entry.projectId,
    source: entry.source,
    status: entry.status,
    occurredOn: entry.occurredOn,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    version: entry.version,
  };
}

export function createEntryResolvers({
  entries,
  projects,
  settings,
  uploadForms,
  demoQuotas,
  now,
  newId,
}: EntryDependencies) {
  return {
    async createUpload(identity: AppSyncIdentity, args: unknown): Promise<GraphQLEntryUpload> {
      const ownerId = callerId(identity);
      const quotas = quotasOf(identity, demoQuotas);
      const { input } = createUploadArguments.parse(args);
      const format = audioFormatOf(input.contentType);
      if (format === undefined) throw new ValidationFailed('contentType');
      const [project, userSettings] = await Promise.all([
        projects.get(ownerId, input.projectId),
        settings.get(ownerId),
      ]);
      if (project === undefined) throw new NotFound('project');
      // Archived projects keep their data but take no new dictations.
      if (project.status !== 'ACTIVE') throw new ValidationFailed('projectId');

      const at = now();
      // Days of usage and of entries are calendar dates in the user's time zone (DOMAIN).
      const today = localDateAt(at, userSettings.timeZone);
      const entryId = newId();
      const entry = entrySchema.parse({
        id: entryId,
        projectId: project.id,
        ownerId,
        source: 'VOICE',
        status: 'UPLOADING',
        occurredOn: today,
        audio: { key: recordingKey(ownerId, entryId, format.extension), state: 'AVAILABLE' },
        createdAt: at,
        updatedAt: at,
        version: 1,
      });
      const maxBytes = maxUploadBytes(quotas.maxAudioSecondsPerEntry);

      // Signed before the entry is stored, so a failure leaves nothing behind. Signing is local:
      // it needs the role's credentials, not a call to S3.
      const form = await uploadForms({
        key: uploadKey(ownerId, entryId, format.extension),
        contentType: format.contentType,
        projectId: project.id,
        maxBytes,
        expiresInSeconds: uploadFormLifetimeSeconds,
      });
      await entries.createUpload({
        entry,
        usageDate: today,
        dictationSecondsPerDay: quotas.dictationSecondsPerDay,
      });

      return {
        entry: toGraphQLEntry(entry),
        upload: {
          url: form.url,
          fields: Object.entries(form.fields).map(([name, value]) => ({ name, value })),
          maxBytes,
          // From the time before signing and in whole seconds, as the policy's expiration drops
          // the milliseconds, so it is never later than the policy's expiration.
          expiresAt: new Date(
            Math.floor(Date.parse(at) / 1000 + uploadFormLifetimeSeconds) * 1000,
          ).toISOString(),
        },
      };
    },
  };
}
