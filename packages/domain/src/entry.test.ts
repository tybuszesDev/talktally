import { describe, expect, it } from 'vitest';

import { entrySchema, operationSchema } from './entry';
import { ids, issuePaths, ownerId, tracked } from './test-support';

const operation = {
  id: ids.c,
  type: 'metric.record',
  payload: { metricId: ids.d, value: '3' },
  confidence: 0.95,
  evidence: 'położyłem 3 m² płytek',
  state: 'AUTO_APPLIED',
  inverse: { metricId: ids.d, value: '-3' },
};

const pendingOperation = {
  id: ids.d,
  type: 'resource.consume',
  payload: { quantity: '4', unit: 'bag' },
  confidence: 0.55,
  evidence: 'zużyłem 4 kleje Atlas',
  clarification: {
    question: 'Atlas Plus or Atlas Geoflex?',
    suggestedAnswers: ['Atlas Plus', 'Atlas Geoflex'],
  },
  state: 'PENDING',
};

const changeSet = {
  operations: [operation, pendingOperation],
  model: {
    modelId: 'eu.amazon.nova-pro-v1:0',
    promptVersion: '1',
    inputTokens: 1200,
    outputTokens: 300,
    latencyMs: 2100,
    estimatedCostUsd: '0.00192',
  },
  createdAt: '2026-11-05T18:43:00Z',
};

const entry = {
  id: ids.a,
  projectId: ids.b,
  ownerId,
  source: 'VOICE',
  status: 'NEEDS_REVIEW',
  occurredOn: '2026-11-05',
  audio: { key: 'audio/entry.m4a', durationSeconds: 74.5, state: 'AVAILABLE' },
  transcript: 'Zużyłem 4 kleje Atlas, położyłem 3 m² płytek.',
  changeSet,
  ...tracked,
};

const textEntry = {
  id: ids.a,
  projectId: ids.b,
  ownerId,
  source: 'TEXT',
  status: 'EXTRACTING',
  occurredOn: '2026-11-05',
  transcript: 'Kupiłem silikon.',
  ...tracked,
};

describe('operationSchema', () => {
  it('accepts operations', () => {
    expect(operationSchema.parse(operation)).toEqual(operation);
    expect(operationSchema.parse(pendingOperation)).toEqual(pendingOperation);
  });

  it.each([
    [{ ...operation, type: 'complete' }, 'type'],
    [{ ...operation, type: 'Task.complete' }, 'type'],
    [{ ...operation, confidence: 1.2 }, 'confidence'],
    [{ ...operation, state: 'DONE' }, 'state'],
    [{ ...operation, payload: [] }, 'payload'],
  ])('rejects %j at %s', (value, path) => {
    expect(issuePaths(operationSchema.safeParse(value))).toEqual([path]);
  });

  it.each(['AUTO_APPLIED', 'CONFIRMED', 'EDITED'])(
    'requires the inverse of a %s operation',
    (state) => {
      expect(issuePaths(operationSchema.safeParse({ ...pendingOperation, state }))).toEqual([
        'inverse',
      ]);
    },
  );

  it.each(['PENDING', 'REJECTED'])('accepts a %s operation without an inverse', (state) => {
    expect(operationSchema.safeParse({ ...pendingOperation, state }).success).toBe(true);
  });
});

describe('entrySchema', () => {
  it('accepts a voice entry that waits for review', () => {
    expect(entrySchema.parse(entry)).toEqual(entry);
  });

  it('accepts a text entry without audio', () => {
    expect(entrySchema.safeParse(textEntry).success).toBe(true);
  });

  it('accepts a voice entry whose duration is not known yet', () => {
    const uploading = {
      ...textEntry,
      source: 'VOICE',
      status: 'UPLOADING',
      audio: { key: 'a', state: 'AVAILABLE' },
    };
    expect(entrySchema.safeParse(uploading).success).toBe(true);
  });

  it('accepts an applied entry without pending operations', () => {
    const applied = {
      ...entry,
      status: 'APPLIED',
      changeSet: { ...changeSet, operations: [operation] },
    };
    expect(entrySchema.safeParse(applied).success).toBe(true);
  });

  it('accepts a failed entry with its failure', () => {
    const failed = {
      ...textEntry,
      status: 'FAILED',
      failure: { step: 'EXTRACTING', reason: 'MODEL_TIMEOUT' },
    };
    expect(entrySchema.safeParse(failed).success).toBe(true);
  });

  it.each([
    [{ ...textEntry, source: 'VOICE' }, 'audio'],
    [{ ...entry, source: 'TEXT' }, 'audio'],
    [{ ...textEntry, status: 'FAILED' }, 'failure'],
    [{ ...textEntry, failure: { step: 'EXTRACTING', reason: 'MODEL_TIMEOUT' } }, 'failure'],
    [{ ...textEntry, status: 'NEEDS_REVIEW' }, 'changeSet'],
    [{ ...textEntry, status: 'APPLIED' }, 'changeSet'],
    [{ ...entry, status: 'APPLIED' }, 'status'],
    [{ ...entry, changeSet: { ...changeSet, operations: [operation] } }, 'status'],
    [{ ...entry, audio: { ...entry.audio, durationSeconds: 0 } }, 'audio.durationSeconds'],
    [
      {
        ...entry,
        status: 'APPLIED',
        changeSet: { ...changeSet, operations: [{ ...pendingOperation, state: 'CONFIRMED' }] },
      },
      'changeSet.operations.0.inverse',
    ],
    [
      {
        ...entry,
        changeSet: { ...changeSet, model: { ...changeSet.model, estimatedCostUsd: '-1' } },
      },
      'changeSet.model.estimatedCostUsd',
    ],
  ])('rejects %j at %s', (value, path) => {
    expect(issuePaths(entrySchema.safeParse(value))).toEqual([path]);
  });
});
