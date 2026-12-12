// Settings repository against DynamoDB Local (ADR-0011): the key design and the version-aware
// parsing on a real table. Run `pnpm dynamodb:start` first; CI provides a service container.
import { randomUUID } from 'node:crypto';

import { defaultSettings } from '@talktally/domain';
import {
  ConditionalCheckFailedException,
  CreateTableCommand,
  DeleteTableCommand,
  DynamoDBClient,
} from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { StoredItemError } from '../errors';
import { storedSettingsItem, userId } from '../testing/builders';
import { createSettingsRepository } from './settings-repository';

const client = new DynamoDBClient({
  endpoint: process.env.DYNAMODB_ENDPOINT ?? 'http://localhost:8000',
  region: 'eu-central-1',
  // DynamoDB Local accepts any credentials; fixed ones keep the tests away from real AWS.
  credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
});
const documentClient = DynamoDBDocumentClient.from(client);
const tableName = `talktally-test-${randomUUID()}`;
const repository = createSettingsRepository({ documentClient, tableName });

beforeAll(async () => {
  // The key schema of infra/terraform/envs/dev/data.tf.
  await client.send(
    new CreateTableCommand({
      TableName: tableName,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [
        { AttributeName: 'PK', AttributeType: 'S' },
        { AttributeName: 'SK', AttributeType: 'S' },
        { AttributeName: 'GSI1PK', AttributeType: 'S' },
        { AttributeName: 'GSI1SK', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'PK', KeyType: 'HASH' },
        { AttributeName: 'SK', KeyType: 'RANGE' },
      ],
      GlobalSecondaryIndexes: [
        {
          IndexName: 'GSI1',
          KeySchema: [
            { AttributeName: 'GSI1PK', KeyType: 'HASH' },
            { AttributeName: 'GSI1SK', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
    }),
  );
});

afterAll(async () => {
  await client.send(new DeleteTableCommand({ TableName: tableName }));
  client.destroy();
});

async function store(item: Record<string, unknown>): Promise<void> {
  await documentClient.send(new PutCommand({ TableName: tableName, Item: item }));
}

describe('settings repository on DynamoDB Local', () => {
  it('returns the defaults for a user who never saved settings', async () => {
    await expect(repository.get(randomUUID())).resolves.toEqual(defaultSettings);
  });

  it('returns the stored fields and the defaults for the others', async () => {
    const owner = randomUUID();
    await store(
      storedSettingsItem(owner, {
        autoApplyThreshold: 0.7,
        dailyCapacity: { defaultMinutes: 360 },
        activeProjectId: 'project-1',
      }),
    );

    await expect(repository.get(owner)).resolves.toEqual({
      ...defaultSettings,
      autoApplyThreshold: 0.7,
      dailyCapacity: { defaultMinutes: 360, weekdayOverrides: [] },
      activeProjectId: 'project-1',
    });
  });

  it("never returns another user's settings", async () => {
    await store(storedSettingsItem(userId, { timeZone: 'Europe/London' }));

    await expect(repository.get(randomUUID())).resolves.toEqual(defaultSettings);
  });

  it('fails on an item of an unknown schema version instead of guessing its shape', async () => {
    const owner = randomUUID();
    await store({ ...storedSettingsItem(owner), schemaVersion: 2 });

    await expect(repository.get(owner)).rejects.toThrow(StoredItemError);
  });
});

describe('settings update on DynamoDB Local', () => {
  async function storedItem(owner: string): Promise<Record<string, unknown> | undefined> {
    const { Item } = await documentClient.send(
      new GetCommand({ TableName: tableName, Key: { PK: `USER#${owner}`, SK: 'SETTINGS' } }),
    );
    return Item;
  }

  it('creates the item on the first change, with the signal attributes of the stream', async () => {
    const owner = randomUUID();

    const settings = await repository.update(owner, { timeZone: 'Europe/London' });

    expect(settings).toEqual({ ...defaultSettings, timeZone: 'Europe/London' });
    expect(await storedItem(owner)).toEqual({
      PK: `USER#${owner}`,
      SK: 'SETTINGS',
      schemaVersion: 1,
      ownerId: owner,
      entityType: 'SETTINGS',
      entityId: owner,
      timeZone: 'Europe/London',
    });
  });

  it('sets the given fields, removes the null ones and keeps the omitted ones', async () => {
    const owner = randomUUID();
    await store(
      storedSettingsItem(owner, {
        timeZone: 'Europe/London',
        dictationLanguage: 'en-US',
        autoApplyThreshold: 0.7,
      }),
    );

    const settings = await repository.update(owner, {
      timeZone: null,
      dictationLanguage: 'pl-PL',
    });

    expect(settings).toEqual({
      ...defaultSettings,
      dictationLanguage: 'pl-PL',
      autoApplyThreshold: 0.7,
    });
    expect(await storedItem(owner)).not.toHaveProperty('timeZone');
  });

  it("never changes another user's settings", async () => {
    const owner = randomUUID();
    const other = randomUUID();
    await store(storedSettingsItem(other, { timeZone: 'Asia/Tokyo' }));

    await repository.update(owner, { timeZone: 'Europe/London' });

    await expect(repository.get(other)).resolves.toMatchObject({ timeZone: 'Asia/Tokyo' });
  });

  it('refuses to overwrite an item of another schema version (ADR-0020)', async () => {
    const owner = randomUUID();
    await store({ ...storedSettingsItem(owner), schemaVersion: 2 });

    await expect(repository.update(owner, { timeZone: 'Europe/London' })).rejects.toThrow(
      ConditionalCheckFailedException,
    );
  });
});
