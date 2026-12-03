import { describe, expect, it } from 'vitest';

import { clientConfigSchema } from './config';
import { mockClientConfig } from './mocks';

describe('clientConfigSchema', () => {
  it('accepts the configuration from the Terraform outputs', () => {
    expect(clientConfigSchema.parse(mockClientConfig)).toEqual(mockClientConfig);
  });

  it('rejects a missing value or an endpoint without HTTPS', () => {
    expect(clientConfigSchema.safeParse({ ...mockClientConfig, userPoolId: '' }).success).toBe(
      false,
    );
    expect(
      clientConfigSchema.safeParse({
        ...mockClientConfig,
        graphqlUrl: 'http://example.com/graphql',
      }).success,
    ).toBe(false);
  });
});
