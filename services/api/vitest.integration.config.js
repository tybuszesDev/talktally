import baseConfig from '@talktally/config/vitest';
import { defineConfig } from 'vitest/config';

// Integration tests against DynamoDB Local (ADR-0011): `pnpm dynamodb:start` locally, a service
// container in CI. DYNAMODB_ENDPOINT overrides the default http://localhost:8000. Spread, not
// mergeConfig: merging would add the unit test pattern of the base config to `include`.
export default defineConfig({
  ...baseConfig,
  test: { ...baseConfig.test, include: ['src/**/*.integration.test.ts'] },
});
