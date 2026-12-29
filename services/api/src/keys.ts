// Keys of the single table (docs/DOMAIN.md, "DynamoDB key design").

/** Partition of everything a user owns directly: settings, usage, projects, plan items. */
export function userPartition(userId: string): string {
  return `USER#${userId}`;
}

export const settingsSortKey = 'SETTINGS';

/** Sort key of the user's usage of one local date `YYYY-MM-DD` (access pattern AP13). */
export function usageSortKey(date: string): string {
  return `USAGE#${date}`;
}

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

/** Sort key of an entry in its project's partition (access patterns AP7 and AP8). */
export function entrySortKey(entryId: string): string {
  return `ENTRY#${entryId}`;
}

// Object keys of the audio bucket (ADR-0031). Clients may write only the upload key that a
// presigned POST names; the pipeline copies the upload to the recording key.

/** Where a client uploads the recording of an entry. */
export function uploadKey(userId: string, entryId: string, extension: string): string {
  return `uploads/${userId}/${entryId}.${extension}`;
}

/** Where the pipeline keeps the recording of an entry for transcription and playback. */
export function recordingKey(userId: string, entryId: string, extension: string): string {
  return `users/${userId}/entries/${entryId}.${extension}`;
}
