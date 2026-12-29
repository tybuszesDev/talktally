// Projects and their engagement shares (docs/DOMAIN.md, "Project" and "Daily plan allocation"):
// Query.templates, Query.projects, Query.project, Mutation.createProject, updateProject,
// archiveProject and setEngagement. Ownership is in the key: a project of another user is never
// read, so its ID gives `NotFound` like an ID that does not exist.
import {
  engagementIssue,
  instantiateTemplate,
  nameSchema,
  newProjectShare,
  projectStatuses,
  redistributeArchivedShare,
  type EngagementIssue,
  type Project,
  type Template,
} from '@talktally/domain';
import type {
  Project as GraphQLProject,
  Template as GraphQLTemplate,
} from '@talktally/graphql-schema';
import { findTemplate, templates } from '@talktally/templates';
import type { AppSyncIdentity } from 'aws-lambda';
import { z } from 'zod';

import { NotFound, ValidationFailed } from '../errors';
import { callerId } from '../me';
import type { EngagementRead, ProjectChange, ProjectRepository } from './project-repository';

export interface ProjectDependencies {
  projects: ProjectRepository;
  /** The current time as a UTC ISO 8601 timestamp. */
  now: () => string;
  /** A new ULID. */
  newId: () => string;
}

// AppSync has already checked the arguments against the schema; these parses give them a type,
// and a mismatch means the schema and this code differ.
const listArguments = z.object({ status: z.enum(projectStatuses).nullable().optional() });
const idArgument = z.object({ id: z.string() });
const createArguments = z.object({ input: z.object({ templateId: z.string(), name: z.string() }) });
const updateArguments = z.object({
  input: z.object({ id: z.string(), name: z.string().nullable().optional() }),
});
const engagementArguments = z.object({
  input: z.array(z.object({ projectId: z.string(), engagementPercent: z.number() })),
});

function toGraphQLTemplate(template: Template): GraphQLTemplate {
  return {
    id: template.id,
    version: template.version,
    name: template.name,
    description: template.description,
    modules: [...template.modules],
  };
}

function toGraphQLProject(project: Project): GraphQLProject {
  return {
    id: project.id,
    name: project.name,
    status: project.status,
    engagementPercent: project.engagementPercent,
    templateId: project.templateId,
    templateVersion: project.templateVersion,
    modules: [...project.modules],
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    version: project.version,
  };
}

/** A project name: one trimmed line of 1 to 200 characters (`nameSchema`). */
function validName(name: string): string {
  const result = nameSchema.safeParse(name);
  if (!result.success) throw new ValidationFailed('name');
  return result.data;
}

const isActive = (project: Project) => project.status === 'ACTIVE';

const shareOf = ({ id, engagementPercent }: Project) => ({ projectId: id, engagementPercent });

/** The input field each engagement issue is about. */
const issueField: Record<EngagementIssue, string> = {
  DUPLICATE_PROJECT: 'projectId',
  INACTIVE_PROJECT: 'projectId',
  MISSING_PROJECT: 'projectId',
  PERCENT_OUT_OF_RANGE: 'engagementPercent',
  TOTAL_NOT_100: 'engagementPercent',
};

export function createProjectResolvers({ projects, now, newId }: ProjectDependencies) {
  /** The project with its fields changed and its version raised. */
  function changed(before: Project, fields: Partial<Project>, at: string): ProjectChange {
    return { before, after: { ...before, ...fields, updatedAt: at, version: before.version + 1 } };
  }

  /**
   * Sets new shares of the active projects in one transaction. The repository also checks the
   * projects whose share stays the same and the engagement revision, so the shares still sum to
   * 100 when the write succeeds. It writes even when no share changes: a Query can return a mix
   * of two writes, and only the checks tell such a read from the stored shares.
   */
  async function saveShares(
    read: EngagementRead,
    active: readonly Project[],
    shareOf: (project: Project) => number,
    extra: readonly ProjectChange[] = [],
  ): Promise<ProjectChange[]> {
    const at = now();
    const changes: ProjectChange[] = [...extra];
    for (const project of active) {
      const engagementPercent = shareOf(project);
      if (engagementPercent !== project.engagementPercent) {
        changes.push(changed(project, { engagementPercent }, at));
      }
    }
    await projects.saveEngagement(changes, read);
    return changes;
  }

  return {
    templates(): GraphQLTemplate[] {
      return templates.map(toGraphQLTemplate);
    },

    async list(identity: AppSyncIdentity, args: unknown): Promise<GraphQLProject[]> {
      const ownerId = callerId(identity);
      const { status } = listArguments.parse(args);
      const all = await projects.list(ownerId);
      return all
        .filter((project) => status == null || project.status === status)
        .map(toGraphQLProject);
    },

    async get(identity: AppSyncIdentity, args: unknown): Promise<GraphQLProject | null> {
      const ownerId = callerId(identity);
      const { id } = idArgument.parse(args);
      const project = await projects.get(ownerId, id);
      return project === undefined ? null : toGraphQLProject(project);
    },

    async create(identity: AppSyncIdentity, args: unknown): Promise<GraphQLProject> {
      const ownerId = callerId(identity);
      const { input } = createArguments.parse(args);
      const template = findTemplate(input.templateId);
      if (template === undefined) throw new ValidationFailed('templateId');
      const name = validName(input.name);
      const read = await projects.engagement(ownerId);
      const active = read.projects.filter(isActive);
      const created = instantiateTemplate({
        template,
        projectId: newId(),
        ownerId,
        name,
        now: now(),
        newId,
      });
      // The first active project gets the whole capacity. The write checks the engagement
      // revision and the active projects, so the share stays right if another request creates,
      // archives or changes a project meanwhile.
      const engagementPercent = newProjectShare(active.map(shareOf));
      const project = { ...created.project, engagementPercent };
      await projects.create({ ...created, project }, read);
      return toGraphQLProject(project);
    },

    async update(identity: AppSyncIdentity, args: unknown): Promise<GraphQLProject> {
      const ownerId = callerId(identity);
      const { input } = updateArguments.parse(args);
      const name = input.name == null ? undefined : validName(input.name);
      const before = await projects.get(ownerId, input.id);
      if (before === undefined) throw new NotFound('project');
      if (name === undefined || name === before.name) return toGraphQLProject(before);
      const change = changed(before, { name }, now());
      await projects.save([change]);
      return toGraphQLProject(change.after);
    },

    async archive(identity: AppSyncIdentity, args: unknown): Promise<GraphQLProject> {
      const ownerId = callerId(identity);
      const { id } = idArgument.parse(args);
      const read = await projects.engagement(ownerId);
      const target = read.projects.find((project) => project.id === id);
      if (target === undefined) throw new NotFound('project');
      // Archiving again changes nothing, so a repeated request is harmless.
      if (!isActive(target)) return toGraphQLProject(target);
      const remaining = read.projects.filter((project) => isActive(project) && project.id !== id);
      const shares = new Map(
        redistributeArchivedShare(target.engagementPercent, remaining.map(shareOf)).map((share) => [
          share.projectId,
          share.engagementPercent,
        ]),
      );
      const archived = changed(target, { status: 'ARCHIVED', engagementPercent: 0 }, now());
      await saveShares(
        read,
        remaining,
        (project) => shares.get(project.id) ?? project.engagementPercent,
        [archived],
      );
      return toGraphQLProject(archived.after);
    },

    async setEngagement(identity: AppSyncIdentity, args: unknown): Promise<GraphQLProject[]> {
      const ownerId = callerId(identity);
      const { input } = engagementArguments.parse(args);
      const read = await projects.engagement(ownerId);
      const owned = new Set(read.projects.map((project) => project.id));
      if (input.some(({ projectId }) => !owned.has(projectId))) throw new NotFound('project');
      const active = read.projects.filter(isActive);
      const issue = engagementIssue(
        active.map((project) => project.id),
        input,
      );
      if (issue !== undefined) throw new ValidationFailed(issueField[issue]);
      const shares = new Map(input.map((share) => [share.projectId, share.engagementPercent]));
      const changes = await saveShares(
        read,
        active,
        (project) => shares.get(project.id) ?? project.engagementPercent,
      );
      const saved = new Map(changes.map(({ after }) => [after.id, after]));
      return active.map((project) => toGraphQLProject(saved.get(project.id) ?? project));
    },
  };
}
