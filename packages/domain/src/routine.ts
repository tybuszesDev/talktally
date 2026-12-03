// Routine (docs/DOMAIN.md, "Routine"): a recurring plan item of a project.

import { z } from 'zod';

import { idSchema, isUnique, nameSchema, trackedFields, userIdSchema } from './primitives';
import { weekdaySchema } from './settings';

export const routineScheduleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('DAILY') }),
  /** Monday to Friday. */
  z.object({ type: z.literal('WEEKDAYS') }),
  z.object({
    type: z.literal('WEEKLY'),
    weekdays: z.array(weekdaySchema).min(1).refine(isUnique, 'Weekdays must be unique'),
  }),
]);

export type RoutineSchedule = z.infer<typeof routineScheduleSchema>;

export const routineSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  ownerId: userIdSchema,
  title: nameSchema,
  schedule: routineScheduleSchema,
  active: z.boolean(),
  ...trackedFields,
});

export type Routine = z.infer<typeof routineSchema>;
