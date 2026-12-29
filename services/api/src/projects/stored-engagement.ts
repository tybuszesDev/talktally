// Stored shape of the engagement item (docs/DOMAIN.md, "Daily plan allocation"), one Zod schema
// per `schemaVersion` (ADR-0020). Every write that changes the active projects or their shares
// checks the revision it read and raises it in the same transaction, so of two such writes at the
// same time one fails with `Conflict`. A new version adds a schema here and a step to `upgrade`;
// existing schemas never change.
import { z } from 'zod';

import { StoredItemError } from '../errors';
import { engagementSortKey, userPartition } from '../keys';

/**
 * Version 1: the revision and the IDs of the active projects, oldest first. A technical item: it
 * has no `entityType`, so it gives no change signal. Unknown attributes are ignored.
 */
const engagementV1 = z.object({
  schemaVersion: z.literal(1),
  revision: z.int().min(1),
  activeProjectIds: z.array(z.string()),
});

const storedEngagement = z.discriminatedUnion('schemaVersion', [engagementV1]);

/** The version that writers use. */
export const engagementSchemaVersion = 1;

/** The user's engagement revision and the projects it records as active. */
export interface EngagementRecord {
  /** 0 before the user's first project, when the item does not exist yet. */
  readonly revision: number;
  readonly activeProjectIds: readonly string[];
}

/** The record of a user who has no engagement item yet. */
export const noEngagement: EngagementRecord = { revision: 0, activeProjectIds: [] };

type StoredEngagement = z.output<typeof storedEngagement>;

/** Brings any stored version to the latest one. Version 1 is the latest, so it is copied. */
function upgrade(stored: StoredEngagement): EngagementRecord {
  return { revision: stored.revision, activeProjectIds: stored.activeProjectIds };
}

/** Reads a stored engagement item of any known version. */
export function parseStoredEngagement(item: unknown): EngagementRecord {
  const result = storedEngagement.safeParse(item);
  if (!result.success) {
    throw new StoredItemError(
      'ENGAGEMENT',
      result.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        code: issue.code,
      })),
    );
  }
  return upgrade(result.data);
}

/** The engagement item of a user at a revision. */
export function engagementItem(
  ownerId: string,
  { revision, activeProjectIds }: EngagementRecord,
): Record<string, unknown> {
  return {
    PK: userPartition(ownerId),
    SK: engagementSortKey,
    schemaVersion: engagementSchemaVersion,
    revision,
    activeProjectIds,
  };
}
