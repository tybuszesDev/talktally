// Projects, their templates and engagement shares (docs/DOMAIN.md, "Project", "Template" and
// "Daily plan allocation"): Query.templates, Query.projects and Query.project, and the mutations
// createProject, updateProject, archiveProject and setEngagement.
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { request } from './api';
import { sessionGeneration } from './auth';
import { graphql } from './generated';
import type {
  EngagementInput,
  ProjectFieldsFragment,
  TemplatesQuery,
  UpdateProjectInput,
} from './generated/graphql';

export type Project = ProjectFieldsFragment;
export type Template = TemplatesQuery['templates'][number];
export type ProjectModule = Project['modules'][number];
export type EngagementShare = EngagementInput;
export type ProjectChanges = UpdateProjectInput;

graphql(`
  fragment ProjectFields on Project {
    id
    name
    status
    engagementPercent
    templateId
    templateVersion
    modules
    createdAt
    updatedAt
    version
  }
`);

const templatesQuery = graphql(`
  query Templates {
    templates {
      id
      version
      name
      description
      modules
    }
  }
`);

const projectsQuery = graphql(`
  query Projects {
    projects {
      ...ProjectFields
    }
  }
`);

const projectQuery = graphql(`
  query Project($id: ID!) {
    project(id: $id) {
      ...ProjectFields
    }
  }
`);

const createProjectMutation = graphql(`
  mutation CreateProject($input: CreateProjectInput!) {
    createProject(input: $input) {
      ...ProjectFields
    }
  }
`);

const updateProjectMutation = graphql(`
  mutation UpdateProject($input: UpdateProjectInput!) {
    updateProject(input: $input) {
      ...ProjectFields
    }
  }
`);

const archiveProjectMutation = graphql(`
  mutation ArchiveProject($id: ID!) {
    archiveProject(id: $id) {
      ...ProjectFields
    }
  }
`);

const setEngagementMutation = graphql(`
  mutation SetEngagement($input: [EngagementInput!]!) {
    setEngagement(input: $input) {
      ...ProjectFields
    }
  }
`);

export async function fetchTemplates(): Promise<Template[]> {
  return (await request(templatesQuery)).templates;
}

/** All of the user's projects, active and archived, oldest first. */
export async function fetchProjects(): Promise<Project[]> {
  return (await request(projectsQuery)).projects;
}

/** One project, or `null` if the user has no project with this ID. */
export async function fetchProject(id: string): Promise<Project | null> {
  return (await request(projectQuery, { id })).project ?? null;
}

/** The templates do not change while the app runs: a new version comes with a deployment. */
function templatesQueryOptions() {
  return queryOptions({ queryKey: ['templates'], queryFn: fetchTemplates, staleTime: Infinity });
}

/** The key of every project query: the list and each single project start with it. */
export const projectsQueryKey = ['projects'] as const;

function projectsQueryOptions() {
  return queryOptions({ queryKey: projectsQueryKey, queryFn: fetchProjects });
}

function projectQueryOptions(id: string) {
  return queryOptions({
    queryKey: [...projectsQueryKey, id],
    queryFn: () => fetchProject(id),
  });
}

export function useTemplates() {
  return useQuery(templatesQueryOptions());
}

export function useProjects() {
  return useQuery(projectsQueryOptions());
}

export function useProject(id: string) {
  return useQuery(projectQueryOptions(id));
}

/**
 * A mutation of projects. The returned project is cached at once, unless the user has signed out
 * meanwhile. Afterwards every project query is refetched, also after a failure: a change of one
 * project can change the shares of the others, and a rejected change (`Conflict`, `NotFound`,
 * `ValidationFailed`) means the cached projects are outdated. The callbacks of `useMutation` run,
 * and are awaited, before those passed to `mutate`, so a page that restores its form in `onError`
 * already sees the refetched projects.
 * https://tanstack.com/query/v5/docs/framework/react/guides/mutations
 */
function useProjectMutation<TInput, TResult extends Project | readonly Project[]>(
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    // One project change at a time, in the order they were made.
    scope: { id: 'projects' },
    onMutate: () => sessionGeneration(),
    onSuccess: (result, _input, startedIn) => {
      // A result that arrives after a sign-out belongs to the previous user.
      if (startedIn !== sessionGeneration()) return;
      for (const project of [result].flat()) {
        queryClient.setQueryData(projectQueryOptions(project.id).queryKey, project);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: projectsQueryKey }),
  });
}

/** Creates a project from a template; the first active project gets 100%, a later one 0%. */
export async function createProject(input: { templateId: string; name: string }) {
  return (await request(createProjectMutation, { input })).createProject;
}

export async function updateProject(input: ProjectChanges) {
  return (await request(updateProjectMutation, { input })).updateProject;
}

/** Archives a project; its share goes to the other active projects. */
export async function archiveProject(id: string) {
  return (await request(archiveProjectMutation, { id })).archiveProject;
}

/** Sets the shares of all active projects at once; they must sum to 100. */
export async function setEngagement(shares: readonly EngagementShare[]) {
  return (await request(setEngagementMutation, { input: [...shares] })).setEngagement;
}

export function useCreateProject() {
  return useProjectMutation(createProject);
}

export function useUpdateProject() {
  return useProjectMutation(updateProject);
}

export function useArchiveProject() {
  return useProjectMutation(archiveProject);
}

export function useSetEngagement() {
  return useProjectMutation(setEngagement);
}
