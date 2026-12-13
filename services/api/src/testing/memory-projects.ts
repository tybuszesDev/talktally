// An in-memory ProjectRepository for unit tests. It keeps the same rules as the DynamoDB one:
// projects live under their owner, and a write whose read versions are outdated fails with
// `Conflict` and changes nothing. project-repository.integration.test.ts checks the real one.
import type { Project, ProjectFromTemplate } from '@talktally/domain';

import { Conflict } from '../errors';
import type { ProjectRepository } from '../projects/project-repository';

export interface MemoryProjects extends ProjectRepository {
  /** Every project of every owner, oldest first. */
  readonly stored: Project[];
  /** The seed items of every created project. */
  readonly seeds: Omit<ProjectFromTemplate, 'project'>[];
}

export function memoryProjects(initial: readonly Project[] = []): MemoryProjects {
  const stored = [...initial];
  const seeds: Omit<ProjectFromTemplate, 'project'>[] = [];

  const find = (ownerId: string, projectId: string) =>
    stored.find((project) => project.ownerId === ownerId && project.id === projectId);

  function checkUnchanged(projects: readonly Project[]): void {
    for (const read of projects) {
      if (find(read.ownerId, read.id)?.version !== read.version) throw new Conflict();
    }
  }

  return {
    stored,
    seeds,
    get: (ownerId, projectId) => Promise.resolve(find(ownerId, projectId)),
    list: (ownerId) => Promise.resolve(stored.filter((project) => project.ownerId === ownerId)),
    create({ project, ...items }, unchanged) {
      checkUnchanged(unchanged);
      stored.push(project);
      seeds.push(items);
      return Promise.resolve();
    },
    save(changes, unchanged) {
      checkUnchanged([...changes.map(({ before }) => before), ...unchanged]);
      for (const { after } of changes) {
        stored[stored.findIndex(({ id }) => id === after.id)] = after;
      }
      return Promise.resolve();
    },
  };
}
