import { describe, expect, it } from 'vitest';

import type { AttributeDefinition } from './attributes';
import {
  attributeDefinitionsSchema,
  attributesSchemaFor,
  attributeValuesSchema,
} from './attributes';
import { issuePaths } from './test-support';

const definitions: AttributeDefinition[] = [
  { key: 'room', label: 'Room', required: true, type: 'SELECT', options: ['Bathroom', 'Kitchen'] },
  { key: 'area', label: 'Area', required: false, type: 'NUMBER' },
  { key: 'deliveredOn', label: 'Delivered on', required: false, type: 'DATE' },
  { key: 'supplier', label: 'Supplier', required: false, type: 'TEXT' },
];

describe('attributeDefinitionsSchema', () => {
  it('accepts definitions of every type', () => {
    expect(attributeDefinitionsSchema.parse(definitions)).toEqual(definitions);
  });

  it('rejects duplicate keys', () => {
    const duplicate = [
      ...definitions,
      { key: 'room', label: 'Other', required: false, type: 'TEXT' },
    ];
    expect(attributeDefinitionsSchema.safeParse(duplicate).success).toBe(false);
  });

  it.each(['Room', 'tile-size', '1st', 'x'.repeat(41)])('rejects the key %j', (key) => {
    const result = attributeDefinitionsSchema.safeParse([
      { key, label: 'Label', required: false, type: 'TEXT' },
    ]);
    expect(issuePaths(result)).toEqual(['0.key']);
  });

  it('rejects a select without options or with duplicate options', () => {
    const select = { key: 'room', label: 'Room', required: false, type: 'SELECT' };
    expect(attributeDefinitionsSchema.safeParse([{ ...select, options: [] }]).success).toBe(false);
    expect(attributeDefinitionsSchema.safeParse([{ ...select, options: ['A', 'A'] }]).success).toBe(
      false,
    );
  });
});

describe('attributeValuesSchema', () => {
  it('accepts string values by key and rejects other values', () => {
    expect(attributeValuesSchema.safeParse({ room: 'Kitchen' }).success).toBe(true);
    expect(attributeValuesSchema.safeParse({ area: 3 }).success).toBe(false);
  });
});

describe('attributesSchemaFor', () => {
  const schema = attributesSchemaFor(definitions);

  it('accepts values that match the definitions, in canonical form', () => {
    expect(
      schema.parse({
        room: 'Kitchen',
        area: '12.50',
        deliveredOn: '2026-11-05',
        supplier: ' Castorama ',
      }),
    ).toEqual({ room: 'Kitchen', area: '12.5', deliveredOn: '2026-11-05', supplier: 'Castorama' });
  });

  it('lets optional attributes be missing', () => {
    expect(schema.parse({ room: 'Bathroom' })).toEqual({ room: 'Bathroom' });
  });

  it('rejects an optional attribute that is present but undefined', () => {
    expect(issuePaths(schema.safeParse({ room: 'Kitchen', area: undefined }))).toEqual(['area']);
  });

  it('requires the required attributes', () => {
    expect(issuePaths(schema.safeParse({}))).toEqual(['room']);
  });

  it.each([
    [{ room: 'Garage' }, 'room'],
    [{ room: 'Kitchen', area: 'twelve' }, 'area'],
    [{ room: 'Kitchen', deliveredOn: '2026-02-30' }, 'deliveredOn'],
    [{ room: 'Kitchen', supplier: '' }, 'supplier'],
  ])('rejects %j at %s', (values, path) => {
    expect(issuePaths(schema.safeParse(values))).toEqual([path]);
  });

  it('rejects keys without a definition', () => {
    expect(schema.safeParse({ room: 'Kitchen', colour: 'white' }).success).toBe(false);
  });
});
