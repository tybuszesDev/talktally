// The capture app against the MSW mocks of Cognito and AppSync (`vite --mode mock`), without AWS.
// Run: pnpm --filter @talktally/capture test:e2e
import { defineConfig } from '@playwright/test';

import { baseConfig } from './base.config';

// Not 5175, so a running `pnpm dev` of the capture app does not get in the way; the web app's
// end-to-end tests use 5174.
const port = 5176;
const url = `http://localhost:${String(port)}`;

export default defineConfig(baseConfig, {
  testDir: './mock',
  use: { baseURL: url },
  webServer: {
    command: `pnpm exec vite --mode mock --port ${String(port)} --strictPort`,
    cwd: '..',
    url,
    reuseExistingServer: !process.env.CI,
  },
});
