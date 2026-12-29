// Entry repository against DynamoDB Local (ADR-0011): the new entry, the usage counter and the
// conditions of their transaction on a real table. Run `pnpm dynamodb:start` first; CI provides a
// service container.
import { randomUUID } from 'node:crypto';

import { GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { Entry, Project } from '@talktally/domain';
import { ulid } from 'ulid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { Conflict, QuotaExceeded, StoredItemError } from '../errors';
import { entrySortKey, projectPartition, usageSortKey, userPartition } from '../keys';
import { projectItem } from '../projects/stored-project';
import { localTable } from '../testing/local-table';
import { createEntryRepository } from './entry-repository';

const table = localTable();
const { documentClient, tableName } = table;
const repository = createEntryRepository({ documentClient, tableName });

beforeAll(() => table.create());

afterAll(() => table.destroy());

const now = '2026-12-29T18:00:00.000Z';
const date = '2026-12-29';

/** Stores an active project of a new user and returns it. */
async function storedProject(fields: Partial<Project> = {}): Promise<Project> {
  const project: Project = {
    id: ulid(),
    ownerId: randomUUID(),
    name: 'Bathroom',
    status: 'ACTIVE',
    engagementPercent: 100,
    templateId: 'blank',
    templateVersion: 1,
    modules: ['workItems', 'resources', 'metrics', 'routines'],
    attributeDefinitions: [],
    vocabulary: [],
    createdAt: now,
    updatedAt: now,
    version: 1,
    ...fields,
  };
  await documentClient.send(new PutCommand({ TableName: tableName, Item: projectItem(project) }));
  return project;
}

function newEntry(project: Project): Entry {
  const id = ulid();
  return {
    id,
    projectId: project.id,
    ownerId: project.ownerId,
    source: 'VOICE',
    status: 'UPLOADING',
    occurredOn: date,
    audio: { key: `users/${project.ownerId}/entries/${id}.webm`, state: 'AVAILABLE' },
    createdAt: now,
    updatedAt: now,
    version: 1,
  };
}

async function item(PK: string, SK: string) {
  const { Item } = await documentClient.send(
    new GetCommand({ TableName: tableName, Key: { PK, SK }, ConsistentRead: true }),
  );
  return Item;
}

const usageItem = (ownerId: string) => item(userPartition(ownerId), usageSortKey(date));

const entryItemOf = (entry: Entry) =>
  item(projectPartition(entry.projectId), entrySortKey(entry.id));

async function setDictationSeconds(ownerId: string, seconds: number, schemaVersion = 1) {
  await documentClient.send(
    new UpdateCommand({
      TableName: tableName,
      Key: { PK: userPartition(ownerId), SK: usageSortKey(date) },
      UpdateExpression: 'SET dictationSeconds = :seconds, schemaVersion = :schemaVersion',
      ExpressionAttributeValues: { ':seconds': seconds, ':schemaVersion': schemaVersion },
    }),
  );
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected a rejection');
}

describe('createUpload', () => {
  it('stores the entry below its project with the signal attributes', async () => {
    const project = await storedProject();
    const entry = newEntry(project);

    await repository.createUpload({ entry, usageDate: date, dictationSecondsPerDay: 1800 });

    expect(await entryItemOf(entry)).toEqual({
      PK: `PROJECT#${project.id}`,
      SK: `ENTRY#${entry.id}`,
      schemaVersion: 1,
      entityType: 'ENTRY',
      entityId: entry.id,
      ...entry,
    });
  });

  it('counts the entries of the day in a usage item that expires', async () => {
    const project = await storedProject();

    await repository.createUpload({
      entry: newEntry(project),
      usageDate: date,
      dictationSecondsPerDay: 1800,
    });
    await repository.createUpload({
      entry: newEntry(project),
      usageDate: date,
      dictationSecondsPerDay: 1800,
    });

    expect(await usageItem(project.ownerId)).toEqual({
      PK: `USER#${project.ownerId}`,
      SK: `USAGE#${date}`,
      schemaVersion: 1,
      date,
      entries: 2,
      // 2026-12-29 plus 91 days, at midnight UTC.
      expiresAt: Date.parse('2027-03-30T00:00:00Z') / 1000,
    });
  });

  it('accepts an upload while the dictation time of the day is below the limit', async () => {
    const project = await storedProject();
    await setDictationSeconds(project.ownerId, 1799.5);
    const entry = newEntry(project);

    await repository.createUpload({ entry, usageDate: date, dictationSecondsPerDay: 1800 });

    expect(await entryItemOf(entry)).toBeDefined();
  });

  it('fails with QuotaExceeded, storing nothing, once the dictation time is used up', async () => {
    const project = await storedProject();
    await setDictationSeconds(project.ownerId, 1800);
    const entry = newEntry(project);

    const error = await rejection(
      repository.createUpload({ entry, usageDate: date, dictationSecondsPerDay: 1800 }),
    );

    expect(error).toBeInstanceOf(QuotaExceeded);
    expect(await entryItemOf(entry)).toBeUndefined();
    expect(await usageItem(project.ownerId)).not.toHaveProperty('entries');
  });

  it('never overwrites a usage item of another schema version (ADR-0020)', async () => {
    const project = await storedProject();
    await setDictationSeconds(project.ownerId, 0, 2);

    const error = await rejection(
      repository.createUpload({
        entry: newEntry(project),
        usageDate: date,
        dictationSecondsPerDay: 1800,
      }),
    );

    expect(error).toBeInstanceOf(StoredItemError);
  });

  it('fails with Conflict, storing nothing, for an archived project', async () => {
    const project = await storedProject({ status: 'ARCHIVED', engagementPercent: 0 });
    const entry = newEntry(project);

    const error = await rejection(
      repository.createUpload({ entry, usageDate: date, dictationSecondsPerDay: 1800 }),
    );

    expect(error).toBeInstanceOf(Conflict);
    expect(await entryItemOf(entry)).toBeUndefined();
    expect(await usageItem(project.ownerId)).toBeUndefined();
  });

  it('fails with Conflict for a project of another owner', async () => {
    const project = await storedProject();
    const entry = { ...newEntry(project), ownerId: randomUUID() };

    const error = await rejection(
      repository.createUpload({ entry, usageDate: date, dictationSecondsPerDay: 1800 }),
    );

    expect(error).toBeInstanceOf(Conflict);
    expect(await entryItemOf(entry)).toBeUndefined();
  });
});
