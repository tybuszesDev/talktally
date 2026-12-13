// A table on DynamoDB Local for the integration tests (ADR-0011), with the key schema of
// infra/terraform/envs/dev/data.tf. Run `pnpm dynamodb:start` first; CI provides a service
// container. DYNAMODB_ENDPOINT overrides the default http://localhost:8000.
import { randomUUID } from 'node:crypto';

import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

export interface LocalTable {
  documentClient: DynamoDBDocumentClient;
  tableName: string;
  create(): Promise<void>;
  /** Deletes the table and closes the client. */
  destroy(): Promise<void>;
}

/** A new table with a random name, so test files never share data. */
export function localTable(): LocalTable {
  const client = new DynamoDBClient({
    endpoint: process.env.DYNAMODB_ENDPOINT ?? 'http://localhost:8000',
    region: 'eu-central-1',
    // DynamoDB Local accepts any credentials; fixed ones keep the tests away from real AWS.
    credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
  });
  const tableName = `talktally-test-${randomUUID()}`;
  return {
    documentClient: DynamoDBDocumentClient.from(client),
    tableName,
    async create() {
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
    },
    async destroy() {
      await client.send(new DeleteTableCommand({ TableName: tableName }));
      client.destroy();
    },
  };
}
