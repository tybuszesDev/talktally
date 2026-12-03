import { describe, expect, it } from 'vitest';

import { routineSchema } from './routine';
import { ids, issuePaths, ownerId, tracked } from './test-support';

const routine = {
  id: ids.a,
  projectId: ids.b,
  ownerId,
  title: 'Check deliveries',
  schedule: { type: 'WEEKDAYS' },
  active: true,
  ...tracked,
};

describe('routineSchema', () => {
  it.each([{ type: 'DAILY' }, { type: 'WEEKDAYS' }, { type: 'WEEKLY', weekdays: ['MON', 'THU'] }])(
    'accepts the schedule %j',
    (schedule) => {
      expect(routineSchema.parse({ ...routine, schedule })).toEqual({ ...routine, schedule });
    },
  );

  it.each([
    [{ type: 'WEEKLY', weekdays: [] }, 'schedule.weekdays'],
    [{ type: 'WEEKLY', weekdays: ['MON', 'MON'] }, 'schedule.weekdays'],
    [{ type: 'WEEKLY', weekdays: ['MONDAY'] }, 'schedule.weekdays.0'],
    [{ type: 'MONTHLY' }, 'schedule.type'],
  ])('rejects the schedule %j at %s', (schedule, path) => {
    expect(issuePaths(routineSchema.safeParse({ ...routine, schedule }))).toEqual([path]);
  });
});
