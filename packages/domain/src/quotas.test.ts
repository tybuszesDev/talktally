import { describe, expect, it } from 'vitest';

import { defaultQuotas, demoQuotas, quotasSchema, usageSchema } from './quotas';
import { issuePaths } from './test-support';

describe('quotas', () => {
  it('match the table in docs/DOMAIN.md', () => {
    expect(defaultQuotas).toEqual({
      maxAudioSecondsPerEntry: 600,
      dictationSecondsPerDay: 1800,
      aiCallsPerDay: 50,
    });
    expect(demoQuotas).toEqual({
      maxAudioSecondsPerEntry: 120,
      dictationSecondsPerDay: 300,
      aiCallsPerDay: 10,
    });
  });

  it('are valid', () => {
    expect(quotasSchema.parse(defaultQuotas)).toEqual(defaultQuotas);
    expect(quotasSchema.parse(demoQuotas)).toEqual(demoQuotas);
  });

  it('reject a quota of zero', () => {
    expect(issuePaths(quotasSchema.safeParse({ ...defaultQuotas, aiCallsPerDay: 0 }))).toEqual([
      'aiCallsPerDay',
    ]);
  });
});

describe('usageSchema', () => {
  const usage = { date: '2026-11-05', dictationSeconds: 74.5, entries: 1, aiCalls: 1 };

  it('accepts the usage of a day', () => {
    expect(usageSchema.parse(usage)).toEqual(usage);
  });

  it.each([
    [{ ...usage, dictationSeconds: -1 }, 'dictationSeconds'],
    [{ ...usage, entries: 1.5 }, 'entries'],
    [{ ...usage, aiCalls: -1 }, 'aiCalls'],
  ])('rejects %j at %s', (value, path) => {
    expect(issuePaths(usageSchema.safeParse(value))).toEqual([path]);
  });
});
