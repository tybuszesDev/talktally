// Entry and change set (docs/DOMAIN.md, "Entry and change set"). An entry is one dictation or
// text note; the change set the AI proposed for it is stored inside the entry (ADR-0008). The
// payload of each operation type gets its own schema with the apply and undo code (F-43).

import { z } from 'zod';

import { nonNegativeDecimalSchema } from './decimal';
import {
  idSchema,
  localDateSchema,
  timestampSchema,
  trackedFields,
  userIdSchema,
} from './primitives';

export const entrySources = ['VOICE', 'TEXT'] as const;

export const entryStatuses = [
  'UPLOADING',
  'TRANSCRIBING',
  'EXTRACTING',
  'NEEDS_REVIEW',
  'APPLIED',
  'FAILED',
] as const;

/** The steps of the pipeline that can fail; a failure names the status it failed in. */
export const entryFailureSteps = ['UPLOADING', 'TRANSCRIBING', 'EXTRACTING'] as const;

export const audioStates = ['AVAILABLE', 'ARCHIVED'] as const;

export const operationStates = [
  'PENDING',
  'AUTO_APPLIED',
  'CONFIRMED',
  'EDITED',
  'REJECTED',
  'UNDONE',
] as const;

/** The states of an operation whose change is in effect, so undo needs its inverse. */
const appliedOperationStates: readonly (typeof operationStates)[number][] = [
  'AUTO_APPLIED',
  'CONFIRMED',
  'EDITED',
];

export const clarificationSchema = z.object({
  question: z.string().min(1),
  suggestedAnswers: z.array(z.string().min(1)),
});

export const operationSchema = z
  .object({
    id: idSchema,
    /** For example `task.complete` or `resource.consume` (ADR-0008). */
    type: z
      .string()
      .regex(/^[a-z][a-zA-Z]*\.[a-z][a-zA-Z]*$/, 'Expected a type such as task.complete'),
    /** Validated by the schema of its type. */
    payload: z.record(z.string(), z.unknown()),
    /** How sure the model is, from 0 to 1. */
    confidence: z.number().min(0).max(1),
    /** The words of the transcript the operation is based on. */
    evidence: z.string(),
    clarification: clarificationSchema.optional(),
    state: z.enum(operationStates),
    /** Stored when the operation is applied; undo applies it. */
    inverse: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((operation, context) => {
    if (appliedOperationStates.includes(operation.state) && operation.inverse === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'An applied operation stores its inverse for undo',
        path: ['inverse'],
      });
    }
  });

export type Operation = z.infer<typeof operationSchema>;

/** Which model proposed the change set and what it cost (ADR-0015). */
export const modelUsageSchema = z.object({
  modelId: z.string().min(1),
  promptVersion: z.string().min(1),
  inputTokens: z.int().nonnegative(),
  outputTokens: z.int().nonnegative(),
  latencyMs: z.int().nonnegative(),
  estimatedCostUsd: nonNegativeDecimalSchema,
});

export const changeSetSchema = z.object({
  operations: z.array(operationSchema),
  model: modelUsageSchema,
  createdAt: timestampSchema,
});

export type ChangeSet = z.infer<typeof changeSetSchema>;

export const entrySchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    ownerId: userIdSchema,
    source: z.enum(entrySources),
    status: z.enum(entryStatuses),
    /** The day the entry describes. */
    occurredOn: localDateSchema,
    audio: z
      .object({
        /** The S3 key of the recording. */
        key: z.string().min(1),
        /** Known once the pipeline has read the recording (ADR-0031). */
        durationSeconds: z.number().positive().optional(),
        state: z.enum(audioStates),
      })
      .optional(),
    transcript: z.string().optional(),
    failure: z
      .object({
        step: z.enum(entryFailureSteps),
        /** A reason code, never user content (ADR-0015). */
        reason: z.string().min(1),
      })
      .optional(),
    changeSet: changeSetSchema.optional(),
    ...trackedFields,
  })
  .superRefine((entry, context) => {
    if ((entry.source === 'VOICE') !== (entry.audio !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Exactly the voice entries have audio',
        path: ['audio'],
      });
    }
    if ((entry.status === 'FAILED') !== (entry.failure !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Exactly the failed entries have a failure',
        path: ['failure'],
      });
    }
    // NEEDS_REVIEW while at least one operation is PENDING; APPLIED when none are.
    if (entry.status === 'NEEDS_REVIEW' || entry.status === 'APPLIED') {
      const pending = entry.changeSet?.operations.some(({ state }) => state === 'PENDING');
      if (pending === undefined) {
        context.addIssue({
          code: 'custom',
          message: `A ${entry.status} entry has a change set`,
          path: ['changeSet'],
        });
      } else if (pending !== (entry.status === 'NEEDS_REVIEW')) {
        context.addIssue({
          code: 'custom',
          message: 'An entry needs review exactly while an operation is pending',
          path: ['status'],
        });
      }
    }
  });

export type Entry = z.infer<typeof entrySchema>;
