// The web app against the MSW mocks of Cognito and AppSync (`vite --mode mock`), without AWS.
// Run: pnpm --filter @talktally/web test:e2e
import { defineConfig } from '@playwright/test';

import { baseConfig } from './base.config';

// Not 5173, so a running `pnpm dev` against dev does not get in the way.
const port = 5174;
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
