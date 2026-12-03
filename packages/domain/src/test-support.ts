// Helpers for the tests of this package. Not exported from the package entry point.

import type { z } from 'zod';

/** IDs that pass `idSchema` (ULIDs). */
export const ids = {
  a: '01JD5Z8K3M4N5P6Q7R8S9T0V1A',
  b: '01JD5Z8K3M4N5P6Q7R8S9T0V1B',
  c: '01JD5Z8K3M4N5P6Q7R8S9T0V1C',
  d: '01JD5Z8K3M4N5P6Q7R8S9T0V1D',
} as const;

/** A user ID that passes `userIdSchema` (the shape of a Cognito `sub`). */
export const ownerId = '3f2c8a1e-5b7d-4c9e-8a2b-1d3e5f7a9b0c';

export const tracked = {
  createdAt: '2026-11-05T18:42:00Z',
  updatedAt: '2026-11-05T18:42:00Z',
  version: 1,
} as const;

/** The paths of the issues of a failed parse, for example `['quantity']`; empty on success. */
export function issuePaths(result: z.ZodSafeParseResult<unknown>): string[] {
  return result.success ? [] : result.error.issues.map(({ path }) => path.join('.'));
}
