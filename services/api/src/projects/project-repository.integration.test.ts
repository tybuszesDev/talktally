// Project repository against DynamoDB Local (ADR-0011): the key design, the transactions and
// their conditions on a real table. Run `pnpm dynamodb:start` first; CI provides a service
// container.
import { randomUUID } from 'node:crypto';

import { GetItemCommand, QueryCommand } from '@aws-sdk/client-dynamodb';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import {
  instantiateTemplate,
  resourceSchema,
  type Project,
  type ProjectFromTemplate,
} from '@talktally/domain';
import { findTemplate } from '@talktally/templates';
import { ulid } from 'ulid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { Conflict, StoredItemError } from '../errors';
import { localTable } from '../testing/local-table';
import { createProjectRepository, type ProjectChange } from './project-repository';
import { projectItem } from './stored-project';

const table = localTable();
const { documentClient, tableName } = table;
const repository = createProjectRepository({ documentClient, tableName });

beforeAll(() => table.create());

afterAll(() => table.destroy());

const now = '2026-12-13T09:30:00.000Z';

function newProject(
  ownerId: string,
  { templateId = 'blank', engagementPercent = 100 } = {},
): ProjectFromTemplate {
  const template = findTemplate(templateId);
  if (template === undefined) throw new Error(`No template ${templateId}`);
  const created = instantiateTemplate({
    template,
    projectId: ulid(),
    ownerId,
    name: 'Bathroom',
    now,
    newId: () => ulid(),
  });
  return { ...created, project: { ...created.project, engagementPercent } };
}

/** Stores a new project from the Blank template, which seeds no items, and returns it. */
async function stored(ownerId: string, engagementPercent = 100): Promise<Project> {
  const created = newProject(ownerId, { engagementPercent });
  await repository.create(created, await repository.engagement(ownerId));
  return created.project;
}

function changed(before: Project, fields: Partial<Project>): ProjectChange {
  return { before, after: { ...before, ...fields, version: before.version + 1 } };
}

/** The raw attributes of an item, with numbers as DynamoDB sends them. */
async function rawItem(PK: string, SK: string) {
  const { Item } = await documentClient.send(
    new GetItemCommand({ TableName: tableName, Key: { PK: { S: PK }, SK: { S: SK } } }),
  );
  return Item;
}

describe('project repository on DynamoDB Local', () => {
  it('stores a project in its owner partition with the signal attributes', async () => {
    const owner = randomUUID();
    const { project } = newProject(owner);

    await repository.create(
      { project, resources: [], metrics: [], routines: [] },
      await repository.engagement(owner),
    );

    await expect(repository.get(owner, project.id)).resolves.toEqual(project);
    expect(await rawItem(`USER#${owner}`, `PROJECT#${project.id}`)).toMatchObject({
      schemaVersion: { N: '1' },
      ownerId: { S: owner },
      entityType: { S: 'PROJECT' },
      entityId: { S: project.id },
    });
  });

  it('stores the seed items below the project, with numbers as exact decimals', async () => {
    const owner = randomUUID();
    const created = newProject(owner, { templateId: 'renovation' });
    const [first, ...rest] = created.resources;
    if (first === undefined) throw new Error('Renovation seeds resources');
    const resource = resourceSchema.parse({
      ...first,
      quantity: '12345678901234567890.5',
      lowStockThreshold: '0.1',
    });

    await repository.create(
      { ...created, resources: [resource, ...rest] },
      await repository.engagement(owner),
    );

    const { Items = [] } = await documentClient.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: 'PK = :pk',
        ExpressionAttributeValues: { ':pk': { S: `PROJECT#${created.project.id}` } },
      }),
    );
    const sortKeys = Items.map(({ SK }) => SK?.S?.split('#')[0]);
    expect(sortKeys.filter((prefix) => prefix === 'RES')).toHaveLength(created.resources.length);
    expect(sortKeys.filter((prefix) => prefix === 'MET')).toHaveLength(created.metrics.length);
    expect(sortKeys.filter((prefix) => prefix === 'ROUT')).toHaveLength(created.routines.length);
    expect(await rawItem(`PROJECT#${created.project.id}`, `RES#${resource.id}`)).toMatchObject({
      schemaVersion: { N: '1' },
      projectId: { S: created.project.id },
      ownerId: { S: owner },
      entityType: { S: 'RESOURCE' },
      entityId: { S: resource.id },
      quantity: { N: '12345678901234567890.5' },
      lowStockThreshold: { N: '0.1' },
    });
    const [metric] = created.metrics;
    expect(await rawItem(`PROJECT#${created.project.id}`, `MET#${metric?.id ?? ''}`)).toMatchObject(
      { entityType: { S: 'METRIC' }, value: { N: '0' } },
    );
  });

  it("lists the owner's projects oldest first and never another user's", async () => {
    const owner = randomUUID();
    const first = await stored(owner);
    const second = await stored(owner, 0);
    await stored(randomUUID());

    await expect(repository.list(owner)).resolves.toEqual([first, second]);
    await expect(repository.get(randomUUID(), first.id)).resolves.toBeUndefined();
  });

  it('records the active projects with a new engagement revision, as a technical item', async () => {
    const owner = randomUUID();
    const a = await stored(owner, 100);
    const b = await stored(owner, 0);
    const read = await repository.engagement(owner);

    await repository.saveEngagement(
      [
        changed(a, { status: 'ARCHIVED', engagementPercent: 0 }),
        changed(b, { engagementPercent: 100 }),
      ],
      read,
    );

    expect(read).toEqual({ ownerId: owner, revision: 2, projects: [a, b] });
    const item = await rawItem(`USER#${owner}`, 'ENGAGEMENT');
    expect(item).toEqual({
      PK: { S: `USER#${owner}` },
      SK: { S: 'ENGAGEMENT' },
      schemaVersion: { N: '1' },
      revision: { N: '3' },
      activeProjectIds: { L: [{ S: b.id }] },
    });
  });

  it('saves all changes in one transaction', async () => {
    const owner = randomUUID();
    const a = await stored(owner, 100);
    const b = await stored(owner, 0);

    await repository.saveEngagement(
      [changed(a, { engagementPercent: 40 }), changed(b, { engagementPercent: 60 })],
      await repository.engagement(owner),
    );

    await expect(repository.list(owner)).resolves.toEqual([
      { ...a, engagementPercent: 40, version: 2 },
      { ...b, engagementPercent: 60, version: 2 },
    ]);
  });

  it('saves nothing and gives Conflict when a changed project was read in an old version', async () => {
    const owner = randomUUID();
    const a = await stored(owner, 100);
    const b = await stored(owner, 0);
    const read = await repository.engagement(owner);
    await repository.save([changed(a, { name: 'Kitchen' })]);

    const save = repository.saveEngagement(
      [changed(a, { engagementPercent: 50 }), changed(b, { engagementPercent: 50 })],
      read,
    );

    await expect(save).rejects.toThrow(Conflict);
    await expect(repository.get(owner, b.id)).resolves.toEqual(b);
  });

  it('gives Conflict when an active project whose share stays the same has changed', async () => {
    const owner = randomUUID();
    const a = await stored(owner, 100);
    const b = await stored(owner, 0);
    const c = await stored(owner, 0);
    const read = await repository.engagement(owner);
    await repository.save([changed(c, { name: 'Garden' })]);

    const save = repository.saveEngagement(
      [changed(a, { engagementPercent: 50 }), changed(b, { engagementPercent: 50 })],
      read,
    );

    await expect(save).rejects.toThrow(Conflict);
    await expect(repository.get(owner, a.id)).resolves.toEqual(a);
  });

  it('checks and raises the revision when no project changes', async () => {
    const owner = randomUUID();
    const a = await stored(owner, 100);
    const read = await repository.engagement(owner);

    await repository.saveEngagement([], read);

    await expect(repository.engagement(owner)).resolves.toMatchObject({ revision: 2 });
    await expect(repository.saveEngagement([], read)).rejects.toThrow(Conflict);
    await expect(repository.list(owner)).resolves.toEqual([a]);
  });

  it('gives Conflict to the second of two first projects created from the same read', async () => {
    const owner = randomUUID();
    const read = await repository.engagement(owner);
    const first = newProject(owner, { engagementPercent: 100 });
    const second = newProject(owner, { engagementPercent: 100 });

    await repository.create(first, read);

    await expect(repository.create(second, read)).rejects.toThrow(Conflict);
    await expect(repository.list(owner)).resolves.toEqual([first.project]);
  });

  it('gives Conflict when a project was created after the projects were read', async () => {
    const owner = randomUUID();
    const a = await stored(owner, 100);
    const read = await repository.engagement(owner);
    const b = await stored(owner, 0);

    const save = repository.saveEngagement(
      [changed(a, { status: 'ARCHIVED', engagementPercent: 0 })],
      read,
    );

    await expect(save).rejects.toThrow(Conflict);
    await expect(repository.list(owner)).resolves.toEqual([a, b]);
  });

  it('gives Conflict when the active projects differ from those of the revision', async () => {
    const owner = randomUUID();
    await stored(owner, 100);
    // What a read sees while a transaction that adds a project is half written.
    const { project } = newProject(owner, { engagementPercent: 0 });
    await documentClient.send(new PutCommand({ TableName: tableName, Item: projectItem(project) }));

    await expect(repository.engagement(owner)).rejects.toThrow(Conflict);
  });

  it('never overwrites a project of another schema version (ADR-0020)', async () => {
    const owner = randomUUID();
    const a = await stored(owner, 100);
    await documentClient.send(
      new PutCommand({ TableName: tableName, Item: { ...projectItem(a), schemaVersion: 2 } }),
    );

    await expect(repository.get(owner, a.id)).rejects.toThrow(StoredItemError);
    await expect(repository.save([changed(a, { name: 'Kitchen' })])).rejects.toThrow(Conflict);
  });

  it('fails on a stored project that breaks the domain rules instead of returning it', async () => {
    const owner = randomUUID();
    const a = await stored(owner, 100);
    await documentClient.send(
      new PutCommand({
        TableName: tableName,
        Item: { ...projectItem(a), status: 'ARCHIVED', engagementPercent: 100 },
      }),
    );

    await expect(repository.list(owner)).rejects.toThrow(StoredItemError);
  });
});
