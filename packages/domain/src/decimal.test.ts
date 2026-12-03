import { describe, expect, it } from 'vitest';

import {
  addDecimals,
  compareDecimals,
  decimalSchema,
  negateDecimal,
  nonNegativeDecimalSchema,
  parseDecimal,
  subtractDecimals,
  sumDecimals,
} from './decimal';

const d = parseDecimal;

describe('decimalSchema', () => {
  it.each([
    ['12', '12'],
    ['-0.5', '-0.5'],
    ['3.50', '3.5'],
    ['007.10', '7.1'],
    ['-0', '0'],
    ['-0.000', '0'],
    ['0.0000001', '0.0000001'],
    ['123456789012345678901234567890.123', '123456789012345678901234567890.123'],
  ])('parses %s to the canonical form %s', (input, expected) => {
    expect(decimalSchema.parse(input)).toBe(expected);
  });

  it.each(['', ' 1', '1 ', '+1', '1e3', '1.', '.5', '1,5', '1 000', 'NaN', 'Infinity', '0x10'])(
    'rejects %j',
    (input) => {
      expect(decimalSchema.safeParse(input).success).toBe(false);
    },
  );

  it('accepts up to 38 significant digits, as DynamoDB stores them', () => {
    const digits38 = '12345678901234567890123456789012345678';
    expect(decimalSchema.safeParse(digits38).success).toBe(true);
    expect(decimalSchema.safeParse(`-0.000${digits38}`).success).toBe(true);
    expect(decimalSchema.safeParse(`1${'0'.repeat(100)}`).success).toBe(true);
    expect(decimalSchema.safeParse(`${digits38}9`).success).toBe(false);
    expect(decimalSchema.safeParse(`1.${digits38}`).success).toBe(false);
  });

  it('rejects numbers, so a float never becomes a quantity by accident', () => {
    expect(decimalSchema.safeParse(0.5).success).toBe(false);
  });
});

describe('nonNegativeDecimalSchema', () => {
  it('accepts zero and positive values', () => {
    expect(nonNegativeDecimalSchema.parse('0')).toBe('0');
    expect(nonNegativeDecimalSchema.parse('-0')).toBe('0');
    expect(nonNegativeDecimalSchema.parse('2.5')).toBe('2.5');
  });

  it('rejects negative values', () => {
    expect(nonNegativeDecimalSchema.safeParse('-0.1').success).toBe(false);
  });
});

describe('parseDecimal', () => {
  it('throws for a value that is not a decimal', () => {
    expect(() => parseDecimal('abc')).toThrow('Expected a decimal number');
  });
});

describe('arithmetic', () => {
  it('adds exactly, without float rounding errors', () => {
    expect(addDecimals(d('0.1'), d('0.2'))).toBe('0.3');
  });

  it('subtracts to a canonical result', () => {
    expect(subtractDecimals(d('25'), d('4.5'))).toBe('20.5');
    expect(subtractDecimals(d('1.5'), d('1.5'))).toBe('0');
    expect(subtractDecimals(d('1'), d('3.25'))).toBe('-2.25');
  });

  it('negates, keeping zero unsigned', () => {
    expect(negateDecimal(d('4'))).toBe('-4');
    expect(negateDecimal(d('-0.75'))).toBe('0.75');
    expect(negateDecimal(d('0'))).toBe('0');
  });

  it('sums a list, and an empty list to zero', () => {
    expect(sumDecimals([d('3'), d('2.5'), d('-0.25')])).toBe('5.25');
    expect(sumDecimals([])).toBe('0');
  });

  it('keeps all digits of large values', () => {
    expect(addDecimals(d('99999999999999999999.99'), d('0.01'))).toBe('100000000000000000000');
  });

  it('throws instead of rounding a result above 38 significant digits', () => {
    const large = d(`1${'0'.repeat(38)}`);
    expect(() => addDecimals(large, d('1'))).toThrow('significant digits');
    expect(() => subtractDecimals(large, d('-1'))).toThrow('significant digits');
    expect(() => sumDecimals([large, d('1')])).toThrow('significant digits');
    expect(subtractDecimals(large, d('1'))).toBe('9'.repeat(38));
  });

  it('compares values by size, not as strings', () => {
    expect(compareDecimals(d('9'), d('10'))).toBe(-1);
    expect(compareDecimals(d('2.50'), d('2.5'))).toBe(0);
    expect(compareDecimals(d('-1'), d('-2'))).toBe(1);
  });
});
