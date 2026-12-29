// Keys of the single table (docs/DOMAIN.md, "DynamoDB key design").

/** Partition of everything a user owns directly: settings, usage, projects, plan items. */
export function userPartition(userId: string): string {
  return `USER#${userId}`;
}

export const settingsSortKey = 'SETTINGS';

/** The user's engagement revision, which every change of the shares checks and raises. */
export const engagementSortKey = 'ENGAGEMENT';

/** Sort key prefix of the projects in the user's partition (access pattern AP1). */
export const projectSortKeyPrefix = 'PROJECT#';

export function projectSortKey(projectId: string): string {
  return `${projectSortKeyPrefix}${projectId}`;
}

/** Partition of the items below a project: work items, resources, metrics, routines, entries. */
export function projectPartition(projectId: string): string {
  return `PROJECT#${projectId}`;
}

export function resourceSortKey(resourceId: string): string {
  return `RES#${resourceId}`;
}

export function metricSortKey(metricId: string): string {
  return `MET#${metricId}`;
}

export function routineSortKey(routineId: string): string {
  return `ROUT#${routineId}`;
}
