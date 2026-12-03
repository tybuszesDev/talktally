// @vitest-environment node
// (jsdom's URL is not the URL class that node:fs accepts.)
import { readFileSync } from 'node:fs';

import { isClientOutdated } from '@talktally/client';
import { describe, expect, it } from 'vitest';

import { appVersion } from './app-version';

describe('appVersion', () => {
  it('is the product version from the root package.json', () => {
    const root = JSON.parse(
      readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    expect(appVersion).toBe(root.version);
  });

  it('can be compared with the minimum client version', () => {
    expect(isClientOutdated(appVersion, '0.0.0')).toBe(false);
  });
});
