// Settings item of a user (access pattern AP14): GetItem USER#<sub> / SETTINGS.
import { settingsWithDefaults, type UserSettings } from '@talktally/domain';
import { GetCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

import { settingsSortKey, userPartition } from '../keys';
import { parseStoredSettings } from './stored-settings';

export interface SettingsRepository {
  /** The user's settings, with the defaults for everything the user never set. */
  get(userId: string): Promise<UserSettings>;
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
  };
}
