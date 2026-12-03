import { describe, expect, it } from 'vitest';

import { movementSchema, resourceSchema } from './resource';
import { ids, issuePaths, ownerId, tracked } from './test-support';

const resource = {
  id: ids.a,
  projectId: ids.b,
  ownerId,
  name: 'Tile adhesive Atlas Plus',
  aliases: ['klej Atlas', 'klej'],
  unit: 'bag',
  quantity: '6',
  lowStockThreshold: '2',
  ...tracked,
};

const movement = {
  id: ids.c,
  resourceId: ids.a,
  projectId: ids.b,
  ownerId,
  type: 'CONSUME',
  delta: '-4',
  quantityAfter: '2',
  occurredOn: '2026-11-05',
  entryId: ids.d,
  operationId: ids.a,
};

describe('resourceSchema', () => {
  it('accepts a resource, also below zero and without a threshold', () => {
    expect(resourceSchema.parse(resource)).toEqual(resource);
    const overdrawn = { ...resource, quantity: '-1', lowStockThreshold: undefined };
    expect(resourceSchema.safeParse(overdrawn).success).toBe(true);
  });

  it.each([
    [{ ...resource, unit: 'worek' }, 'unit'],
    [{ ...resource, quantity: 6 }, 'quantity'],
    [{ ...resource, lowStockThreshold: '-1' }, 'lowStockThreshold'],
  ])('rejects %j at %s', (value, path) => {
    expect(issuePaths(resourceSchema.safeParse(value))).toEqual([path]);
  });
});

describe('movementSchema', () => {
  it('accepts a consumption from a dictation', () => {
    expect(movementSchema.parse(movement)).toEqual(movement);
  });

  it.each([
    ['RESTOCK', '10'],
    ['ADJUST', '1.5'],
    ['ADJUST', '-0.5'],
  ])('accepts %s with the delta %s', (type, delta) => {
    expect(movementSchema.safeParse({ ...movement, type, delta }).success).toBe(true);
  });

  it.each([
    ['CONSUME', '4'],
    ['CONSUME', '0'],
    ['RESTOCK', '-10'],
    ['ADJUST', '0'],
  ])('rejects %s with the delta %s', (type, delta) => {
    expect(issuePaths(movementSchema.safeParse({ ...movement, type, delta }))).toEqual(['delta']);
  });

  it('rejects an operation without its entry', () => {
    expect(issuePaths(movementSchema.safeParse({ ...movement, entryId: undefined }))).toEqual([
      'entryId',
    ]);
  });
});
