// How the project repository reports a cancelled transaction. DynamoDB Local cannot hold a
// transaction in progress on purpose, so these cases use a stubbed client; the integration tests
// check the conditions on a real table.
import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { describe, expect, it, vi } from 'vitest';

import { Conflict } from '../errors';
import { project } from '../testing/builders';
import { createProjectRepository } from './project-repository';

function repositoryFailingWith(error: Error) {
  const documentClient = DynamoDBDocumentClient.from(
    new DynamoDBClient({
      region: 'eu-central-1',
      credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    }),
  );
  vi.spyOn(documentClient, 'send').mockRejectedValue(error);
  return createProjectRepository({ documentClient, tableName: 'talktally-test-main' });
}

function cancelled(...codes: string[]) {
  return new TransactionCanceledException({
    message: 'Transaction cancelled',
    $metadata: {},
    CancellationReasons: codes.map((Code) => ({ Code })),
  });
}

const rename = () => {
  const before = project();
  return [{ before, after: { ...before, name: 'Kitchen', version: 2 } }];
};

describe('project repository errors', () => {
  it.each(['ConditionalCheckFailed', 'TransactionConflict'])(
    'gives Conflict when DynamoDB cancels the transaction with %s',
    async (code) => {
      const repository = repositoryFailingWith(cancelled('None', code));

      await expect(repository.save(rename())).rejects.toThrow(Conflict);
    },
  );

  it('passes on any other cancellation', async () => {
    const error = cancelled('ValidationError');
    const repository = repositoryFailingWith(error);

    await expect(repository.save(rename())).rejects.toBe(error);
  });
});
