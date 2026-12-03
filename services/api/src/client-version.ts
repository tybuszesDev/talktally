// Minimum client version (ADR-0020): clients older than this show "Update required". The value
// lives in Parameter Store per environment, so it changes without a deployment of this code.

export interface ClientVersionSource {
  minimumClientVersion(): Promise<string>;
}

/** The part of the Powertools SSMProvider that this module uses. */
export interface ParameterReader {
  get(name: string, options: { maxAge: number }): Promise<string | undefined>;
}

const semanticVersion = /^\d+\.\d+\.\d+$/;

/**
 * Reads the parameter at most once per `maxAgeSeconds` in each Lambda instance, so a change
 * reaches every client within that time.
 */
export function createParameterStoreClientVersion({
  parameters,
  parameterName,
  maxAgeSeconds = 300,
}: {
  parameters: ParameterReader;
  parameterName: string;
  maxAgeSeconds?: number;
}): ClientVersionSource {
  return {
    async minimumClientVersion() {
      const value = await parameters.get(parameterName, { maxAge: maxAgeSeconds });
      if (value === undefined || !semanticVersion.test(value)) {
        throw new Error(
          'The minimum client version parameter is missing or not a version such as 1.2.3.',
        );
      }
      return value;
    },
  };
}
