import { readFileSync } from 'node:fs';

import tailwindcss from '@tailwindcss/vite';
import baseConfig from '@talktally/config/vitest';
import react from '@vitejs/plugin-react';
import { msw } from 'msw/vite';
import { defineConfig, mergeConfig } from 'vitest/config';

// The product version that release-please keeps in the root package.json (ADR-0016). The app
// compares it with `minimumClientVersion` from the API (ADR-0020).
const { version } = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };

export default defineConfig(({ mode }) =>
  mergeConfig(baseConfig, {
    // `vite --mode mock` (dev server only) serves the MSW worker for the mocks of Cognito and
    // AppSync. Never in a build: in worker-only mode the plugin would emit the worker.
    // https://github.com/mswjs/msw/blob/main/src/vite/plugin.ts
    plugins: [react(), tailwindcss(), ...(mode === 'mock' ? [msw({ mode: 'worker-only' })] : [])],
    // The default public/ holds the manifest and the icons, and locally config.json for `pnpm dev`
    // (written by `pnpm config:dev`, not committed).
    // https://vite.dev/config/shared-options#define
    define: { __APP_VERSION__: JSON.stringify(version) },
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
