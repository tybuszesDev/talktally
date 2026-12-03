// Settings shared by the two Playwright configurations (ADR-0011, ADR-0037):
// - mock.config.ts: the app against the MSW mocks, in the CI of every pull request;
// - deployed.config.ts: smoke tests of a deployed environment, after every deploy to dev.
// Playwright 1.65 starts a web server only from the top level of a configuration, not per
// project, so each target has its own configuration.
import { devices, type PlaywrightTestConfig } from '@playwright/test';

const ci = Boolean(process.env.CI);

export const baseConfig: PlaywrightTestConfig = {
  testMatch: '**/*.e2e.ts',
  // Relative to this directory; the CI jobs upload traces from apps/capture/e2e/test-results. The
  // default is next to the nearest package.json.
  outputDir: './test-results',
  forbidOnly: ci,
  reporter: ci ? [['github'], ['list']] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    trace: 'retain-on-failure',
  },
};
