// Settings of the Lambda function, from the environment variables that Terraform sets
// (infra/terraform/envs/<env>/api.tf).

export interface Config {
  /** The single table of the environment (ADR-0006). */
  tableName: string;
  /** Parameter Store name of the minimum client version (ADR-0020). */
  minimumClientVersionParameter: string;
}

export function readConfig(env: Record<string, string | undefined>): Config {
  return {
    tableName: required(env, 'TABLE_NAME'),
    minimumClientVersionParameter: required(env, 'MINIMUM_CLIENT_VERSION_PARAMETER'),
  };
}

function required(env: Record<string, string | undefined>, name: string): string {
  const value = env[name];
  if (value === undefined || value === '') {
    throw new Error(`The environment variable ${name} is not set.`);
  }
  return value;
}
