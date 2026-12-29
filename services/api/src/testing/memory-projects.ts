// An in-memory ProjectRepository for unit tests. It keeps the same rules as the DynamoDB one:
// projects live under their owner, and a write whose read versions or engagement revision are
// outdated fails with `Conflict` and changes nothing. Its reads are never half way through a
// write, so the check of the recorded active projects is not needed here.
// project-repository.integration.test.ts checks the real one.
import type { Project, ProjectFromTemplate } from '@talktally/domain';

import { Conflict } from '../errors';
import type { EngagementRead, ProjectRepository } from '../projects/project-repository';

export interface MemoryProjects extends ProjectRepository {
  /** Every project of every owner, oldest first. */
  readonly stored: Project[];
  /** The seed items of every created project. */
  readonly seeds: Omit<ProjectFromTemplate, 'project'>[];
}

export function memoryProjects(initial: readonly Project[] = []): MemoryProjects {
  const stored = [...initial];
  const seeds: Omit<ProjectFromTemplate, 'project'>[] = [];
  /** Engagement revision by owner; 0 for an owner whose projects are all in `initial`. */
  const revisions = new Map<string, number>();

  const find = (ownerId: string, projectId: string) =>
    stored.find((project) => project.ownerId === ownerId && project.id === projectId);

  const list = (ownerId: string) => stored.filter((project) => project.ownerId === ownerId);

  function checkUnchanged(projects: readonly Project[]): void {
    for (const read of projects) {
      if (find(read.ownerId, read.id)?.version !== read.version) throw new Conflict();
    }
  }

  /** Checks the revision and every active project of `read`, as each engagement write does. */
  function checkEngagement(read: EngagementRead): void {
    if ((revisions.get(read.ownerId) ?? 0) !== read.revision) throw new Conflict();
    checkUnchanged(read.projects.filter(({ status }) => status === 'ACTIVE'));
  }

  function apply(after: Project): void {
    stored[stored.findIndex(({ ownerId, id }) => ownerId === after.ownerId && id === after.id)] =
      after;
  }

  return {
    stored,
    seeds,
    get: (ownerId, projectId) => Promise.resolve(find(ownerId, projectId)),
    list: (ownerId) => Promise.resolve(list(ownerId)),
    engagement: (ownerId) =>
      Promise.resolve({ ownerId, revision: revisions.get(ownerId) ?? 0, projects: list(ownerId) }),
    create({ project, ...items }, read) {
      checkEngagement(read);
      stored.push(project);
      seeds.push(items);
      revisions.set(read.ownerId, read.revision + 1);
      return Promise.resolve();
    },
    save(changes) {
      checkUnchanged(changes.map(({ before }) => before));
      for (const { after } of changes) apply(after);
      return Promise.resolve();
    },
    saveEngagement(changes, read) {
      checkUnchanged(changes.map(({ before }) => before));
      checkEngagement(read);
      for (const { after } of changes) apply(after);
      revisions.set(read.ownerId, read.revision + 1);
      return Promise.resolve();
    },
  };
}
