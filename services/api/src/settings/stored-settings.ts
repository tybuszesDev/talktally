// Stored shape of the settings item, one Zod schema per `schemaVersion` (ADR-0020). Every
// version is parsed and upgraded in memory to the latest one, so old items stay readable. A new
// version adds a schema here and a step to `upgrade`; existing schemas never change.
import { weekdays, type SettingsOverrides } from '@talktally/domain';
import { z } from 'zod';

import { StoredItemError } from '../errors';

/**
 * Version 1: only the fields the user has set are stored; the rest come from the defaults in
 * packages/domain. Unknown attributes (keys, ownerId, fields of newer code) are ignored.
 */
const settingsV1 = z.object({
  schemaVersion: z.literal(1),
  timeZone: z.string().optional(),
  dictationLanguage: z.string().optional(),
  autoApplyThreshold: z.number().optional(),
  dailyCapacity: z
    .object({
      defaultMinutes: z.int().optional(),
      weekdayOverrides: z
        .array(z.object({ weekday: z.enum(weekdays), minutes: z.int() }))
        .optional(),
    })
    .optional(),
  activeProjectId: z.string().optional(),
});

const storedSettings = z.discriminatedUnion('schemaVersion', [settingsV1]);

/** The version that writers use. */
export const settingsSchemaVersion = 1;

type StoredSettings = z.output<typeof storedSettings>;

/** Brings any stored version to the latest one. Version 1 is the latest, so it is copied. */
function upgrade(stored: StoredSettings): SettingsOverrides {
  return {
    timeZone: stored.timeZone,
    dictationLanguage: stored.dictationLanguage,
    autoApplyThreshold: stored.autoApplyThreshold,
    dailyCapacity: stored.dailyCapacity,
    activeProjectId: stored.activeProjectId,
  };
}

/** Reads a stored settings item of any known version as the settings the user has set. */
export function parseStoredSettings(item: unknown): SettingsOverrides {
  const result = storedSettings.safeParse(item);
  if (!result.success) {
    throw new StoredItemError(
      'SETTINGS',
      result.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        code: issue.code,
      })),
    );
  }
  return upgrade(result.data);
}
