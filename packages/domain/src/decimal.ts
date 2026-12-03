// Exact decimal numbers for quantities (docs/DOMAIN.md, "Conventions"). DynamoDB stores numbers
// as exact decimals, so quantities travel as strings and never pass through a JavaScript float:
// 0.1 + 0.2 is 0.3 here, not 0.30000000000000004.

import BigConstructor from 'big.js';
import { z } from 'zod';

// A constructor of our own, so these settings never change other users of big.js.
// Strict mode rejects JavaScript numbers as input and any lossy conversion to a number.
const Big = BigConstructor();
Big.strict = true;

/** Optional minus sign, digits, optional fraction. No plus sign, exponent or grouping. */
const plainDecimal = /^-?\d+(\.\d+)?$/;

/** The canonical form: no leading or trailing zeros, no exponent, `0` instead of `-0`. */
function canonical(value: BigConstructor.Big): string {
  return value.toFixed();
}

/** DynamoDB stores numbers with up to 38 significant digits. */
const maxSignificantDigits = 38;

function significantDigits(canonicalValue: string): number {
  return canonicalValue.replace(/[-.]/g, '').replace(/^0+/, '').replace(/0+$/, '').length;
}

/**
 * A decimal number as a string, for example `12`, `-0.5` or `3.25`. Parsing brings the value to
 * its canonical form (`3.50` becomes `3.5`, `-0` becomes `0`), so two equal decimals are equal
 * strings.
 */
export const decimalSchema = z
  .string()
  .regex(plainDecimal, 'Expected a decimal number such as 12 or -0.5')
  .transform((value) => canonical(new Big(value)))
  .refine(
    (value) => significantDigits(value) <= maxSignificantDigits,
    `Expected at most ${String(maxSignificantDigits)} significant digits`,
  )
  .brand<'Decimal'>();

export type Decimal = z.output<typeof decimalSchema>;

/** A decimal that is zero or more. */
export const nonNegativeDecimalSchema = decimalSchema.refine(
  (value) => signOfDecimal(value) >= 0,
  'Expected a decimal number of zero or more',
);

/** A decimal greater than zero. */
export const positiveDecimalSchema = decimalSchema.refine(
  (value) => signOfDecimal(value) > 0,
  'Expected a decimal number greater than zero',
);

/** Parses a decimal string; throws a ZodError if it is not one. */
export function parseDecimal(value: string): Decimal {
  return decimalSchema.parse(value);
}

// big.js keeps every digit of a result, so a sum can exceed the precision DynamoDB stores; the
// parser rejects it instead of rounding.
function fromBig(value: BigConstructor.Big): Decimal {
  return parseDecimal(canonical(value));
}

// The arithmetic below throws a ZodError if the result has more than 38 significant digits.

export function addDecimals(a: Decimal, b: Decimal): Decimal {
  return fromBig(new Big(a).plus(b));
}

export function subtractDecimals(a: Decimal, b: Decimal): Decimal {
  return fromBig(new Big(a).minus(b));
}

export function negateDecimal(value: Decimal): Decimal {
  return fromBig(new Big(value).neg());
}

/** The sum of all values; `0` for none. */
export function sumDecimals(values: Iterable<Decimal>): Decimal {
  let sum = new Big('0');
  for (const value of values) {
    sum = sum.plus(value);
  }
  return fromBig(sum);
}

/** -1 if `a` is less than `b`, 0 if they are equal, 1 if `a` is greater. */
export function compareDecimals(a: Decimal, b: Decimal): -1 | 0 | 1 {
  return new Big(a).cmp(b);
}

/** -1 for a negative value, 0 for zero, 1 for a positive value. */
export function signOfDecimal(value: Decimal): -1 | 0 | 1 {
  return new Big(value).cmp('0');
}
