import tailwindcss from '@tailwindcss/vite';
import { productVersion, sentrySourceMaps } from '@talktally/config/vite';
import baseConfig from '@talktally/config/vitest';
import react from '@vitejs/plugin-react';
import { defineConfig, mergeConfig } from 'vitest/config';

export default defineConfig(({ command, mode }) =>
  mergeConfig(baseConfig, {
    // The Sentry plugin comes last and runs only in builds (ADR-0015).
    plugins: [
      react(),
      tailwindcss(),
      ...(command === 'build' ? sentrySourceMaps('talktally-web') : []),
    ],
    // public/ holds config.json for `pnpm dev` (written by `pnpm config:dev`, not committed).
    // `vite --mode mock` serves the MSW worker instead and needs no configuration.
    publicDir: mode === 'mock' ? 'public-mock' : 'public',
    // The product version (ADR-0016), reported to Sentry as the release.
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
        exclude: ['src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/mocks/**', 'src/components/ui/**'],
        // ADR-0011: at least 70% of the lines outside packages/domain are covered.
        thresholds: { lines: 70 },
      },
    },
  }),
);
