// Resource and movement (docs/DOMAIN.md, "Resource and movement"): inventory with a ledger. The
// resource caches its current quantity; each movement records the change and the result.

import { z } from 'zod';

import { decimalSchema, nonNegativeDecimalSchema, signOfDecimal } from './decimal';
import { idSchema, localDateSchema, nameSchema, trackedFields, userIdSchema } from './primitives';
import { unitSchema } from './units';

export const resourceSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  ownerId: userIdSchema,
  name: nameSchema,
  /** Other names that help extraction, for example "klej Atlas" or "klej". */
  aliases: z.array(nameSchema),
  unit: unitSchema,
  /** The current quantity, updated with each movement. */
  quantity: decimalSchema,
  /** Reaching or crossing it from above emits `ResourceLow`. */
  lowStockThreshold: nonNegativeDecimalSchema.optional(),
  ...trackedFields,
});

export type Resource = z.infer<typeof resourceSchema>;

export const movementTypes = ['CONSUME', 'RESTOCK', 'ADJUST'] as const;

export type MovementType = (typeof movementTypes)[number];

/** The sign of `delta` each movement type allows: consumption lowers, restocking raises. */
const deltaSigns: Readonly<Record<MovementType, readonly (-1 | 1)[]>> = {
  CONSUME: [-1],
  RESTOCK: [1],
  ADJUST: [-1, 1],
};

export const movementSchema = z
  .object({
    id: idSchema,
    resourceId: idSchema,
    projectId: idSchema,
    ownerId: userIdSchema,
    type: z.enum(movementTypes),
    /** The change of the quantity: negative for consumption. */
    delta: decimalSchema,
    quantityAfter: decimalSchema,
    occurredOn: localDateSchema,
    /** The dictation and operation that caused the movement. */
    entryId: idSchema.optional(),
    operationId: idSchema.optional(),
  })
  .superRefine((movement, context) => {
    const sign = signOfDecimal(movement.delta);
    if (!deltaSigns[movement.type].some((allowed) => allowed === sign)) {
      context.addIssue({
        code: 'custom',
        message: `The delta of ${movement.type} has the wrong sign`,
        path: ['delta'],
      });
    }
    if (movement.operationId !== undefined && movement.entryId === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'An operation belongs to an entry',
        path: ['entryId'],
      });
    }
  });

export type Movement = z.infer<typeof movementSchema>;
