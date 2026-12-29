// Engagement shares (docs/DOMAIN.md, "Daily plan allocation"): the active projects divide the
// daily capacity between them in whole percentages. While at least one project is active, the
// shares sum to 100; archived projects have 0.

/** The share of one project, in whole percent from 0 to 100. */
export interface EngagementShare {
  readonly projectId: string;
  readonly engagementPercent: number;
}

/** What makes a set of new shares invalid; `undefined` from `engagementIssue` means none. */
export type EngagementIssue =
  /** A project appears more than once. */
  | 'DUPLICATE_PROJECT'
  /** A listed project is not active. */
  | 'INACTIVE_PROJECT'
  /** An active project is not listed. */
  | 'MISSING_PROJECT'
  /** A share is not a whole number from 0 to 100. */
  | 'PERCENT_OUT_OF_RANGE'
  /** The shares do not sum to 100. */
  | 'TOTAL_NOT_100';

function total(shares: readonly EngagementShare[]): number {
  return shares.reduce((sum, { engagementPercent }) => sum + engagementPercent, 0);
}

/**
 * The share of a new project: what the active projects leave free. That is 100 for the first
 * active project and 0 once the shares sum to 100, so a later project is paused until the user
 * gives it a share.
 */
export function newProjectShare(activeShares: readonly EngagementShare[]): number {
  return Math.min(100, Math.max(0, 100 - total(activeShares)));
}

/**
 * Checks the shares the user sets: each active project exactly once, each share a whole number
 * from 0 to 100, and a total of 100. Returns the first issue found, or `undefined`.
 */
export function engagementIssue(
  activeProjectIds: readonly string[],
  shares: readonly EngagementShare[],
): EngagementIssue | undefined {
  const listed = shares.map(({ projectId }) => projectId);
  if (new Set(listed).size !== listed.length) return 'DUPLICATE_PROJECT';
  if (listed.some((projectId) => !activeProjectIds.includes(projectId))) return 'INACTIVE_PROJECT';
  if (activeProjectIds.some((projectId) => !listed.includes(projectId))) return 'MISSING_PROJECT';
  const inRange = ({ engagementPercent }: EngagementShare) =>
    Number.isInteger(engagementPercent) && engagementPercent >= 0 && engagementPercent <= 100;
  if (!shares.every(inRange)) return 'PERCENT_OUT_OF_RANGE';
  if (total(shares) !== 100) return 'TOTAL_NOT_100';
  return undefined;
}

/**
 * Splits a whole number into whole parts in proportion to the weights, with the largest
 * remainder method, so the parts always sum to `amount`. Ties go to the earlier weight. Only
 * integer arithmetic is used, so the result never depends on floating-point rounding.
 */
function apportion(amount: number, weights: readonly number[]): number[] {
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  const parts = weights.map((weight) => Math.floor((amount * weight) / weightTotal));
  const remainders = weights.map((weight) => (amount * weight) % weightTotal);
  let left = amount - parts.reduce((sum, part) => sum + part, 0);
  const byRemainder = remainders
    .map((remainder, index) => ({ remainder, index }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of byRemainder) {
    if (left === 0) break;
    parts[index] = (parts[index] ?? 0) + 1;
    left -= 1;
  }
  return parts;
}

/**
 * The shares of the remaining active projects after a project with `archivedPercent` is archived:
 * its share goes to them in proportion to their current shares. If they all have 0, it is split
 * evenly. Ties go to the project listed first, so callers list the projects in a stable order
 * (oldest first). With no remaining project, the share is dropped.
 */
export function redistributeArchivedShare(
  archivedPercent: number,
  remaining: readonly EngagementShare[],
): EngagementShare[] {
  if (remaining.length === 0) return [];
  const weights =
    total(remaining) > 0
      ? remaining.map(({ engagementPercent }) => engagementPercent)
      : remaining.map(() => 1);
  const added = apportion(archivedPercent, weights);
  return remaining.map(({ projectId, engagementPercent }, index) => ({
    projectId,
    engagementPercent: engagementPercent + (added[index] ?? 0),
  }));
}
