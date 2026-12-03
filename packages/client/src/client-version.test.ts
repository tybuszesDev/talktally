import { describe, expect, it } from 'vitest';

import { isClientOutdated } from './client-version';

describe('isClientOutdated', () => {
  it.each([
    ['0.9.0', '1.0.0'],
    ['1.2.3', '1.3.0'],
    ['1.2.3', '1.2.4'],
    // Numbers, not strings: 9 is older than 10.
    ['1.9.0', '1.10.0'],
  ])('%s is older than %s', (app, minimum) => {
    expect(isClientOutdated(app, minimum)).toBe(true);
  });

  it.each([
    ['1.2.3', '1.2.3'],
    ['1.2.4', '1.2.3'],
    ['2.0.0', '1.9.9'],
    ['0.9.0', '0.0.0'],
  ])('%s may still be used with minimum %s', (app, minimum) => {
    expect(isClientOutdated(app, minimum)).toBe(false);
  });

  it.each([
    ['1.2', '1.2.3'],
    ['1.2.3', 'v1.2.3'],
    ['1.2.3-beta.1', '1.2.3'],
    ['', '0.0.0'],
  ])('rejects %s or %s as a version', (app, minimum) => {
    expect(() => isClientOutdated(app, minimum)).toThrow(/Not a version/);
  });
});
