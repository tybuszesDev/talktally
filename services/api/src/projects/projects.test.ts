// The project fields through the whole handler, with an in-memory repository that keeps the
// ownership and version rules of the DynamoDB one.
import { demoQuotas, type Project } from '@talktally/domain';
import { findTemplate } from '@talktally/templates';
import { describe, expect, it } from 'vitest';

import { createHandler } from '../app';
import type { ClientVersionSource } from '../client-version';
import type { SettingsRepository } from '../settings/settings-repository';
import {
  appSyncEvent,
  cognitoIdentity,
  lambdaContext,
  otherUserId,
  project,
  recordingLog,
  ulidSequence,
  userId,
} from '../testing/builders';
import { memoryProjects, type MemoryProjects } from '../testing/memory-projects';
import type { ProjectRepository } from './project-repository';

const now = '2026-12-13T09:30:00.000Z';

/** Project IDs that sort by creation time like ULIDs: `id(1)` is older than `id(2)`. */
const id = (n: number) => `01JE${String(n).padStart(22, '0')}`;

const unused = () => {
  throw new Error('Not used by the project fields');
};

function setup(projects: ProjectRepository = memoryProjects()) {
  const log = recordingLog();
  const handler = createHandler({
    log,
    settings: { get: unused, update: unused } satisfies SettingsRepository,
    projects,
    entries: { createUpload: unused },
    uploadForms: unused,
    clientVersion: { minimumClientVersion: unused } satisfies ClientVersionSource,
    demoQuotas,
    now: () => now,
    newId: ulidSequence(),
  });
  const call = (fieldName: string, args: Record<string, unknown> = {}, sub = userId) =>
    handler(
      appSyncEvent({
        typeName: ['templates', 'projects', 'project'].includes(fieldName) ? 'Query' : 'Mutation',
        fieldName,
        args,
        identity: cognitoIdentity(sub),
      }),
      lambdaContext(),
    );
  return { call, log };
}

async function errorType(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error) return error.name;
  }
  throw new Error('Expected the handler to throw an Error');
}

/** The shares of the stored projects of the test user, by ID. */
function shares(projects: MemoryProjects): Record<string, number> {
  return Object.fromEntries(
    projects.stored
      .filter(({ ownerId }) => ownerId === userId)
      .map(({ id: projectId, engagementPercent }) => [projectId, engagementPercent]),
  );
}

/** Active projects of the test user with these shares, oldest first. */
function activeProjects(...percents: number[]): Project[] {
  return percents.map((engagementPercent, index) =>
    project({ id: id(index + 1), name: `Project ${String(index + 1)}`, engagementPercent }),
  );
}

describe('Query.templates', () => {
  it('returns the templates of the gallery', async () => {
    const { call } = setup();

    const templates = await call('templates');

    expect(templates).toEqual([
      expect.objectContaining({ id: 'blank', name: 'Blank', version: 1 }),
      expect.objectContaining({ id: 'renovation', name: 'Renovation' }),
    ]);
  });
});

describe('Mutation.createProject', () => {
  it('creates the first project from a template with the whole capacity', async () => {
    const projects = memoryProjects();
    const { call } = setup(projects);

    const created = await call('createProject', {
      input: { templateId: 'renovation', name: '  Bathroom  ' },
    });

    const renovation = findTemplate('renovation');
    expect(created).toEqual({
      id: '01JF0000000000000000000001',
      name: 'Bathroom',
      status: 'ACTIVE',
      engagementPercent: 100,
      templateId: 'renovation',
      templateVersion: renovation?.version,
      modules: renovation?.modules,
      createdAt: now,
      updatedAt: now,
      version: 1,
    });
    expect(projects.stored).toEqual([
      expect.objectContaining({ ownerId: userId, vocabulary: renovation?.vocabulary }),
    ]);
  });

  it('stores the seed items of the template with the project', async () => {
    const projects = memoryProjects();
    const { call } = setup(projects);

    await call('createProject', { input: { templateId: 'renovation', name: 'Bathroom' } });

    const [seeds] = projects.seeds;
    const renovation = findTemplate('renovation');
    expect(seeds?.resources).toHaveLength(renovation?.resources.length ?? -1);
    expect(seeds?.metrics).toHaveLength(renovation?.metrics.length ?? -1);
    expect(seeds?.routines).toHaveLength(renovation?.routines.length ?? -1);
    expect(seeds?.resources[0]).toMatchObject({
      projectId: '01JF0000000000000000000001',
      ownerId: userId,
      quantity: '0',
    });
  });

  it('pauses a later project at 0% while the shares sum to 100', async () => {
    const projects = memoryProjects(activeProjects(60, 40));
    const { call } = setup(projects);

    const created = await call('createProject', { input: { templateId: 'blank', name: 'Leaves' } });

    expect(created).toMatchObject({ engagementPercent: 0 });
    expect(Object.values(shares(projects))).toEqual([60, 40, 0]);
  });

  it("ignores another user's projects when choosing the share", async () => {
    const projects = memoryProjects([project({ ownerId: otherUserId, engagementPercent: 100 })]);
    const { call } = setup(projects);

    const created = await call('createProject', { input: { templateId: 'blank', name: 'Mine' } });

    expect(created).toMatchObject({ engagementPercent: 100 });
  });

  it('gives Conflict to the second of two first projects created at the same time', async () => {
    const projects = memoryProjects();
    // Both requests read the projects before either of them writes.
    const read = await projects.engagement(userId);
    const { call } = setup({ ...projects, engagement: () => Promise.resolve(read) });

    await call('createProject', { input: { templateId: 'blank', name: 'Kitchen' } });
    const rejected = call('createProject', { input: { templateId: 'blank', name: 'Garden' } });

    await expect(errorType(rejected)).resolves.toBe('Conflict');
    expect(Object.values(shares(projects))).toEqual([100]);
  });

  it('rejects a template that does not exist', async () => {
    const { call } = setup();

    const rejected = call('createProject', { input: { templateId: 'garden', name: 'Garden' } });

    await expect(errorType(rejected)).resolves.toBe('ValidationFailed');
  });

  it.each(['', '   ', 'Two\nlines', 'x'.repeat(201)])('rejects the name %j', async (name) => {
    const projects = memoryProjects();
    const { call } = setup(projects);

    const rejected = call('createProject', { input: { templateId: 'blank', name } });

    await expect(errorType(rejected)).resolves.toBe('ValidationFailed');
    expect(projects.stored).toEqual([]);
  });
});

describe('Query.projects and Query.project', () => {
  const mine = [
    project({ id: id(1), name: 'Old', status: 'ARCHIVED', engagementPercent: 0 }),
    project({ id: id(2), name: 'Current' }),
  ];
  const theirs = project({ id: id(3), ownerId: otherUserId });

  it("lists only the caller's projects, oldest first", async () => {
    const { call } = setup(memoryProjects([...mine, theirs]));

    const listed = await call('projects');

    expect(listed).toEqual([
      expect.objectContaining({ id: id(1), status: 'ARCHIVED' }),
      expect.objectContaining({ id: id(2), status: 'ACTIVE' }),
    ]);
  });

  it('filters by status', async () => {
    const { call } = setup(memoryProjects(mine));

    await expect(call('projects', { status: 'ACTIVE' })).resolves.toEqual([
      expect.objectContaining({ id: id(2) }),
    ]);
    await expect(call('projects', { status: null })).resolves.toHaveLength(2);
  });

  it("returns one of the caller's projects and null for another user's", async () => {
    const { call } = setup(memoryProjects([...mine, theirs]));

    await expect(call('project', { id: id(2) })).resolves.toMatchObject({ name: 'Current' });
    await expect(call('project', { id: id(3) })).resolves.toBeNull();
    await expect(call('project', { id: id(9) })).resolves.toBeNull();
  });
});

describe('Mutation.updateProject', () => {
  it('renames the project and raises its version', async () => {
    const projects = memoryProjects(activeProjects(100));
    const { call } = setup(projects);

    const updated = await call('updateProject', { input: { id: id(1), name: 'Kitchen ' } });

    expect(updated).toMatchObject({ name: 'Kitchen', version: 2, updatedAt: now });
    expect(projects.stored[0]).toMatchObject({ name: 'Kitchen', version: 2 });
  });

  it('changes nothing when the name is left out or stays the same', async () => {
    const projects = memoryProjects(activeProjects(100));
    const { call } = setup(projects);

    await call('updateProject', { input: { id: id(1) } });
    await call('updateProject', { input: { id: id(1), name: null } });
    await call('updateProject', { input: { id: id(1), name: 'Project 1' } });

    expect(projects.stored[0]?.version).toBe(1);
  });

  it("gives NotFound for another user's project and leaves it as it is", async () => {
    const projects = memoryProjects([project({ id: id(1), ownerId: otherUserId })]);
    const { call } = setup(projects);

    const rejected = call('updateProject', { input: { id: id(1), name: 'Mine now' } });

    await expect(errorType(rejected)).resolves.toBe('NotFound');
    expect(projects.stored[0]).toMatchObject({ name: 'Renovation', version: 1 });
  });

  it("renames the caller's project when another user's project has the same ID", async () => {
    const theirs = project({ id: id(1), ownerId: otherUserId });
    const projects = memoryProjects([theirs, ...activeProjects(100)]);
    const { call } = setup(projects);

    await call('updateProject', { input: { id: id(1), name: 'Kitchen' } });

    expect(projects.stored).toEqual([theirs, expect.objectContaining({ name: 'Kitchen' })]);
  });

  it('rejects an invalid name', async () => {
    const { call } = setup(memoryProjects(activeProjects(100)));

    const rejected = call('updateProject', { input: { id: id(1), name: ' ' } });

    await expect(errorType(rejected)).resolves.toBe('ValidationFailed');
  });
});

describe('Mutation.archiveProject', () => {
  it('gives its share to the other active projects in proportion', async () => {
    const projects = memoryProjects(activeProjects(60, 30, 10));
    const { call } = setup(projects);

    const archived = await call('archiveProject', { id: id(3) });

    expect(archived).toMatchObject({ status: 'ARCHIVED', engagementPercent: 0, version: 2 });
    expect(shares(projects)).toEqual({ [id(1)]: 67, [id(2)]: 33, [id(3)]: 0 });
  });

  it('splits the share evenly among paused projects', async () => {
    const projects = memoryProjects(activeProjects(100, 0, 0));
    const { call } = setup(projects);

    await call('archiveProject', { id: id(1) });

    expect(shares(projects)).toEqual({ [id(1)]: 0, [id(2)]: 50, [id(3)]: 50 });
  });

  it('archives the last active project', async () => {
    const projects = memoryProjects(activeProjects(100));
    const { call } = setup(projects);

    await call('archiveProject', { id: id(1) });

    expect(projects.stored[0]).toMatchObject({ status: 'ARCHIVED', engagementPercent: 0 });
  });

  it('changes nothing when the project is already archived', async () => {
    const archived = project({ id: id(1), status: 'ARCHIVED', engagementPercent: 0 });
    const projects = memoryProjects([archived, project({ id: id(2) })]);
    const { call } = setup(projects);

    await expect(call('archiveProject', { id: id(1) })).resolves.toMatchObject({ version: 1 });
    expect(projects.stored.map(({ version }) => version)).toEqual([1, 1]);
  });

  it('gives Conflict when a project was created after the projects were read', async () => {
    const projects = memoryProjects();
    const { call: create } = setup(projects);
    const only = await create('createProject', { input: { templateId: 'blank', name: 'Kitchen' } });
    const read = await projects.engagement(userId);
    // Another request creates a project after the archive has read the projects.
    await create('createProject', { input: { templateId: 'blank', name: 'Garden' } });
    const { call } = setup({ ...projects, engagement: () => Promise.resolve(read) });

    const rejected = call('archiveProject', { id: (only as { id: string }).id });

    await expect(errorType(rejected)).resolves.toBe('Conflict');
    expect(
      projects.stored.map(({ status, engagementPercent }) => [status, engagementPercent]),
    ).toEqual([
      ['ACTIVE', 100],
      ['ACTIVE', 0],
    ]);
  });

  it("gives NotFound for another user's project", async () => {
    const projects = memoryProjects([project({ id: id(1), ownerId: otherUserId })]);
    const { call } = setup(projects);

    await expect(errorType(call('archiveProject', { id: id(1) }))).resolves.toBe('NotFound');
    expect(projects.stored[0]?.status).toBe('ACTIVE');
  });
});

describe('Mutation.setEngagement', () => {
  const input = (...percents: number[]) =>
    percents.map((engagementPercent, index) => ({ projectId: id(index + 1), engagementPercent }));

  it('sets the shares of all active projects and returns them', async () => {
    const projects = memoryProjects(activeProjects(100, 0, 0));
    const { call } = setup(projects);

    const result = await call('setEngagement', { input: input(60, 30, 10) });

    expect(result).toEqual([
      expect.objectContaining({ id: id(1), engagementPercent: 60, version: 2 }),
      expect.objectContaining({ id: id(2), engagementPercent: 30, version: 2 }),
      expect.objectContaining({ id: id(3), engagementPercent: 10, version: 2 }),
    ]);
    expect(shares(projects)).toEqual({ [id(1)]: 60, [id(2)]: 30, [id(3)]: 10 });
  });

  it('writes only the projects whose share changes', async () => {
    const projects = memoryProjects(activeProjects(50, 50, 0));
    const { call } = setup(projects);

    await call('setEngagement', { input: input(50, 30, 20) });

    expect(projects.stored.map(({ version }) => version)).toEqual([1, 2, 2]);
  });

  it.each([
    ['a total other than 100', input(60, 30, 20)],
    ['a missing active project', input(60, 40)],
    ['a project listed twice', [...input(50, 50, 0), { projectId: id(1), engagementPercent: 0 }]],
    ['a share out of range', input(101, -1, 0)],
  ])('rejects %s and changes nothing', async (_case, shareInput) => {
    const projects = memoryProjects(activeProjects(100, 0, 0));
    const { call } = setup(projects);

    const rejected = call('setEngagement', { input: shareInput });

    await expect(errorType(rejected)).resolves.toBe('ValidationFailed');
    expect(shares(projects)).toEqual({ [id(1)]: 100, [id(2)]: 0, [id(3)]: 0 });
  });

  it('rejects an archived project', async () => {
    const archived = project({ id: id(2), status: 'ARCHIVED', engagementPercent: 0 });
    const { call } = setup(memoryProjects([...activeProjects(100), archived]));

    const rejected = call('setEngagement', { input: input(50, 50) });

    await expect(errorType(rejected)).resolves.toBe('ValidationFailed');
  });

  it("gives NotFound for another user's project", async () => {
    const theirs = project({ id: id(2), ownerId: otherUserId });
    const projects = memoryProjects([...activeProjects(100), theirs]);
    const { call } = setup(projects);

    const rejected = call('setEngagement', { input: input(50, 50) });

    await expect(errorType(rejected)).resolves.toBe('NotFound');
    expect(projects.stored[1]).toMatchObject({ engagementPercent: 100, version: 1 });
  });

  it('gives Conflict when a project whose share stays the same changed after it was read', async () => {
    const projects = memoryProjects(activeProjects(100, 0, 0));
    const read = await projects.engagement(userId);
    // Another request renames the third project after this one has read the projects.
    await setup(projects).call('updateProject', { input: { id: id(3), name: 'Garden' } });
    const { call } = setup({ ...projects, engagement: () => Promise.resolve(read) });

    const rejected = call('setEngagement', { input: input(50, 50, 0) });

    await expect(errorType(rejected)).resolves.toBe('Conflict');
    expect(shares(projects)).toEqual({ [id(1)]: 100, [id(2)]: 0, [id(3)]: 0 });
  });

  it('checks the revision even when no share changes', async () => {
    const projects = memoryProjects(activeProjects(100, 0));
    const read = await projects.engagement(userId);
    await setup(projects).call('setEngagement', { input: input(0, 100) });
    const { call } = setup({ ...projects, engagement: () => Promise.resolve(read) });

    // The request matches the outdated read, so it would change nothing without the check.
    const rejected = call('setEngagement', { input: input(100, 0) });

    await expect(errorType(rejected)).resolves.toBe('Conflict');
    expect(shares(projects)).toEqual({ [id(1)]: 0, [id(2)]: 100 });
  });

  it('gives Conflict when a project was created after the shares were read', async () => {
    const projects = memoryProjects(activeProjects(100, 0));
    const read = await projects.engagement(userId);
    // The new project changes no version of the projects that were read, only the revision.
    await setup(projects).call('createProject', { input: { templateId: 'blank', name: 'New' } });
    const { call } = setup({ ...projects, engagement: () => Promise.resolve(read) });

    const rejected = call('setEngagement', { input: input(50, 50) });

    await expect(errorType(rejected)).resolves.toBe('Conflict');
    expect(Object.values(shares(projects))).toEqual([100, 0, 0]);
  });
});

describe('logs', () => {
  it('never contain project names (ADR-0015)', async () => {
    const { call, log } = setup(memoryProjects(activeProjects(100)));

    await call('createProject', { input: { templateId: 'blank', name: 'Secret garden' } });
    await call('updateProject', { input: { id: id(1), name: 'Hidden kitchen' } });
    await errorType(call('createProject', { input: { templateId: 'blank', name: 'Bad\nname' } }));

    const logged = JSON.stringify(log.entries);
    expect(logged).not.toContain('Secret garden');
    expect(logged).not.toContain('Hidden kitchen');
    expect(logged).not.toContain('Bad');
  });
});
