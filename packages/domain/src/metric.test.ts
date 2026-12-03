import { describe, expect, it } from 'vitest';

import { metricEntrySchema, metricSchema } from './metric';
import { ids, issuePaths, ownerId, tracked } from './test-support';

const metric = {
  id: ids.a,
  projectId: ids.b,
  ownerId,
  name: 'Tiles laid',
  aliases: ['płytki'],
  unit: 'm2',
  aggregation: 'SUM',
  target: '40',
  value: '12.5',
  ...tracked,
};

const entry = {
  id: ids.c,
  metricId: ids.a,
  projectId: ids.b,
  ownerId,
  value: '3',
  occurredOn: '2026-11-05',
};

describe('metricSchema', () => {
  it('accepts a metric', () => {
    expect(metricSchema.parse(metric)).toEqual(metric);
  });

  it.each([
    [{ ...metric, aggregation: 'AVERAGE' }, 'aggregation'],
    [{ ...metric, target: '0' }, 'target'],
    [{ ...metric, value: '1e3' }, 'value'],
  ])('rejects %j at %s', (value, path) => {
    expect(issuePaths(metricSchema.safeParse(value))).toEqual([path]);
  });
});

describe('metricEntrySchema', () => {
  it('accepts an entry made by hand and one from a dictation', () => {
    expect(metricEntrySchema.parse(entry)).toEqual(entry);
    expect(
      metricEntrySchema.safeParse({ ...entry, entryId: ids.d, operationId: ids.a }).success,
    ).toBe(true);
  });

  it('rejects an operation without its entry', () => {
    expect(issuePaths(metricEntrySchema.safeParse({ ...entry, operationId: ids.a }))).toEqual([
      'entryId',
    ]);
  });
});
