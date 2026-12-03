import { describe, expect, it } from 'vitest';

import { readConfig } from './config';

describe('readConfig', () => {
  it('reads the table and parameter names that Terraform sets', () => {
    const config = readConfig({
      TABLE_NAME: 'talktally-dev-main',
      MINIMUM_CLIENT_VERSION_PARAMETER: '/talktally-dev/minimum-client-version',
    });

    expect(config).toEqual({
      tableName: 'talktally-dev-main',
      minimumClientVersionParameter: '/talktally-dev/minimum-client-version',
    });
  });

  it.each([
    [{ MINIMUM_CLIENT_VERSION_PARAMETER: '/p' }, 'TABLE_NAME'],
    [{ TABLE_NAME: 't', MINIMUM_CLIENT_VERSION_PARAMETER: '' }, 'MINIMUM_CLIENT_VERSION_PARAMETER'],
  ])('fails when a variable is missing or empty', (env, name) => {
    expect(() => readConfig(env)).toThrow(`The environment variable ${name} is not set.`);
  });
});
