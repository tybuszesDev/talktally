import tailwindcss from '@tailwindcss/vite';
import baseConfig from '@talktally/config/vitest';
import react from '@vitejs/plugin-react';
import { defineConfig, mergeConfig } from 'vitest/config';

export default defineConfig(({ mode }) =>
  mergeConfig(baseConfig, {
    plugins: [react(), tailwindcss()],
    // public/ holds config.json for `pnpm dev` (written by `pnpm config:dev`, not committed).
    // `vite --mode mock` serves the MSW worker instead and needs no configuration.
    publicDir: mode === 'mock' ? 'public-mock' : 'public',
    test: {
      environment: 'jsdom',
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
