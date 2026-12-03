import { describe, expect, it } from 'vitest';

import { planItemSchema } from './plan-item';
import { ids, issuePaths, ownerId, tracked } from './test-support';

const manual = {
  id: ids.a,
  ownerId,
  date: '2026-11-05',
  title: 'Call the plumber',
  position: 'a0',
  source: 'MANUAL',
  status: 'PLANNED',
  ...tracked,
};

const suggestion = {
  ...manual,
  title: 'Grout the bathroom wall',
  projectId: ids.b,
  workItemId: ids.c,
  estimateMinutes: 90,
  source: 'AI',
  status: 'SUGGESTED',
  suggestionReason: 'Due tomorrow',
};

const routineItem = {
  ...manual,
  title: 'Check deliveries',
  projectId: ids.b,
  source: 'ROUTINE',
  routineId: ids.d,
};

describe('planItemSchema', () => {
  it('accepts a manual item, an AI suggestion and a routine item', () => {
    expect(planItemSchema.parse(manual)).toEqual(manual);
    expect(planItemSchema.parse(suggestion)).toEqual(suggestion);
    expect(planItemSchema.parse(routineItem)).toEqual(routineItem);
  });

  it.each([
    [{ ...manual, workItemId: ids.c }, 'projectId'],
    [{ ...manual, source: 'ROUTINE' }, 'routineId'],
    [{ ...manual, projectId: ids.b, routineId: ids.d }, 'routineId'],
    [{ ...routineItem, projectId: undefined }, 'projectId'],
    [{ ...manual, status: 'SUGGESTED' }, 'status'],
    [{ ...manual, suggestionReason: 'Why not' }, 'suggestionReason'],
    [{ ...manual, estimateMinutes: 0 }, 'estimateMinutes'],
    [{ ...manual, position: '' }, 'position'],
  ])('rejects %j at %s', (value, path) => {
    expect(issuePaths(planItemSchema.safeParse(value))).toEqual([path]);
  });
});
