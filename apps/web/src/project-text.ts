// How the project screens describe projects (DESIGN, "Writing").
import { ApiError, type Project, type ProjectModule } from '@talktally/client';
import { projectModules } from '@talktally/domain';

import { projectSaveFailedMessage } from './messages';

export const moduleNames: Record<ProjectModule, string> = {
  workItems: 'Work items',
  resources: 'Resources',
  metrics: 'Metrics',
  routines: 'Routines',
};

/** The enabled modules in the order the screens show them, whatever order they were stored in. */
export function orderedModules(modules: readonly ProjectModule[]): ProjectModule[] {
  return projectModules.filter((module) => modules.includes(module));
}

/** The share of a project in a few words: `60%`, `0% · Paused` or `Archived`. */
export function shareText({ status, engagementPercent }: Project): string {
  if (status === 'ARCHIVED') return 'Archived';
  return engagementPercent === 0 ? '0% · Paused' : `${String(engagementPercent)}%`;
}

/** Why a change of projects failed, and what the user can do next. */
export function saveFailedMessage(error: Error): string {
  if (!(error instanceof ApiError)) return projectSaveFailedMessage.other;
  if (error.isUnauthorized) return projectSaveFailedMessage.session;
  switch (error.errorType) {
    case 'ValidationFailed':
      return projectSaveFailedMessage.name;
    case 'Conflict':
    case 'NotFound':
      return projectSaveFailedMessage.changed;
    default:
      return projectSaveFailedMessage.other;
  }
}
