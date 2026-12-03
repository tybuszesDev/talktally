// Metric and metric entry (docs/DOMAIN.md, "Metric and metric entry"): measured progress, such
// as square metres of tiles laid, with a cached aggregated value.

import { z } from 'zod';

import { decimalSchema, positiveDecimalSchema } from './decimal';
import { idSchema, localDateSchema, nameSchema, trackedFields, userIdSchema } from './primitives';
import { unitSchema } from './units';

/** `SUM` adds up progress entries; `LATEST` keeps the most recent reading. */
export const metricAggregations = ['SUM', 'LATEST'] as const;

export const metricSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  ownerId: userIdSchema,
  name: nameSchema,
  aliases: z.array(nameSchema),
  unit: unitSchema,
  aggregation: z.enum(metricAggregations),
  target: positiveDecimalSchema.optional(),
  /** The aggregated value of all entries. */
  value: decimalSchema,
  ...trackedFields,
});

export type Metric = z.infer<typeof metricSchema>;

export const metricEntrySchema = z
  .object({
    id: idSchema,
    metricId: idSchema,
    projectId: idSchema,
    ownerId: userIdSchema,
    value: decimalSchema,
    occurredOn: localDateSchema,
    entryId: idSchema.optional(),
    operationId: idSchema.optional(),
  })
  .refine((entry) => entry.operationId === undefined || entry.entryId !== undefined, {
    message: 'An operation belongs to an entry',
    path: ['entryId'],
  });

export type MetricEntry = z.infer<typeof metricEntrySchema>;
