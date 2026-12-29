// Building blocks shared by the entity schemas (docs/DOMAIN.md, "Conventions").

import { z } from 'zod';

/** A ULID: unique, URL-safe and sortable by creation time. */
export const idSchema = z.ulid();

/**
 * The Cognito `sub` of a user. `guid()` checks the UUID shape (8-4-4-4-12 hex digits) without
 * the version and variant bits, so the check depends on nothing Cognito does not document.
 */
export const userIdSchema = z.guid();

/** A UTC timestamp in ISO 8601, for example `2026-11-05T18:42:00Z`; offsets are rejected. */
export const timestampSchema = z.iso.datetime();

/** A calendar date `YYYY-MM-DD` in the user's time zone; impossible dates such as Feb 30 fail. */
export const localDateSchema = z.iso.date();

/**
 * The calendar date `YYYY-MM-DD` of a moment in an IANA time zone, for example the user's
 * "today". Throws a `RangeError` for a time zone the runtime does not know.
 */
export function localDateAt(timestamp: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Line feed, carriage return, vertical tab, form feed, next line, line and paragraph separator. */
const lineBreak = /[\n\r\v\f\u0085\u2028\u2029]/;

/** A short single-line text such as a name or title: trimmed, 1 to 200 characters. */
export const nameSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((value) => !lineBreak.test(value), 'Expected a single line');

/** A longer text such as notes: trimmed, up to 10,000 characters. */
export const textSchema = z.string().trim().max(10_000);

/** Fields of every mutable item; `version` is the optimistic lock (docs/DOMAIN.md). */
export const trackedFields = {
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  version: z.int().positive(),
};

/** True if no value appears twice. */
export function isUnique(values: readonly unknown[]): boolean {
  return new Set(values).size === values.length;
}
