// Project items of a user (docs/DOMAIN.md): GetItem USER#<sub> / PROJECT#<id>, the projects of a
// user (AP1), and every write as one TransactWriteItems call, so changes to several projects
// (engagement shares) and a new project with its seed items are stored together or not at all.
// A write that changes the active projects or their shares also checks and raises the user's
// engagement revision (USER#<sub> / ENGAGEMENT): per-project versions cannot see a project that
// another request has just created.
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import type { Project, ProjectFromTemplate } from '@talktally/domain';

import { Conflict } from '../errors';
import { engagementSortKey, projectSortKey, projectSortKeyPrefix, userPartition } from '../keys';
import { metricItem, resourceItem, routineItem } from './seed-items';
import {
  engagementItem,
  engagementSchemaVersion,
  noEngagement,
  parseStoredEngagement,
} from './stored-engagement';
import { parseStoredProject, projectItem, projectSchemaVersion } from './stored-project';

/** A project as it was read and as it is saved; `after.version` is `before.version + 1`. */
export interface ProjectChange {
  readonly before: Project;
  readonly after: Project;
}

/** The user's projects with the engagement revision they were read at. */
export interface EngagementRead {
  readonly ownerId: string;
  /** 0 before the user's first project. */
  readonly revision: number;
  /** All projects of the user, oldest first. */
  readonly projects: readonly Project[];
}

export interface ProjectRepository {
  /** One of the user's projects, or `undefined` if the user has none with this ID. */
  get(ownerId: string, projectId: string): Promise<Project | undefined>;
  /** All projects of the user, oldest first (ULIDs sort by creation time). */
  list(ownerId: string): Promise<Project[]>;
  /**
   * The user's projects for a change of the active projects or their shares. Fails with
   * `Conflict` if the active projects differ from those the revision records, which happens
   * while another such change is being written.
   */
  engagement(ownerId: string): Promise<EngagementRead>;
  /**
   * Stores a new active project with its seed items and raises the engagement revision. Fails
   * with `Conflict`, storing nothing, if the revision or an active project of `read` has changed
   * since it was read.
   */
  create(created: ProjectFromTemplate, read: EngagementRead): Promise<void>;
  /**
   * Saves changed projects whose share and status stay the same, such as a new name. Fails with
   * `Conflict`, saving nothing, if any of them (as `before`) has changed since it was read.
   */
  save(changes: readonly ProjectChange[]): Promise<void>;
  /**
   * Saves new shares or statuses of projects in `read` and raises the engagement revision. Fails
   * with `Conflict`, saving nothing, if the revision, a changed project (as `before`) or another
   * active project of `read` has changed since it was read.
   */
  saveEngagement(changes: readonly ProjectChange[], read: EngagementRead): Promise<void>;
}

const isActive = (project: Project) => project.status === 'ACTIVE';

const idsOf = (projects: readonly Project[]) => projects.map(({ id }) => id);

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

/**
 * The condition that the stored project is still the version that was read, in the schema
 * version this code writes (ADR-0020): an item of another schema version is never overwritten.
 */
function unchangedSince(project: Project) {
  return {
    ConditionExpression: '#version = :version AND #schemaVersion = :schemaVersion',
    ExpressionAttributeNames: { '#version': 'version', '#schemaVersion': 'schemaVersion' },
    ExpressionAttributeValues: {
      ':version': project.version,
      ':schemaVersion': projectSchemaVersion,
    },
  };
}

/** The condition that the engagement item is still at the revision that was read. */
function atRevision(revision: number) {
  if (revision === 0) return { ConditionExpression: 'attribute_not_exists(PK)' };
  return {
    ConditionExpression: '#revision = :revision AND #schemaVersion = :schemaVersion',
    ExpressionAttributeNames: { '#revision': 'revision', '#schemaVersion': 'schemaVersion' },
    ExpressionAttributeValues: {
      ':revision': revision,
      ':schemaVersion': engagementSchemaVersion,
    },
  };
}

/**
 * Another request changed an item between the read and this write, or is writing it right now.
 * DynamoDB does not retry a cancelled transaction; the client reloads and tries again.
 */
function isLostRace(error: unknown): boolean {
  return (
    error instanceof TransactionCanceledException &&
    (error.CancellationReasons ?? []).some(
      ({ Code }) => Code === 'ConditionalCheckFailed' || Code === 'TransactionConflict',
    )
  );
}

export function createProjectRepository({
  documentClient,
  tableName,
}: {
  documentClient: DynamoDBDocumentClient;
  tableName: string;
}): ProjectRepository {
  function projectKey(project: Project) {
    return { PK: userPartition(project.ownerId), SK: projectSortKey(project.id) };
  }

  function conditionCheck(project: Project) {
    return {
      ConditionCheck: {
        TableName: tableName,
        Key: projectKey(project),
        ...unchangedSince(project),
      },
    };
  }

  function put(Item: Record<string, unknown>, condition: object) {
    return { Put: { TableName: tableName, Item, ...condition } };
  }

  /**
   * The parts that every change of the active projects or their shares adds to its transaction:
   * a check of each active project of `read` that the change does not write (its share is part of
   * the total of 100), and the next engagement revision, written only if the one in `read` is
   * still current.
   */
  function engagementParts(
    read: EngagementRead,
    written: ReadonlySet<string>,
    activeProjectIds: readonly string[],
  ) {
    const unchanged = read.projects.filter(
      (project) => isActive(project) && !written.has(project.id),
    );
    return [
      ...unchanged.map(conditionCheck),
      put(
        engagementItem(read.ownerId, { revision: read.revision + 1, activeProjectIds }),
        atRevision(read.revision),
      ),
    ];
  }

  async function write(items: object[]): Promise<void> {
    try {
      await documentClient.send(new TransactWriteCommand({ TransactItems: items }));
    } catch (error) {
      if (isLostRace(error)) throw new Conflict();
      throw error;
    }
  }

  async function list(ownerId: string): Promise<Project[]> {
    const projects: Project[] = [];
    let startKey: Record<string, unknown> | undefined;
    do {
      const page = await documentClient.send(
        new QueryCommand({
          TableName: tableName,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
          ExpressionAttributeValues: {
            ':pk': userPartition(ownerId),
            ':prefix': projectSortKeyPrefix,
          },
          ConsistentRead: true,
          ExclusiveStartKey: startKey,
        }),
      );
      projects.push(...(page.Items ?? []).map(parseStoredProject));
      startKey = page.LastEvaluatedKey;
    } while (startKey !== undefined);
    return projects;
  }

  return {
    async get(ownerId, projectId) {
      const { Item } = await documentClient.send(
        new GetCommand({
          TableName: tableName,
          Key: { PK: userPartition(ownerId), SK: projectSortKey(projectId) },
          // A client that has just changed a project reads it back at once.
          ConsistentRead: true,
        }),
      );
      return Item === undefined ? undefined : parseStoredProject(Item);
    },

    list,

    async engagement(ownerId) {
      // The revision is read before the projects. A change written after this read raises the
      // revision, so the write that relies on this read fails. A Query is only read-committed
      // against a transaction in progress, so it can miss part of a change whose revision is
      // already raised: the active projects recorded with the revision catch that.
      // https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html#transaction-isolation
      const { Item } = await documentClient.send(
        new GetCommand({
          TableName: tableName,
          Key: { PK: userPartition(ownerId), SK: engagementSortKey },
          ConsistentRead: true,
        }),
      );
      const record = Item === undefined ? noEngagement : parseStoredEngagement(Item);
      const projects = await list(ownerId);
      if (!sameIds(idsOf(projects.filter(isActive)), record.activeProjectIds)) throw new Conflict();
      return { ownerId, revision: record.revision, projects };
    },

    async create({ project, resources, metrics, routines }, read) {
      // A new ID never exists; the condition keeps a repeated ID from replacing a project.
      const isNew = { ConditionExpression: 'attribute_not_exists(PK)' };
      await write([
        put(projectItem(project), isNew),
        ...resources.map((resource) => put(resourceItem(resource), isNew)),
        ...metrics.map((metric) => put(metricItem(metric), isNew)),
        ...routines.map((routine) => put(routineItem(routine), isNew)),
        ...engagementParts(read, new Set(), [...idsOf(read.projects.filter(isActive)), project.id]),
      ]);
    },

    async save(changes) {
      await write(
        changes.map(({ before, after }) => put(projectItem(after), unchangedSince(before))),
      );
    },

    async saveEngagement(changes, read) {
      const changed = new Map(changes.map(({ after }) => [after.id, after]));
      const projectsAfter = read.projects.map((project) => changed.get(project.id) ?? project);
      await write([
        ...changes.map(({ before, after }) => put(projectItem(after), unchangedSince(before))),
        ...engagementParts(read, new Set(changed.keys()), idsOf(projectsAfter.filter(isActive))),
      ]);
    },
  };
}
