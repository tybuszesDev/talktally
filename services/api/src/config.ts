// Settings of the Lambda function, from the environment variables that Terraform sets
// (infra/terraform/envs/<env>/api.tf).
import { quotasSchema, type Quotas } from '@talktally/domain';

export interface Config {
  /** The single table of the environment (ADR-0006). */
  tableName: string;
  /** Parameter Store name of the minimum client version (ADR-0020). */
  minimumClientVersionParameter: string;
  /** The private bucket of the recordings (ADR-0031). */
  audioBucket: string;
  /** Quotas of the members of the Cognito group `demo` (ADR-0039). */
  demoQuotas: Quotas;
}

export function readConfig(env: Record<string, string | undefined>): Config {
  return {
    tableName: required(env, 'TABLE_NAME'),
    minimumClientVersionParameter: required(env, 'MINIMUM_CLIENT_VERSION_PARAMETER'),
    audioBucket: required(env, 'AUDIO_BUCKET'),
    demoQuotas: quotas(env, 'DEMO_QUOTAS'),
  };
}

function required(env: Record<string, string | undefined>, name: string): string {
  const value = env[name];
  if (value === undefined || value === '') {
    throw new Error(`The environment variable ${name} is not set.`);
  }
  return value;
}

/** Quotas as JSON. A wrong value stops the function instead of granting other limits. */
function quotas(env: Record<string, string | undefined>, name: string): Quotas {
  let value: unknown;
  try {
    value = JSON.parse(required(env, name));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`The environment variable ${name} is not JSON.`, { cause: error });
    }
    throw error;
  }
  const result = quotasSchema.safeParse(value);
  if (!result.success) {
    throw new Error(`The environment variable ${name} does not hold valid quotas.`);
  }
  return result.data;
}
