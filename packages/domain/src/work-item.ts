// Work item (docs/DOMAIN.md, "Work item"): tasks, issues and purchases; purchases form the
// shopping list.

import { z } from 'zod';

import { attributeValuesSchema } from './attributes';
import { positiveDecimalSchema } from './decimal';
import {
  idSchema,
  localDateSchema,
  nameSchema,
  textSchema,
  timestampSchema,
  trackedFields,
  userIdSchema,
} from './primitives';

export const workItemKinds = ['TASK', 'ISSUE', 'PURCHASE'] as const;

export const workItemStatuses = ['OPEN', 'DONE', 'CANCELLED'] as const;

/** Who created the item: the user directly, or the AI from a dictation. */
export const origins = ['USER', 'AI'] as const;

export const workItemSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    ownerId: userIdSchema,
    kind: z.enum(workItemKinds),
    title: nameSchema,
    notes: textSchema.optional(),
    status: z.enum(workItemStatuses),
    dueOn: localDateSchema.optional(),
    /** For purchases: the resource to buy. */
    resourceId: idSchema.optional(),
    /** For purchases: how much to buy, in the unit of the resource. */
    quantity: positiveDecimalSchema.optional(),
    attributes: attributeValuesSchema,
    origin: z.enum(origins),
    /** The dictation that created the item. */
    entryId: idSchema.optional(),
    completedAt: timestampSchema.optional(),
    ...trackedFields,
  })
  .superRefine((item, context) => {
    if (item.kind !== 'PURCHASE') {
      for (const field of ['resourceId', 'quantity'] as const) {
        if (item[field] !== undefined) {
          context.addIssue({
            code: 'custom',
            message: 'Only purchases have this field',
            path: [field],
          });
        }
      }
    }
    if (item.origin === 'AI' && item.entryId === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'An item from a dictation names its entry',
        path: ['entryId'],
      });
    }
    if ((item.status === 'DONE') !== (item.completedAt !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Exactly the done items have a completion time',
        path: ['completedAt'],
      });
    }
  });

export type WorkItem = z.infer<typeof workItemSchema>;
