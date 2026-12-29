// Mutation.updateSettings: changes the caller's settings and returns the caller as `me` does.
import { isDictationLanguage, userSettingsSchema, type Quotas } from '@talktally/domain';
import type { Me } from '@talktally/graphql-schema';
import type { AppSyncIdentity } from 'aws-lambda';
import { z } from 'zod';

import type { ClientVersionSource } from './client-version';
import { ValidationFailed } from './errors';
import { callerId, toMe } from './me';
import { quotasOf } from './quotas';
import type { SettingsRepository } from './settings/settings-repository';

// AppSync has already checked the arguments against UpdateSettingsInput; this parse gives them a
// type, and a mismatch means the schema and this code differ.
const argumentsSchema = z.object({
  input: z.object({
    timeZone: z.string().nullable().exactOptional(),
    dictationLanguage: z.string().nullable().exactOptional(),
  }),
});

/** An IANA name that the runtime's time zone data knows; offsets such as `+01:00` are not. */
function isKnownTimeZone(timeZone: string): boolean {
  if (!userSettingsSchema.shape.timeZone.safeParse(timeZone).success) return false;
  try {
    // Throws a RangeError for a name the time zone data does not contain.
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function createUpdateSettingsResolver({
  settings,
  clientVersion,
  demoQuotas,
}: {
  settings: SettingsRepository;
  clientVersion: ClientVersionSource;
  demoQuotas: Quotas;
}): (identity: AppSyncIdentity, args: unknown) => Promise<Me> {
  return async (identity, args) => {
    const userId = callerId(identity);
    const { input } = argumentsSchema.parse(args);
    if (typeof input.timeZone === 'string' && !isKnownTimeZone(input.timeZone)) {
      throw new ValidationFailed('timeZone');
    }
    if (
      typeof input.dictationLanguage === 'string' &&
      !isDictationLanguage(input.dictationLanguage)
    ) {
      throw new ValidationFailed('dictationLanguage');
    }
    const [updated, minimumClientVersion] = await Promise.all([
      settings.update(userId, input),
      clientVersion.minimumClientVersion(),
    ]);
    return toMe(userId, updated, quotasOf(identity, demoQuotas), minimumClientVersion);
  };
}
