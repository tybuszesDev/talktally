// Project items of a user (docs/DOMAIN.md): GetItem USER#<sub> / PROJECT#<id>, the projects of a
// user (AP1), and every write as one TransactWriteItems call, so changes to several projects
// (engagement shares) and a new project with its seed items are stored together or not at all.
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import type { Project, ProjectFromTemplate } from '@talktally/domain';

import { Conflict } from '../errors';
import { projectSortKey, projectSortKeyPrefix, userPartition } from '../keys';
import { metricItem, resourceItem, routineItem } from './seed-items';
import { parseStoredProject, projectItem, projectSchemaVersion } from './stored-project';

/** A project as it was read and as it is saved; `after.version` is `before.version + 1`. */
export interface ProjectChange {
  readonly before: Project;
  readonly after: Project;
}

export interface ProjectRepository {
  /** One of the user's projects, or `undefined` if the user has none with this ID. */
  get(ownerId: string, projectId: string): Promise<Project | undefined>;
  /** All projects of the user, oldest first (ULIDs sort by creation time). */
  list(ownerId: string): Promise<Project[]>;
  /**
   * Stores a new project with its seed items. Fails with `Conflict` if a project in `unchanged`
   * has changed since it was read, so a share computed from them still holds.
   */
  create(created: ProjectFromTemplate, unchanged: readonly Project[]): Promise<void>;
  /**
   * Saves the changed projects. Fails with `Conflict`, saving nothing, if any project in
   * `changes` (as `before`) or in `unchanged` has changed since it was read.
   */
  save(changes: readonly ProjectChange[], unchanged: readonly Project[]): Promise<void>;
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

/** A condition failed: another request changed a project between the read and this write. */
function isConditionFailure(error: unknown): boolean {
  return (
    error instanceof TransactionCanceledException &&
    (error.CancellationReasons ?? []).some(({ Code }) => Code === 'ConditionalCheckFailed')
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

  async function write(items: object[]): Promise<void> {
    try {
      await documentClient.send(new TransactWriteCommand({ TransactItems: items }));
    } catch (error) {
      if (isConditionFailure(error)) throw new Conflict();
      throw error;
    }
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

    async list(ownerId) {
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
    },

    async create({ project, resources, metrics, routines }, unchanged) {
      // A new ID never exists; the condition keeps a repeated ID from replacing a project.
      const isNew = { ConditionExpression: 'attribute_not_exists(PK)' };
      await write([
        put(projectItem(project), isNew),
        ...resources.map((resource) => put(resourceItem(resource), isNew)),
        ...metrics.map((metric) => put(metricItem(metric), isNew)),
        ...routines.map((routine) => put(routineItem(routine), isNew)),
        ...unchanged.map(conditionCheck),
      ]);
    },

    async save(changes, unchanged) {
      await write([
        ...changes.map(({ before, after }) => put(projectItem(after), unchangedSince(before))),
        ...unchanged.map(conditionCheck),
      ]);
    },
  };
}
