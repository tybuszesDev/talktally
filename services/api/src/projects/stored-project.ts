// Stored shape of the project item, one Zod schema per `schemaVersion` (ADR-0020). Every version
// is parsed, upgraded in memory to the latest one and then checked against `projectSchema` of
// packages/domain. A new version adds a schema here and a step to `upgrade`; existing schemas
// never change.
import { projectSchema, type Project } from '@talktally/domain';
import { z } from 'zod';

import { StoredItemError } from '../errors';
import { projectSortKey, userPartition } from '../keys';

/**
 * Version 1: the fields of the project as attributes of the item. The rules of each field are
 * checked by `projectSchema` after the upgrade. Unknown attributes (keys, signal attributes,
 * fields of newer code) are ignored.
 */
const projectV1 = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  ownerId: z.string(),
  name: z.string(),
  status: z.string(),
  engagementPercent: z.number(),
  templateId: z.string(),
  templateVersion: z.number(),
  modules: z.array(z.string()),
  attributeDefinitions: z.array(z.unknown()),
  vocabulary: z.array(z.unknown()),
  createdAt: z.string(),
  updatedAt: z.string(),
  version: z.number(),
});

const storedProject = z.discriminatedUnion('schemaVersion', [projectV1]);

/** The version that writers use. */
export const projectSchemaVersion = 1;

type StoredProject = z.output<typeof storedProject>;

/**
 * Brings any stored version to the latest one. Version 1 is the latest, so it is returned as it
 * is; `projectSchema` drops `schemaVersion` like every attribute it does not know.
 */
function upgrade(stored: StoredProject): unknown {
  return stored;
}

function storedItemError(error: z.ZodError): StoredItemError {
  return new StoredItemError(
    'PROJECT',
    error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), code: issue.code })),
  );
}

/** Reads a stored project item of any known version as a project. */
export function parseStoredProject(item: unknown): Project {
  const stored = storedProject.safeParse(item);
  if (!stored.success) throw storedItemError(stored.error);
  const project = projectSchema.safeParse(upgrade(stored.data));
  if (!project.success) throw storedItemError(project.error);
  return project.data;
}

/**
 * The item of a project in its owner's partition, with the signal attributes of ADR-0018. A
 * project is not below a project, so its signal has no `projectId`.
 */
export function projectItem(project: Project): Record<string, unknown> {
  return {
    PK: userPartition(project.ownerId),
    SK: projectSortKey(project.id),
    schemaVersion: projectSchemaVersion,
    entityType: 'PROJECT',
    entityId: project.id,
    ...project,
  };
}
