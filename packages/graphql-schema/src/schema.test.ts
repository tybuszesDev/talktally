import { readFileSync } from 'node:fs';

import { buildSchema, Kind, parse, print } from 'graphql';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

const declarations = read('appsync.graphql');
const contract = read('schema.graphql');
const schema = buildSchema(`${declarations}\n${contract}`);

/** The authorization modes of ADR-0005. */
const authorizationDirectives = ['aws_cognito_user_pools', 'aws_iam'];

describe('schema.graphql', () => {
  it('declares no scalars or directives, because AppSync defines them itself', () => {
    const kinds = parse(contract).definitions.map((definition) => definition.kind);

    expect(kinds).not.toContain(Kind.SCALAR_TYPE_DEFINITION);
    expect(kinds).not.toContain(Kind.DIRECTIVE_DEFINITION);
  });

  it('names the authorization modes of every root field', () => {
    const roots = [schema.getQueryType(), schema.getMutationType(), schema.getSubscriptionType()];

    const unnamed = roots.flatMap((root) =>
      Object.values(root?.getFields() ?? {})
        .filter(
          (field) =>
            !field.astNode?.directives?.some((directive) =>
              authorizationDirectives.includes(directive.name.value),
            ),
        )
        .map((field) => `${root?.name ?? ''}.${field.name}`),
    );

    expect(unnamed).toEqual([]);
  });

  it('lets only Cognito users read me', () => {
    const me = schema.getQueryType()?.getFields().me;

    expect(String(me?.type)).toBe('Me!');
    expect(me?.astNode?.directives?.map((directive) => directive.name.value)).toEqual([
      'aws_cognito_user_pools',
    ]);
  });

  // ADR-0018: only the EventBridge rules (IAM) publish signals; users only subscribe to them.
  it('lets only IAM publish change signals', () => {
    const publishChange = schema.getMutationType()?.getFields().publishChange;

    expect(publishChange?.astNode?.directives?.map((directive) => directive.name.value)).toEqual([
      'aws_iam',
    ]);
  });

  it('lets Cognito users subscribe to the signals of publishChange', () => {
    const onChange = schema.getSubscriptionType()?.getFields().onChange;
    const directives = onChange?.astNode?.directives ?? [];

    expect(directives.map((directive) => directive.name.value)).toEqual([
      'aws_subscribe',
      'aws_cognito_user_pools',
    ]);
    expect(print(directives[0] ?? { kind: Kind.NAME, value: '' })).toBe(
      '@aws_subscribe(mutations: ["publishChange"])',
    );
    // AppSync requires the subscription to return the mutation's type.
    expect(String(onChange?.type)).toBe(
      String(schema.getMutationType()?.getFields().publishChange?.type),
    );
  });

  it('lets both IAM and Cognito users read a change signal', () => {
    const signal = schema.getType('ChangeSignal');

    expect(signal?.astNode?.directives?.map((directive) => directive.name.value)).toEqual([
      'aws_iam',
      'aws_cognito_user_pools',
    ]);
  });
});

describe('appsync.graphql', () => {
  it('rejects authorization modes outside ADR-0005', () => {
    for (const directive of ['@aws_api_key', '@aws_oidc', '@aws_lambda', '@aws_auth']) {
      expect(() => buildSchema(`${declarations}\ntype Query { a: Int ${directive} }`)).toThrow(
        `Unknown directive "${directive}"`,
      );
    }
  });
});
