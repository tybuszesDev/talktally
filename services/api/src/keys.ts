// Keys of the single table (docs/DOMAIN.md, "DynamoDB key design").

/** Partition of everything a user owns directly: settings, usage, projects, plan items. */
export function userPartition(userId: string): string {
  return `USER#${userId}`;
}

export const settingsSortKey = 'SETTINGS';
