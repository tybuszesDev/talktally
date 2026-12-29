// Entry items (docs/DOMAIN.md, "Entry and change set") and the usage counters they add to
// (AP13). A new voice entry is stored in one TransactWriteItems call with a check that its
// project is still active and the update of the owner's usage of the day, so an entry is never
// stored without being counted, nor counted without being stored.
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { TransactWriteCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { Entry } from '@talktally/domain';

import { Conflict, QuotaExceeded, StoredItemError } from '../errors';
import { projectSortKey, userPartition } from '../keys';
import { entryItem, usageExpiresAt, usageKey, usageSchemaVersion } from './stored-entry';

interface NewUpload {
  /** A new voice entry in status UPLOADING. */
  readonly entry: Entry;
  /** The local date `YYYY-MM-DD` of the usage item, "today" in the owner's time zone. */
  readonly usageDate: string;
  /** The owner's daily dictation limit in seconds (their `dictationSecondsPerDay`). */
  readonly dictationSecondsPerDay: number;
}

export interface EntryRepository {
  /**
   * Stores a new voice entry and adds it to the `entries` of the owner's usage of `usageDate`.
   * Fails, storing nothing, with `QuotaExceeded` while the `dictationSeconds` of that date have
   * reached the limit, and with `Conflict` if the project is no longer an active project of the
   * owner.
   */
  createUpload(upload: NewUpload): Promise<void>;
}

// The parts of the transaction, in this order; the cancellation reasons come in the same order.
const projectPart = 0;
const usagePart = 2;

export function createEntryRepository({
  documentClient,
  tableName,
}: {
  documentClient: DynamoDBDocumentClient;
  tableName: string;
}): EntryRepository {
  return {
    async createUpload({ entry, usageDate, dictationSecondsPerDay }) {
      try {
        await documentClient.send(
          new TransactWriteCommand({
            TransactItems: [
              {
                ConditionCheck: {
                  TableName: tableName,
                  Key: { PK: userPartition(entry.ownerId), SK: projectSortKey(entry.projectId) },
                  ConditionExpression: 'attribute_exists(PK) AND #status = :active',
                  ExpressionAttributeNames: { '#status': 'status' },
                  ExpressionAttributeValues: { ':active': 'ACTIVE' },
                },
              },
              {
                Put: {
                  TableName: tableName,
                  Item: entryItem(entry),
                  // A new ID never exists; the condition keeps a repeated ID from replacing an entry.
                  ConditionExpression: 'attribute_not_exists(PK)',
                },
              },
              {
                Update: {
                  TableName: tableName,
                  Key: usageKey(entry.ownerId, usageDate),
                  // ADD creates a missing counter at 0 before adding (ADD in UpdateExpression:
                  // https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.UpdateExpressions.html).
                  UpdateExpression:
                    'SET #schemaVersion = :schemaVersion, #date = :date, #expiresAt = if_not_exists(#expiresAt, :expiresAt) ADD #entries :one',
                  // The early rejection of ADR-0031: the pipeline reserves the measured duration
                  // later (F-42), so this only refuses uploads once the day's time is used up. An
                  // item of another schema version is never overwritten (ADR-0020).
                  ConditionExpression:
                    '(attribute_not_exists(#dictationSeconds) OR #dictationSeconds < :limit) AND (attribute_not_exists(#schemaVersion) OR #schemaVersion = :schemaVersion)',
                  ExpressionAttributeNames: {
                    '#schemaVersion': 'schemaVersion',
                    '#date': 'date',
                    '#expiresAt': 'expiresAt',
                    '#entries': 'entries',
                    '#dictationSeconds': 'dictationSeconds',
                  },
                  ExpressionAttributeValues: {
                    ':schemaVersion': usageSchemaVersion,
                    ':date': usageDate,
                    ':expiresAt': usageExpiresAt(usageDate),
                    ':one': 1,
                    ':limit': dictationSecondsPerDay,
                  },
                  // Tells a used-up day from an item of another schema version.
                  ReturnValuesOnConditionCheckFailure: 'ALL_OLD',
                },
              },
            ],
          }),
        );
      } catch (error) {
        throw failureOf(error);
      }
    },
  };
}

/** The error of a cancelled transaction, by the part whose condition failed. */
function failureOf(error: unknown): unknown {
  if (!(error instanceof TransactionCanceledException)) return error;
  const reasons = error.CancellationReasons ?? [];
  const usage = reasons[usagePart];
  if (usage?.Code === 'ConditionalCheckFailed') {
    const schemaVersion = usage.Item?.schemaVersion;
    if (schemaVersion !== undefined && schemaVersion.N !== String(usageSchemaVersion)) {
      return new StoredItemError('USAGE', [{ path: 'schemaVersion', code: 'invalid_value' }]);
    }
    return new QuotaExceeded('dictationSecondsPerDay');
  }
  // The project was archived meanwhile, or another request is writing one of the items: the
  // client reloads and tries again.
  if (
    reasons[projectPart]?.Code === 'ConditionalCheckFailed' ||
    reasons.some(({ Code }) => Code === 'TransactionConflict')
  ) {
    return new Conflict();
  }
  return error;
}
