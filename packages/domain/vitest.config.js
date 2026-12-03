import baseConfig from '@talktally/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

// ADR-0011: at least 90% of the lines of packages/domain are covered; the threshold only goes up.
export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      coverage: {
        provider: 'v8',
        include: ['src/**/*.ts'],
        exclude: ['src/**/*.test.ts', 'src/test-support.ts'],
        thresholds: { lines: 90 },
      },
    },
  }),
);
