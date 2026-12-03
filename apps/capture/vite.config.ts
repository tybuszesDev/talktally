import tailwindcss from '@tailwindcss/vite';
import { productVersion, sentrySourceMaps } from '@talktally/config/vite';
import baseConfig from '@talktally/config/vitest';
import react from '@vitejs/plugin-react';
import { msw } from 'msw/vite';
import { defineConfig, mergeConfig } from 'vitest/config';

export default defineConfig(({ command, mode }) =>
  mergeConfig(baseConfig, {
    // `vite --mode mock` (dev server only) serves the MSW worker for the mocks of Cognito and
    // AppSync. Never in a build: in worker-only mode the plugin would emit the worker.
    // https://github.com/mswjs/msw/blob/main/src/vite/plugin.ts
    // The Sentry plugin comes last and runs only in builds (ADR-0015).
    plugins: [
      react(),
      tailwindcss(),
      ...(mode === 'mock' ? [msw({ mode: 'worker-only' })] : []),
      ...(command === 'build' ? sentrySourceMaps('talktally-capture') : []),
    ],
    // The default public/ holds the manifest and the icons, and locally config.json for `pnpm dev`
    // (written by `pnpm config:dev`, not committed).
    // The product version (ADR-0016): the app compares it with `minimumClientVersion` from the API
    // (ADR-0020) and reports it to Sentry as the release.
    // https://vite.dev/config/shared-options#define
    define: { __APP_VERSION__: JSON.stringify(productVersion) },
    test: {
      environment: 'jsdom',
      // Amplify's SRP sign-in does 3072-bit modular arithmetic in JavaScript; on shared CI runners
      // one sign-in takes several seconds.
      testTimeout: 30_000,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/mocks/**'],
        // ADR-0011: at least 70% of the lines outside packages/domain are covered.
        thresholds: { lines: 70 },
      },
    },
  }),
);
