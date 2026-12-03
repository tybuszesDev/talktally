import baseConfig from '@talktally/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

// ADR-0011: at least 70% of the lines outside packages/domain are covered.
export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      coverage: {
        provider: 'v8',
        include: ['src/**/*.ts'],
        exclude: ['src/**/*.test.ts', 'src/generated/**', 'src/mocks/**'],
        thresholds: { lines: 70 },
      },
    },
  }),
);
