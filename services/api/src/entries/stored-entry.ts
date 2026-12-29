// Stored shapes of the entry item and the usage item (ADR-0020). Readers of these items come
// with the fields that read them (F-42 and later); each adds a Zod schema per `schemaVersion`
// next to the writer here, like stored-project.ts.
import type { Entry } from '@talktally/domain';

import { entrySortKey, projectPartition, usageSortKey, userPartition } from '../keys';

/** The version that writers of entries use. */
const entrySchemaVersion = 1;

/**
 * Version 1 of the entry item: the fields of the entry as attributes, in its project's partition,
 * with the signal attributes of ADR-0018 (`ownerId` and `projectId` are fields of the entry).
 * GSI1 is set only while the entry needs review (DOMAIN), so a new entry has no GSI attributes.
 */
export function entryItem(entry: Entry): Record<string, unknown> {
  return {
    PK: projectPartition(entry.projectId),
    SK: entrySortKey(entry.id),
    schemaVersion: entrySchemaVersion,
    entityType: 'ENTRY',
    entityId: entry.id,
    ...entry,
  };
}

/** The version that writers of usage items use. */
export const usageSchemaVersion = 1;

/** Usage items are kept this many days after their date (DOMAIN, "Usage"). */
const usageRetentionDays = 90;

const secondsPerDay = 24 * 60 * 60;

/**
 * The key of the user's usage item of a local date. Version 1 holds `date` and the counters
 * `dictationSeconds`, `entries` and `aiCalls` of `usageSchema`; a counter that was never added to
 * is missing and counts as 0. It is a technical item: no `entityType`, so no change signal.
 */
export function usageKey(ownerId: string, date: string) {
  return { PK: userPartition(ownerId), SK: usageSortKey(date) };
}

/**
 * When DynamoDB may delete the usage item of a date: 90 days after the end of that date, in epoch
 * seconds, the only format DynamoDB TTL reads.
 */
export function usageExpiresAt(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / 1000 + (usageRetentionDays + 1) * secondsPerDay;
}
