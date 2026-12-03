import { describe, expect, it } from 'vitest';

import { ids, issuePaths, ownerId, tracked } from './test-support';
import { workItemSchema } from './work-item';

const task = {
  id: ids.a,
  projectId: ids.b,
  ownerId,
  kind: 'TASK',
  title: 'Seal the shower tray',
  status: 'OPEN',
  attributes: {},
  origin: 'USER',
  ...tracked,
};

const purchase = {
  ...task,
  kind: 'PURCHASE',
  title: 'Sanitary silicone',
  resourceId: ids.c,
  quantity: '1',
  origin: 'AI',
  entryId: ids.d,
};

describe('workItemSchema', () => {
  it('accepts a task and a purchase from a dictation', () => {
    expect(workItemSchema.parse(task)).toEqual(task);
    expect(workItemSchema.parse(purchase)).toEqual(purchase);
  });

  it('accepts a done item with its completion time', () => {
    const done = { ...task, status: 'DONE', completedAt: '2026-11-05T19:00:00Z' };
    expect(workItemSchema.safeParse(done).success).toBe(true);
  });

  it.each([
    [{ ...task, quantity: '2' }, 'quantity'],
    [{ ...task, kind: 'ISSUE', resourceId: ids.c }, 'resourceId'],
    [{ ...purchase, quantity: '0' }, 'quantity'],
    [{ ...purchase, quantity: '-1' }, 'quantity'],
    [{ ...task, origin: 'AI' }, 'entryId'],
    [{ ...task, status: 'DONE' }, 'completedAt'],
    [{ ...task, completedAt: '2026-11-05T19:00:00Z' }, 'completedAt'],
    [{ ...task, title: ' ' }, 'title'],
    [{ ...task, dueOn: '2026-02-30' }, 'dueOn'],
  ])('rejects %j at %s', (item, path) => {
    expect(issuePaths(workItemSchema.safeParse(item))).toEqual([path]);
  });
});
