import baseConfig from '@talktally/config/vitest';
import { defineConfig, mergeConfig } from 'vitest/config';

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      // The breaking-change check lives in scripts/ and the AppSync resolvers in resolvers/; each
      // is tested where it lives.
      include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'resolvers/**/*.test.ts'],
      // Externalized, GraphQL Inspector got its own instance of graphql (the same file loaded a
      // second time), which rejects schemas built by the tests. Processed by Vite like the
      // tests, it shares their instance. Plain Node (the CI check) loads graphql only once.
      server: { deps: { inline: ['@graphql-inspector/core'] } },
    },
  }),
);
