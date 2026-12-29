// The project API of the MSW mocks: Query.templates, projects and project, and the mutations
// createProject, updateProject, archiveProject and setEngagement. The templates and the rules of
// names and shares come from packages/templates and packages/domain, as in the API, so the mock
// answers like the real resolver (services/api/src/projects/projects.ts).
import {
  engagementIssue,
  nameSchema,
  newProjectShare,
  redistributeArchivedShare,
} from '@talktally/domain';
import { findTemplate, templates } from '@talktally/templates';
import type { RequestHandler } from 'msw';
import { graphql } from 'msw/graphql';
import { HttpResponse } from 'msw/http';

import type { ChangeSignal } from '../changes';
import type { EngagementShare, Project, ProjectChanges } from '../projects';

type Respond = (sub: string) => Response;

/**
 * Handlers of the project operations on the GraphQL endpoint `graphqlUrl`. `subOf` returns the
 * caller's `sub`, or `undefined` without a valid token; `rejectUnauthorized` answers such a
 * request; `publish` sends a change signal. Projects last as long as these handlers.
 */
export function createProjectHandlers({
  graphqlUrl,
  subOf,
  rejectUnauthorized,
  appSyncError,
  publish,
}: {
  graphqlUrl: string;
  subOf: (request: Request) => string | undefined;
  rejectUnauthorized: () => Response;
  appSyncError: (errorType: string, message: string) => Response;
  publish: (signal: ChangeSignal) => void;
}): RequestHandler[] {
  const api = graphql.link(graphqlUrl);
  const projectsByOwner = new Map<string, Project[]>();
  let lastId = 0;

  const projectsOf = (sub: string): Project[] => {
    const projects = projectsByOwner.get(sub) ?? [];
    projectsByOwner.set(sub, projects);
    return projects;
  };
  const activeOf = (sub: string) => projectsOf(sub).filter(({ status }) => status === 'ACTIVE');
  const shareOf = ({ id, engagementPercent }: Project): EngagementShare => ({
    projectId: id,
    engagementPercent,
  });

  /** Replaces a stored project with its changed copy, with a new version, and signals it. */
  function save(sub: string, project: Project, changes: Partial<Project>): Project {
    const changed = {
      ...project,
      ...changes,
      updatedAt: new Date().toISOString(),
      version: project.version + 1,
    };
    const projects = projectsOf(sub);
    projects[projects.indexOf(project)] = changed;
    publish({
      ownerId: sub,
      projectId: null,
      entityType: 'PROJECT',
      entityId: project.id,
      changeKind: 'UPDATED',
    });
    return changed;
  }

  /** Answers `respond(sub)` for a signed-in caller. */
  const signedIn = (request: Request, respond: Respond) => {
    const sub = subOf(request);
    return sub === undefined ? rejectUnauthorized() : respond(sub);
  };
  const data = (value: Record<string, unknown>) => HttpResponse.json({ data: value });
  const notFound = () => appSyncError('NotFound', 'The project does not exist.');
  const invalid = (field: string) =>
    appSyncError('ValidationFailed', `The value of ${field} is not valid.`);

  return [
    api.query('Templates', ({ request }) =>
      signedIn(request, () =>
        data({
          templates: templates.map(({ id, version, name, description, modules }) => ({
            id,
            version,
            name,
            description,
            modules,
          })),
        }),
      ),
    ),
    api.query('Projects', ({ request }) =>
      signedIn(request, (sub) => data({ projects: projectsOf(sub) })),
    ),
    api.query('Project', ({ request, variables }) =>
      signedIn(request, (sub) =>
        data({ project: projectsOf(sub).find(({ id }) => id === variables.id) ?? null }),
      ),
    ),
    api.mutation('CreateProject', ({ request, variables }) =>
      signedIn(request, (sub) => {
        const { input } = variables as { input: { templateId: string; name: string } };
        const template = findTemplate(input.templateId);
        if (template === undefined) return invalid('templateId');
        const name = nameSchema.safeParse(input.name);
        if (!name.success) return invalid('name');
        lastId += 1;
        const now = new Date().toISOString();
        const project: Project = {
          id: `mock-project-${String(lastId)}`,
          name: name.data,
          status: 'ACTIVE',
          engagementPercent: newProjectShare(activeOf(sub).map(shareOf)),
          templateId: template.id,
          templateVersion: template.version,
          modules: [...template.modules],
          createdAt: now,
          updatedAt: now,
          version: 1,
        };
        projectsOf(sub).push(project);
        publish({
          ownerId: sub,
          projectId: null,
          entityType: 'PROJECT',
          entityId: project.id,
          changeKind: 'CREATED',
        });
        return data({ createProject: project });
      }),
    ),
    api.mutation('UpdateProject', ({ request, variables }) =>
      signedIn(request, (sub) => {
        const { input } = variables as { input: ProjectChanges };
        const project = projectsOf(sub).find(({ id }) => id === input.id);
        if (project === undefined) return notFound();
        if (input.name == null) return data({ updateProject: project });
        const name = nameSchema.safeParse(input.name);
        if (!name.success) return invalid('name');
        // Like the API, the same name after trimming changes nothing.
        if (name.data === project.name) return data({ updateProject: project });
        return data({ updateProject: save(sub, project, { name: name.data }) });
      }),
    ),
    api.mutation('ArchiveProject', ({ request, variables }) =>
      signedIn(request, (sub) => {
        const project = projectsOf(sub).find(({ id }) => id === variables.id);
        if (project === undefined) return notFound();
        if (project.status === 'ARCHIVED') return data({ archiveProject: project });
        const remaining = activeOf(sub).filter(({ id }) => id !== project.id);
        const shares = redistributeArchivedShare(project.engagementPercent, remaining.map(shareOf));
        remaining.forEach((other, index) => {
          const engagementPercent = shares[index]?.engagementPercent ?? other.engagementPercent;
          if (engagementPercent !== other.engagementPercent) {
            save(sub, other, { engagementPercent });
          }
        });
        const archived = save(sub, project, { status: 'ARCHIVED', engagementPercent: 0 });
        return data({ archiveProject: archived });
      }),
    ),
    api.mutation('SetEngagement', ({ request, variables }) =>
      signedIn(request, (sub) => {
        const { input } = variables as { input: EngagementShare[] };
        const ids = new Set(projectsOf(sub).map(({ id }) => id));
        if (input.some(({ projectId }) => !ids.has(projectId))) return notFound();
        const active = activeOf(sub);
        if (
          engagementIssue(
            active.map(({ id }) => id),
            input,
          )
        ) {
          return invalid('input');
        }
        const saved = active.map((project) => {
          const share = input.find(({ projectId }) => projectId === project.id);
          return share === undefined || share.engagementPercent === project.engagementPercent
            ? project
            : save(sub, project, { engagementPercent: share.engagementPercent });
        });
        return data({ setEngagement: saved });
      }),
    ),
  ];
}
