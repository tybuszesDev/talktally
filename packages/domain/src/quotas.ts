// Usage and quotas (docs/DOMAIN.md, "Usage" and "Quotas"). Usage is counted per user per day
// and checked against the quotas before each dictation and AI call.

import { z } from 'zod';

import { localDateSchema } from './primitives';

export const usageSchema = z.object({
  date: localDateSchema,
  dictationSeconds: z.number().nonnegative(),
  entries: z.int().nonnegative(),
  /** Extraction and plan suggestion calls. */
  aiCalls: z.int().nonnegative(),
});

export type Usage = z.infer<typeof usageSchema>;

export const quotasSchema = z.object({
  maxAudioSecondsPerEntry: z.int().positive(),
  dictationSecondsPerDay: z.int().positive(),
  aiCallsPerDay: z.int().positive(),
});

export type Quotas = z.infer<typeof quotasSchema>;

export const defaultQuotas: Quotas = {
  maxAudioSecondsPerEntry: 10 * 60,
  dictationSecondsPerDay: 30 * 60,
  aiCallsPerDay: 50,
};

export const demoQuotas: Quotas = {
  maxAudioSecondsPerEntry: 2 * 60,
  dictationSecondsPerDay: 5 * 60,
  aiCallsPerDay: 10,
};
