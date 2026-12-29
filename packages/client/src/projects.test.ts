// The project operations against the MSW mocks, which follow the API's rules (DOMAIN, "Daily plan
// allocation"); the API's own tests live in services/api.
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { ApiError } from './api';
import { signIn, signOut } from './auth';
import { configureClient } from './config';
import { createMockHandlers, mockClientConfig, mockUsers } from './mocks';
import {
  archiveProject,
  createProject,
  fetchProject,
  fetchProjects,
  fetchTemplates,
  setEngagement,
  updateProject,
} from './projects';

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
  configureClient(mockClientConfig);
});

// Fresh handlers for each test, so every test starts without projects.
beforeEach(async () => {
  server.use(...createMockHandlers());
  await signIn(mockUsers.signedIn, 'any password');
});

afterEach(async () => {
  await signOut();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

async function apiErrorOf(attempt: Promise<unknown>): Promise<ApiError> {
  const error = await attempt.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

const shares = async () =>
  (await fetchProjects()).map(({ name, status, engagementPercent }) => ({
    name,
    status,
    engagementPercent,
  }));

describe('templates', () => {
  it('lists Blank and Renovation in the order of the gallery', async () => {
    const templates = await fetchTemplates();
    expect(templates.map(({ id }) => id)).toEqual(['blank', 'renovation']);
    expect(templates[1]?.modules).toEqual(['workItems', 'resources', 'metrics', 'routines']);
  });
});

describe('createProject', () => {
  it('gives the first active project 100% and a later one 0%', async () => {
    const first = await createProject({ templateId: 'renovation', name: ' Bathroom ' });
    await createProject({ templateId: 'blank', name: 'English' });

    expect(first).toMatchObject({ name: 'Bathroom', templateId: 'renovation', templateVersion: 1 });
    expect(await shares()).toEqual([
      { name: 'Bathroom', status: 'ACTIVE', engagementPercent: 100 },
      { name: 'English', status: 'ACTIVE', engagementPercent: 0 },
    ]);
    expect(await fetchProject(first.id)).toEqual(first);
  });

  it('rejects an empty name as input, not as an unexpected failure', async () => {
    const error = await apiErrorOf(createProject({ templateId: 'blank', name: '  ' }));
    expect(error.errorType).toBe('ValidationFailed');
    expect(error.isUnexpected).toBe(false);
  });
});

describe('project', () => {
  it('is null for an ID the user has no project with', async () => {
    expect(await fetchProject('mock-project-404')).toBeNull();
  });
});

describe('updateProject', () => {
  it('renames a project and raises its version', async () => {
    const { id } = await createProject({ templateId: 'blank', name: 'English' });
    const renamed = await updateProject({ id, name: 'English B2' });
    expect(renamed).toMatchObject({ name: 'English B2', version: 2 });
  });

  it('changes nothing when the name stays the same after trimming, like the API', async () => {
    const created = await createProject({ templateId: 'blank', name: 'English' });
    const unchanged = await updateProject({ id: created.id, name: ' English ' });
    expect(unchanged).toEqual(created);
  });

  it('reports a missing project as NotFound, which is not unexpected', async () => {
    const error = await apiErrorOf(updateProject({ id: 'mock-project-404', name: 'Other' }));
    expect(error.errorType).toBe('NotFound');
    expect(error.isUnexpected).toBe(false);
  });
});

describe('setEngagement', () => {
  it('saves shares that sum to 100 and returns the active projects', async () => {
    const bathroom = await createProject({ templateId: 'renovation', name: 'Bathroom' });
    const english = await createProject({ templateId: 'blank', name: 'English' });

    const saved = await setEngagement([
      { projectId: bathroom.id, engagementPercent: 60 },
      { projectId: english.id, engagementPercent: 40 },
    ]);

    expect(saved.map(({ engagementPercent }) => engagementPercent)).toEqual([60, 40]);
    expect((await shares()).map(({ engagementPercent }) => engagementPercent)).toEqual([60, 40]);
  });

  it('rejects shares that do not sum to 100', async () => {
    const bathroom = await createProject({ templateId: 'renovation', name: 'Bathroom' });
    const english = await createProject({ templateId: 'blank', name: 'English' });

    const error = await apiErrorOf(
      setEngagement([
        { projectId: bathroom.id, engagementPercent: 60 },
        { projectId: english.id, engagementPercent: 30 },
      ]),
    );

    expect(error.errorType).toBe('ValidationFailed');
  });
});

describe('archiveProject', () => {
  it("gives the archived project's share to the other active projects", async () => {
    const bathroom = await createProject({ templateId: 'renovation', name: 'Bathroom' });
    const english = await createProject({ templateId: 'blank', name: 'English' });
    const leaves = await createProject({ templateId: 'blank', name: 'Leaves' });
    await setEngagement([
      { projectId: bathroom.id, engagementPercent: 60 },
      { projectId: english.id, engagementPercent: 30 },
      { projectId: leaves.id, engagementPercent: 10 },
    ]);

    const archived = await archiveProject(bathroom.id);

    expect(archived).toMatchObject({ status: 'ARCHIVED', engagementPercent: 0 });
    expect(await shares()).toEqual([
      { name: 'Bathroom', status: 'ARCHIVED', engagementPercent: 0 },
      { name: 'English', status: 'ACTIVE', engagementPercent: 75 },
      { name: 'Leaves', status: 'ACTIVE', engagementPercent: 25 },
    ]);
    // Archiving again changes nothing.
    expect(await archiveProject(bathroom.id)).toEqual(archived);
  });
});
