// Entry point of the resolver Lambda: wires the AWS clients to the handler in app.ts. The
// clients are created once per Lambda instance and reused by every invocation.
import { Logger } from '@aws-lambda-powertools/logger';
import { SSMProvider } from '@aws-lambda-powertools/parameters/ssm';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { S3Client } from '@aws-sdk/client-s3';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { Context } from 'aws-lambda';
import { ulid } from 'ulid';

import { createHandler } from './app';
import { createParameterStoreClientVersion } from './client-version';
import { readConfig } from './config';
import { createEntryRepository } from './entries/entry-repository';
import { createUploadForms } from './entries/upload-forms';
import { createProjectRepository } from './projects/project-repository';
import { createSettingsRepository } from './settings/settings-repository';

// Service name and log level come from POWERTOOLS_SERVICE_NAME and POWERTOOLS_LOG_LEVEL. The
// event is never logged: it holds the arguments, which are user content (ADR-0015).
const logger = new Logger();
const config = readConfig(process.env);
const parameters = new SSMProvider();
const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient());
// The region and the role's credentials come from the Lambda environment.
const s3Client = new S3Client();

const resolve = createHandler({
  log: logger,
  settings: createSettingsRepository({ documentClient, tableName: config.tableName }),
  projects: createProjectRepository({ documentClient, tableName: config.tableName }),
  entries: createEntryRepository({ documentClient, tableName: config.tableName }),
  uploadForms: createUploadForms({ s3Client, bucket: config.audioBucket }),
  demoQuotas: config.demoQuotas,
  now: () => new Date().toISOString(),
  newId: () => ulid(),
  clientVersion: createParameterStoreClientVersion({
    parameters: { get: (name, options) => parameters.get(name, options) },
    parameterName: config.minimumClientVersionParameter,
  }),
});

export async function handler(event: unknown, context: Context): Promise<unknown> {
  logger.addContext(context);
  return resolve(event, context);
}
