// Smoke tests of a deployed capture app, without signing in. The Terraform workflow runs them after
// every deploy to dev (ADR-0037). Run: pnpm --filter @talktally/capture test:smoke (BASE_URL
// selects another environment).
import { defineConfig } from '@playwright/test';

import { baseConfig } from './base.config';

export default defineConfig(baseConfig, {
  testDir: './deployed',
  // A CloudFront edge can serve the old index.html for a moment after the invalidation.
  retries: 2,
  use: { baseURL: process.env.BASE_URL ?? 'https://capture.dev.talktally.tybu.me' },
});
