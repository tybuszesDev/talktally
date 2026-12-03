import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { checkSchema } from './check-breaking-changes';

const declarations = readFileSync(new URL('../appsync.graphql', import.meta.url), 'utf8');

const baseSchema = `
  type Query { me: Me! @aws_cognito_user_pools }
  type Me @aws_cognito_user_pools { id: ID! nickname: String! weekday: Weekday! }
  enum Weekday { MON TUE }
`;

const check = (headSchema: string, approved = false) =>
  checkSchema({ declarations, baseSchema, headSchema, approved });

describe('checkSchema', () => {
  it('fails when a field is removed', async () => {
    const result = await check(baseSchema.replace('nickname: String!', ''));

    expect(result.passed).toBe(false);
    expect(result.report).toContain("BREAKING: Field 'nickname' was removed from object type 'Me'");
    expect(result.report.at(-1)).toMatch(/^1 breaking change\(s\)\. Follow expand/);
  });

  it('fails when an output field becomes nullable', async () => {
    const result = await check(baseSchema.replace('nickname: String!', 'nickname: String'));

    expect(result.passed).toBe(false);
  });

  it('passes a breaking change approved with the label', async () => {
    const result = await check(baseSchema.replace('nickname: String!', ''), true);

    expect(result.passed).toBe(true);
    expect(result.report.at(-1)).toBe(
      '1 breaking change(s) approved with the label "breaking-approved".',
    );
  });

  it('passes a new optional field', async () => {
    const result = await check(baseSchema.replace('id: ID!', 'id: ID! avatarUrl: AWSURL'));

    expect(result).toEqual({
      passed: true,
      report: ["NON_BREAKING: Field 'avatarUrl' was added to object type 'Me'"],
    });
  });

  it('passes a new enum value and reports it as dangerous', async () => {
    const result = await check(baseSchema.replace('MON TUE', 'MON TUE WED'));

    expect(result.passed).toBe(true);
    expect(result.report).toEqual([
      expect.stringMatching(/^DANGEROUS: Enum value 'WED' was added to enum 'Weekday'/),
    ]);
  });

  it('passes an unchanged schema', async () => {
    expect(await check(baseSchema)).toEqual({ passed: true, report: ['No schema changes.'] });
  });

  it('passes while the base branch has no schema, but still builds the new one', async () => {
    const input = { declarations, baseSchema: null, approved: false };

    expect(await checkSchema({ ...input, headSchema: baseSchema })).toEqual({
      passed: true,
      report: ['No schema on the base branch yet; nothing to compare.'],
    });
    await expect(checkSchema({ ...input, headSchema: 'type Query { a: Nope }' })).rejects.toThrow(
      'Unknown type "Nope"',
    );
  });
});

describe('check:breaking in a git repository', () => {
  const script = fileURLToPath(new URL('check-breaking-changes.ts', import.meta.url));
  let repository: string;

  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.com',
        '-c',
        'commit.gpgsign=false',
      ].concat(args),
      { cwd: repository, stdio: 'ignore' },
    );

  const run = (environment: Record<string, string>) =>
    spawnSync(process.execPath, [script], {
      cwd: repository,
      encoding: 'utf8',
      env: { ...process.env, SCHEMA_BASE_REF: 'main', ...environment },
    });

  beforeEach(() => {
    repository = mkdtempSync(join(tmpdir(), 'graphql-schema-check-'));
    git('init', '--quiet', '--initial-branch=main');
    writeFileSync(join(repository, 'appsync.graphql'), declarations);
    writeFileSync(join(repository, 'schema.graphql'), baseSchema);
    git('add', '.');
    git('commit', '--quiet', '--no-verify', '-m', 'base');
    writeFileSync(join(repository, 'schema.graphql'), baseSchema.replace('nickname: String!', ''));
  });

  afterEach(() => {
    rmSync(repository, { recursive: true, force: true });
  });

  it('exits with 1 on a breaking change against the base ref', () => {
    const result = run({ BREAKING_APPROVED: 'false' });

    expect(result.stdout).toContain("BREAKING: Field 'nickname' was removed from object type 'Me'");
    expect(result.status).toBe(1);
  });

  it('exits with 0 when the pull request has the approval label', () => {
    expect(run({ BREAKING_APPROVED: 'true' }).status).toBe(0);
  });

  it('fails when the base ref does not exist', () => {
    const result = run({ SCHEMA_BASE_REF: 'origin/main' });

    expect(result.stderr).toContain('The base ref "origin/main" does not exist');
    expect(result.status).toBe(1);
  });
});
