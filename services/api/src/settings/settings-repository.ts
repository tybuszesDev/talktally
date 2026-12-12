// Settings item of a user (access pattern AP14): GetItem and UpdateItem USER#<sub> / SETTINGS.
import { settingsWithDefaults, type UserSettings } from '@talktally/domain';
import { GetCommand, UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

import { settingsSortKey, userPartition } from '../keys';
import { parseStoredSettings, settingsSchemaVersion } from './stored-settings';

/**
 * Changes to the settings the user has set: a value sets the field, `null` removes it so that
 * the default applies again, and a field left out stays as it is.
 */
interface SettingsChanges {
  readonly timeZone?: string | null;
  readonly dictationLanguage?: string | null;
}

export interface SettingsRepository {
  /** The user's settings, with the defaults for everything the user never set. */
  get(userId: string): Promise<UserSettings>;
  /** Saves the changes and returns the user's settings after them, with the defaults. */
  update(userId: string, changes: SettingsChanges): Promise<UserSettings>;
}

/** The UpdateItem expression for the changes; attribute names come from code, never input. */
function updateExpression(userId: string, changes: SettingsChanges) {
  const names: Record<string, string> = {
    '#schemaVersion': 'schemaVersion',
    '#ownerId': 'ownerId',
    '#entityType': 'entityType',
    '#entityId': 'entityId',
  };
  // The signal attributes let the change stream tell clients what changed without reading the
  // settings themselves (ADR-0018). The settings item is the one entity of its type per user.
  const values: Record<string, unknown> = {
    ':schemaVersion': settingsSchemaVersion,
    ':ownerId': userId,
    ':entityType': 'SETTINGS',
    ':entityId': userId,
  };
  const set = [
    '#schemaVersion = :schemaVersion',
    '#ownerId = :ownerId',
    '#entityType = :entityType',
    '#entityId = :entityId',
  ];
  const remove: string[] = [];
  for (const [field, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    names[`#${field}`] = field;
    if (value === null) {
      remove.push(`#${field}`);
    } else {
      values[`:${field}`] = value;
      set.push(`#${field} = :${field}`);
    }
  }
  return {
    UpdateExpression: `SET ${set.join(', ')}${remove.length > 0 ? ` REMOVE ${remove.join(', ')}` : ''}`,
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
  };
}

export function createSettingsRepository({
  documentClient,
  tableName,
}: {
  documentClient: DynamoDBDocumentClient;
  tableName: string;
}): SettingsRepository {
  return {
    async get(userId) {
      const { Item } = await documentClient.send(
        new GetCommand({
          TableName: tableName,
          Key: { PK: userPartition(userId), SK: settingsSortKey },
          // A client that has just saved its settings reads them back at once.
          ConsistentRead: true,
        }),
      );
      return settingsWithDefaults(Item === undefined ? {} : parseStoredSettings(Item));
    },

    async update(userId, changes) {
      const { Attributes } = await documentClient.send(
        new UpdateCommand({
          TableName: tableName,
          Key: { PK: userPartition(userId), SK: settingsSortKey },
          ...updateExpression(userId, changes),
          // An item of another schema version is never overwritten with this version's shape
          // (ADR-0020); the update fails, and the code that knows both versions migrates it.
          ConditionExpression:
            'attribute_not_exists(#schemaVersion) OR #schemaVersion = :schemaVersion',
          ReturnValues: 'ALL_NEW',
        }),
      );
      return settingsWithDefaults(parseStoredSettings(Attributes));
    },
  };
}
