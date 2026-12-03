// Fails when schema.graphql breaks clients of the schema on the base branch (ADR-0020), unless
// the pull request carries the label `breaking-approved`. The pull request workflow runs it as
// the check "GraphQL schema". Run it in the package folder:
//   SCHEMA_BASE_REF=origin/main pnpm --filter @talktally/graphql-schema check:breaking
// Node runs this file without a build step (type stripping), so it uses erasable syntax only.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { CriticalityLevel, diff } from '@graphql-inspector/core';
import { buildSchema } from 'graphql';

export const approvalLabel = 'breaking-approved';

export interface SchemaCheckInput {
  /** The AppSync declarations (appsync.graphql) of this branch, used for both schemas. */
  declarations: string;
  /** schema.graphql on the base branch, or null while it does not exist there. */
  baseSchema: string | null;
  /** schema.graphql of this branch. */
  headSchema: string;
  /** Whether the pull request carries the approval label. */
  approved: boolean;
}

export interface SchemaCheckResult {
  passed: boolean;
  report: string[];
}

/** Compares the two schemas with GraphQL Inspector and decides whether the check passes. */
export async function checkSchema(input: SchemaCheckInput): Promise<SchemaCheckResult> {
  const head = buildSchema(`${input.declarations}\n${input.headSchema}`);
  if (input.baseSchema === null) {
    return { passed: true, report: ['No schema on the base branch yet; nothing to compare.'] };
  }
  const base = buildSchema(`${input.declarations}\n${input.baseSchema}`);

  const changes = await diff(base, head);
  const report = changes.map((change) => `${change.criticality.level}: ${change.message}`);
  const breaking = changes.filter(
    (change) => change.criticality.level === CriticalityLevel.Breaking,
  ).length;
  const summary = `${String(breaking)} breaking change(s)`;

  if (changes.length === 0) return { passed: true, report: ['No schema changes.'] };
  if (breaking === 0) return { passed: true, report };
  if (input.approved) {
    return {
      passed: true,
      report: [...report, `${summary} approved with the label "${approvalLabel}".`],
    };
  }
  return {
    passed: false,
    report: [
      ...report,
      `${summary}. Follow expand, migrate, contract (ADR-0020); only an intended break gets ` +
        `the label "${approvalLabel}".`,
    ],
  };
}

function git(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Reads schema.graphql at `ref`, relative to the current folder. */
function readBaseSchema(ref: string): string | null {
  // A missing ref (for example a shallow checkout) fails the check instead of skipping it.
  try {
    git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  } catch {
    throw new Error(`The base ref "${ref}" does not exist; fetch it before the check.`);
  }
  try {
    git(['cat-file', '-e', `${ref}:./schema.graphql`]);
  } catch {
    return null;
  }
  return git(['show', `${ref}:./schema.graphql`]);
}

if (import.meta.main) {
  const ref = process.env.SCHEMA_BASE_REF ?? 'origin/main';
  const result = await checkSchema({
    declarations: readFileSync('appsync.graphql', 'utf8'),
    baseSchema: readBaseSchema(ref),
    headSchema: readFileSync('schema.graphql', 'utf8'),
    approved: process.env.BREAKING_APPROVED === 'true',
  });
  console.log(`Compared schema.graphql with ${ref}.`);
  for (const line of result.report) console.log(line);
  if (!result.passed) process.exitCode = 1;
}
