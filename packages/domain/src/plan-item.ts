// Daily plan item (docs/DOMAIN.md, "Daily plan item"). The plan belongs to the user, not to a
// project: one plan per day across all projects.

import { z } from 'zod';

import {
  idSchema,
  localDateSchema,
  nameSchema,
  textSchema,
  trackedFields,
  userIdSchema,
} from './primitives';

export const planItemSources = ['MANUAL', 'ROUTINE', 'AI', 'VOICE'] as const;

/** `SUGGESTED` items wait for the user to accept them. */
export const planItemStatuses = ['SUGGESTED', 'PLANNED', 'DONE', 'SKIPPED'] as const;

export const planItemSchema = z
  .object({
    id: idSchema,
    ownerId: userIdSchema,
    date: localDateSchema,
    title: nameSchema,
    projectId: idSchema.optional(),
    workItemId: idSchema.optional(),
    /** A fractional index: items are ordered by it without rewriting the others. */
    position: z.string().min(1),
    /** Expected duration in minutes; suggested by AI, editable. */
    estimateMinutes: z.int().positive().optional(),
    source: z.enum(planItemSources),
    status: z.enum(planItemStatuses),
    /** Why the AI suggested the item. */
    suggestionReason: textSchema.optional(),
    routineId: idSchema.optional(),
    ...trackedFields,
  })
  .superRefine((item, context) => {
    if (item.workItemId !== undefined && item.projectId === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'A work item belongs to a project',
        path: ['projectId'],
      });
    }
    if ((item.source === 'ROUTINE') !== (item.routineId !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Exactly the routine items name their routine',
        path: ['routineId'],
      });
    }
    if (item.routineId !== undefined && item.projectId === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'A routine belongs to a project',
        path: ['projectId'],
      });
    }
    if (item.source !== 'AI') {
      if (item.status === 'SUGGESTED') {
        context.addIssue({
          code: 'custom',
          message: 'Only the AI suggests items',
          path: ['status'],
        });
      }
      if (item.suggestionReason !== undefined) {
        context.addIssue({
          code: 'custom',
          message: 'Only AI items have a reason',
          path: ['suggestionReason'],
        });
      }
    }
  });

export type PlanItem = z.infer<typeof planItemSchema>;
