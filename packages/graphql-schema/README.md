# @talktally/graphql-schema

The GraphQL API contract between the AppSync API and the clients ([ADR-0005](../../docs/adr/0005-graphql-api-with-appsync.md)), and the TypeScript types generated from it.

## Files

| File | Content |
|---|---|
| `schema.graphql` | The schema. AppSync receives this file as it is (F-21d). |
| `appsync.graphql` | Declarations of the AppSync scalars and of the directives for the authorization modes of ADR-0005. AppSync defines them itself and never receives this file; it exists so that the local tools can build the schema. |
| `codegen.ts` | GraphQL Code Generator configuration. |
| `src/generated/types.ts` | Generated TypeScript types of every schema type, exported from the package. Never edit by hand. |
| `scripts/check-breaking-changes.ts` | The breaking-change check, run by the pull request check `GraphQL schema`. |
| `resolvers/*.js` | Resolvers that AppSync runs itself (runtime APPSYNC_JS, data source NONE): `publishChange` and `onChange` of the change signals ([ADR-0018](../../docs/adr/0018-change-notifications-through-the-event-bus.md)). Terraform deploys each file as it is, so they are plain JavaScript, type-checked from JSDoc (`@ts-check`) and tested in `resolvers.test.ts`. `@aws-appsync/utils` provides only their types; AppSync provides `util` at run time. |

## Rules

- **Authorization:** every field of `Query`, `Mutation` and `Subscription` names its modes: `@aws_cognito_user_pools` for clients, `@aws_iam` for backend services. A test enforces it. Directives for other modes (`@aws_api_key`, `@aws_oidc`, `@aws_lambda`, the legacy `@aws_auth`) are not declared, so a schema that uses them does not build.
- **No scalar or directive definitions in `schema.graphql`.** AppSync provides them. A test enforces it.
- **Comments** use `#`. The schema has no `"""` descriptions yet. No comment goes inside an enum body: AppSync reads its words as enum values and rejects the schema, while the local tools accept it (#152). A test enforces it; describe enum values in the comment above the enum.
- **Evolution** ([ADR-0020](../../docs/adr/0020-schema-evolution-and-backward-compatibility.md)): within a release the schema only grows. A field is removed only after `@deprecated` and a raised `minimumClientVersion`.

## Changing the schema

1. Edit `schema.graphql`.
2. Run `pnpm --filter @talktally/graphql-schema codegen` and commit the regenerated `src/generated/types.ts`. The package `lint` script runs `graphql-codegen --check` and fails while the generated file is out of date, so CI catches a forgotten step.
3. The pull request check **GraphQL schema** compares `schema.graphql` with the base branch through [GraphQL Inspector](https://the-guild.dev/graphql/inspector). Breaking changes (a removed field, a changed type, a new required argument) fail the check; dangerous changes (such as a new enum value) are listed but pass. A break that is intended, for example the contract step after a migration, needs the label `breaking-approved` on the pull request. Adding or removing the label runs the check again.

To run the check locally against `main`:

```sh
pnpm --filter @talktally/graphql-schema check:breaking   # SCHEMA_BASE_REF defaults to origin/main
```

## Generated code for consumers

This package generates the types of the schema itself. Resolver types for `services/api` (F-21c) and typed documents for `packages/client` (F-22) are added by those features, generated from the same files.
