import { describe, expect, it } from 'vitest';

import { StoredItemError } from '../errors';
import { userId } from '../testing/builders';
import { engagementItem, parseStoredEngagement } from './stored-engagement';

describe('parseStoredEngagement', () => {
  it('reads back the item it writes, ignoring the keys', () => {
    const record = { revision: 3, activeProjectIds: ['01JF0000000000000000000001'] };

    expect(parseStoredEngagement(engagementItem(userId, record))).toEqual(record);
  });

  it.each([
    ['an unknown schema version', { schemaVersion: 2, revision: 1, activeProjectIds: [] }],
    ['revision 0, which is never stored', { schemaVersion: 1, revision: 0, activeProjectIds: [] }],
    ['no list of active projects', { schemaVersion: 1, revision: 1 }],
  ])('fails on %s', (_case, item) => {
    expect(() => parseStoredEngagement(item)).toThrow(StoredItemError);
  });
});
