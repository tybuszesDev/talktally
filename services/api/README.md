# @talktally/api

The resolver Lambda of the GraphQL API ([ADR-0005](../../docs/adr/0005-graphql-api-with-appsync.md)). One function routes every field by type and field name with the [Powertools AppSync GraphQL event handler](https://docs.aws.amazon.com/powertools/typescript/latest/features/event-handler/appsync-graphql/). Terraform deploys it as `talktally-<env>-api` ([infra/terraform/envs/dev/api.tf](../../infra/terraform/envs/dev/api.tf)); F-21d connects it to AppSync.

## Fields

| Field | Returns |
|---|---|
| `Query.me` | The caller's Cognito `sub`, their settings with the defaults from `packages/domain` for every field they never set, their quotas (the demo quotas from `DEMO_QUOTAS` for members of the Cognito group `demo`, ADR-0039), and `minimumClientVersion` from Parameter Store (cached for 5 minutes) |
| `Mutation.updateSettings` | The caller as `Query.me` returns it, after saving the changed settings |
| `Query.templates` | The templates of `packages/templates` |
| `Query.projects`, `Query.project` | The caller's projects (AP1, oldest first), or one of them; `null` for an ID the caller has no project with |
| `Mutation.createProject` | A new project from a template, stored with its seed items in one transaction; the first active project gets 100% engagement |
| `Mutation.updateProject`, `archiveProject`, `setEngagement` | The changed project or projects; every change of several projects is one transaction with a condition on each project's `version` (`Conflict` when another request changed one meanwhile). `createProject`, `archiveProject` and `setEngagement` also check and raise the engagement revision (`USER#<sub>` / `ENGAGEMENT`), so a project created meanwhile gives `Conflict` too |
| `Mutation.createEntryUpload` | A new voice entry in `UPLOADING` and a presigned POST for its recording (ADR-0031, ADR-0039): key `uploads/<sub>/<entryId>.<ext>`, the content type and `x-amz-meta-project-id` fixed, at most `maxAudioSecondsPerEntry × 192,000` bytes + 1 MiB, valid for 15 minutes. The entry, a check that the project is still active and `entries + 1` in the caller's usage of today (`USER#<sub>` / `USAGE#<date>`) are one transaction, which fails with `QuotaExceeded` once that day's `dictationSeconds` reach the limit. `ValidationFailed` for a content type outside `audioFormats` of `packages/domain` or an archived project |

## Files

| Path | Content |
|---|---|
| `src/index.ts` | Lambda entry point: creates the AWS clients and the logger once per instance |
| `src/app.ts` | Routing and error handling |
| `src/me.ts` | `Query.me` |
| `src/settings/` | Settings repository (GetItem `USER#<sub>` / `SETTINGS`) and the Zod schema of each stored version |
| `src/entries/` | `createEntryUpload`, the entry repository (the entry and the usage counter in one TransactWriteItems), the writers of the entry and usage items, and the presigned POST forms (`@aws-sdk/s3-presigned-post`) |
| `src/quotas.ts` | The caller's quotas from their Cognito groups |
| `src/projects/` | Project fields, the project repository (`USER#<sub>` / `PROJECT#<id>` and `ENGAGEMENT`, TransactWriteItems), the stored project and engagement schemas and the writers of seed items |
| `src/client-version.ts` | Minimum client version from Parameter Store |
| `src/testing/builders.ts` | Test data: AppSync events, Lambda context, stored items, projects |
| `src/testing/memory-projects.ts` | In-memory project repository with the ownership and version rules, for unit tests |
| `src/testing/memory-entries.ts` | In-memory entry repository with the project status and quota rules, for unit tests |
| `src/testing/local-table.ts` | A fresh table on DynamoDB Local for each integration test file |
| `scripts/bundle.ts` | esbuild bundle into `dist/index.mjs` ([ADR-0035](../../docs/adr/0035-lambda-bundles-in-the-terraform-pipeline.md)) |

## Rules

- **Errors are thrown, never returned.** With a direct Lambda resolver, AppSync turns a thrown error into a GraphQL error whose `errorType` is the error's `name` ([AppSync docs](https://docs.aws.amazon.com/appsync/latest/devguide/resolver-mapping-template-reference-lambda.html)); a returned value is always data. The Powertools router returns errors as `{ error }`, so `app.ts` wraps each resolver and throws from the handler. A `ClientError` (`Unauthorized`, `ValidationFailed`, `NotFound`, `Conflict`, `QuotaExceeded`) reaches the client as it is; every other error is logged and reaches the client as `InternalFailure`, without internal details.
- **Every log line carries the correlation ID** ([ADR-0038](../../docs/adr/0038-tracing-without-the-x-ray-sdk-and-alerts.md)): the client's `x-correlation-id` when it is a UUID, otherwise AppSync's `x-amzn-trace-id`, plus `xray_trace_id` from the Powertools Logger. A successful field logs `Request completed`; the saved Logs Insights query `<env>/request-by-correlation-id` lists the lines of one request.
- **Logs never contain user content** ([ADR-0015](../../docs/adr/0015-observability.md)): no event, no arguments, no settings values, no upload forms (their fields hold the role's session token). Tests check it.
- **Stored items carry `schemaVersion`** ([ADR-0020](../../docs/adr/0020-schema-evolution-and-backward-compatibility.md)). Each version has a Zod schema that never changes; a new version adds a schema and an upgrade step in memory. An item of an unknown version fails with `StoredItemError`, which names the attributes but never their values.
- **Ownership is in the key.** A project is read only from the caller's partition `USER#<sub>`, so another user's project ID gives `NotFound` (or `null` from `Query.project`), never their data. Unit tests check it for every project field.
- **Least privilege.** The function's role allows only the actions its resolvers use; a new resolver adds its actions in `api.tf`.

## Tests

```sh
pnpm --filter @talktally/api test                # unit tests, no network
pnpm --filter @talktally/api dynamodb:start      # DynamoDB Local on localhost:8000 (Colima)
pnpm --filter @talktally/api test:integration    # repository tests against DynamoDB Local
pnpm --filter @talktally/api dynamodb:stop
```

CI runs the integration tests against a service container with the same image. If `dynamodb:start` fails with `docker-credential-desktop: executable file not found`, the Docker config still names Docker Desktop's credential helper: remove `"credsStore": "desktop"` from `~/.docker/config.json`.

## Bundle

`pnpm --filter @talktally/api build` writes `dist/index.mjs`: ESM for Node.js 24 with the AWS SDK included. The Terraform workflow builds it before every plan of dev; Terraform zips it and deploys the zip with its hash.
