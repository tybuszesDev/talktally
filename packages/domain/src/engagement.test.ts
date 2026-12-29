import { describe, expect, it } from 'vitest';

import {
  engagementIssue,
  newProjectShare,
  redistributeArchivedShare,
  type EngagementShare,
} from './engagement';

/** Shares from a compact form, for example `{ a: 60, b: 40 }`. */
function shares(percents: Record<string, number>): EngagementShare[] {
  return Object.entries(percents).map(([projectId, engagementPercent]) => ({
    projectId,
    engagementPercent,
  }));
}

describe('newProjectShare', () => {
  it('gives the first active project the whole capacity', () => {
    expect(newProjectShare([])).toBe(100);
  });

  it('gives a later project 0 while the shares sum to 100', () => {
    expect(newProjectShare(shares({ a: 60, b: 40 }))).toBe(0);
  });

  it('gives what the active projects leave free, never less than 0', () => {
    expect(newProjectShare(shares({ a: 0 }))).toBe(100);
    expect(newProjectShare(shares({ a: 70 }))).toBe(30);
    expect(newProjectShare(shares({ a: 80, b: 40 }))).toBe(0);
  });
});

describe('engagementIssue', () => {
  const active = ['a', 'b', 'c'];

  it('accepts every active project once with a total of 100', () => {
    expect(engagementIssue(active, shares({ a: 60, b: 30, c: 10 }))).toBeUndefined();
    expect(engagementIssue(active, shares({ a: 100, b: 0, c: 0 }))).toBeUndefined();
  });

  it('rejects a project listed twice', () => {
    const twice = [...shares({ a: 50, b: 50 }), { projectId: 'a', engagementPercent: 0 }];

    expect(engagementIssue(['a', 'b'], twice)).toBe('DUPLICATE_PROJECT');
  });

  it('rejects a project that is not active', () => {
    expect(engagementIssue(active, shares({ a: 60, b: 30, c: 10, d: 0 }))).toBe('INACTIVE_PROJECT');
  });

  it('rejects shares that leave out an active project', () => {
    expect(engagementIssue(active, shares({ a: 60, b: 40 }))).toBe('MISSING_PROJECT');
  });

  it.each([-1, 101, 12.5, Number.NaN])('rejects a share of %s', (percent) => {
    expect(engagementIssue(active, shares({ a: percent, b: 50, c: 50 }))).toBe(
      'PERCENT_OUT_OF_RANGE',
    );
  });

  it.each([[{ a: 60, b: 30, c: 0 }], [{ a: 60, b: 30, c: 20 }], [{ a: 0, b: 0, c: 0 }]])(
    'rejects a total other than 100: %o',
    (percents) => {
      expect(engagementIssue(active, shares(percents))).toBe('TOTAL_NOT_100');
    },
  );

  it('rejects any shares when no project is active, because they cannot sum to 100', () => {
    expect(engagementIssue([], [])).toBe('TOTAL_NOT_100');
  });
});

describe('redistributeArchivedShare', () => {
  it('splits the share in proportion to the remaining shares', () => {
    // 60 / 30 / 10: archiving the 10 adds 6.67 and 3.33, rounded by the largest remainder.
    expect(redistributeArchivedShare(10, shares({ a: 60, b: 30 }))).toEqual(
      shares({ a: 67, b: 33 }),
    );
    expect(redistributeArchivedShare(60, shares({ b: 30, c: 10 }))).toEqual(
      shares({ b: 75, c: 25 }),
    );
  });

  it('always keeps the total at 100', () => {
    const remaining = shares({ a: 33, b: 33, c: 33 });

    const result = redistributeArchivedShare(1, remaining);

    expect(result.reduce((sum, { engagementPercent }) => sum + engagementPercent, 0)).toBe(100);
    // Equal remainders: the project listed first gets the point.
    expect(result).toEqual(shares({ a: 34, b: 33, c: 33 }));
  });

  it('leaves paused projects at 0 while another project has a share', () => {
    expect(redistributeArchivedShare(50, shares({ a: 50, b: 0 }))).toEqual(
      shares({ a: 100, b: 0 }),
    );
  });

  it('splits the share evenly when every remaining project is paused', () => {
    expect(redistributeArchivedShare(100, shares({ a: 0, b: 0, c: 0 }))).toEqual(
      shares({ a: 34, b: 33, c: 33 }),
    );
  });

  it('changes nothing when the archived project had no share', () => {
    expect(redistributeArchivedShare(0, shares({ a: 70, b: 30 }))).toEqual(
      shares({ a: 70, b: 30 }),
    );
  });

  it('returns no shares when no project remains', () => {
    expect(redistributeArchivedShare(100, [])).toEqual([]);
  });
});
