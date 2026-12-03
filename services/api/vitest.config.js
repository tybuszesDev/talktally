import baseConfig from '@talktally/config/vitest';
import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';

// Unit tests: no network and no AWS (ADR-0011). Integration tests need DynamoDB Local and run
// with vitest.integration.config.js.
export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      exclude: [...configDefaults.exclude, 'src/**/*.integration.test.ts'],
    },
  }),
);
