# ADR-0018: Change notifications through the event bus

- Status: Accepted
- Date: 2026-11-05, amended 2026-12-12 (F-25b: the mapping as built)
- Amends: [ADR-0005](0005-graphql-api-with-appsync.md) (how publish mutations are called)

## Context

ADR-0005 lets the voice pipeline call IAM-only publish mutations to trigger subscriptions. Changes made by users (completing a task on the web, editing the plan on the phone) also need to reach the other clients. Publishing from every resolver and every pipeline step would spread notification code everywhere and create dual writes: the data is saved, but the notification can fail.

## Decision

Every change reaches clients through one path, driven by committed data:

```
DynamoDB Streams → EventBridge Pipes → event bus → rule → AppSync mutation publishChange (IAM) → subscription onChange → client
```

- **Stream:** DynamoDB Streams with `NEW_AND_OLD_IMAGES`. Old images are also needed by domain events (for example `ResourceLow` detects crossing a threshold, ADR-0013).
- **Signal attributes:** every item that clients show stores `ownerId`, `entityType` and `entityId`, and `projectId` below a project (DOMAIN). Technical items (usage counters, idempotency records) have no `entityType`.
- **Pipe** (`talktally-<env>-changes`): passes only records whose new or old image has an `entityType` (two filters, ORed), and copies nothing but the event name and the four signal attributes of each image into an `ItemChanged` event (source `talktally.table`, `detail` version 1) on the bus. An attribute the item lacks, such as the project of the settings item, becomes an empty string. It reads from `TRIM_HORIZON` in batches of up to 10 (the most one `PutEvents` call takes) without a batching window, retries a failed batch 10 times, drops records older than an hour and dead-letters the rest.

  ```json
  { "version": 1, "eventName": "MODIFY",
    "newImage": { "ownerId": "<sub>", "projectId": "", "entityType": "SETTINGS", "entityId": "<sub>" },
    "oldImage": { "ownerId": "<sub>", "projectId": "", "entityType": "SETTINGS", "entityId": "<sub>" } }
  ```

- **Rules:** one EventBridge rule per stream event name, each with **AWS AppSync as the target** (the GraphQL endpoint ARN, named by the host of the GraphQL URL) and an input transformer that builds the variables of `publishChange` from one image. No custom Lambda is involved.

  | Rule | Event name | Image | `changeKind` |
  |---|---|---|---|
  | `change-signal-created` | `INSERT` | new | `CREATED` |
  | `change-signal-updated` | `MODIFY` | new | `UPDATED` |
  | `change-signal-deleted` | `REMOVE` | old | `DELETED` |

  A rule matches only events whose image of its kind has a non-empty `entityType`. The rules call AppSync with a role that may call only `Mutation.publishChange`.
- **Signal:** `{ ownerId, projectId, entityType, entityId, changeKind }`. `EntityType` lists the types that exist (so far `SETTINGS`); each feature adds its own, which GraphQL Inspector reports as a dangerous change, not a breaking one (ADR-0020). `projectId` is null for an entity outside a project.
- **AppSync resolvers without a data source:** `publishChange` (IAM only) returns its input as the signal and turns an empty `projectId` into null; `onChange(ownerId)` (user pools only) rejects the subscription with `Unauthorized` unless `ownerId` is the caller's `sub`. AppSync then sends each signal only to the subscriptions whose `ownerId` equals the signal's. Both are APPSYNC_JS resolvers on a NONE data source, plain JavaScript in `packages/graphql-schema/resolvers`, deployed as they are and unit-tested; a Lambda would add an invocation per signal and per subscription, and AWS documents no Lambda data source on subscription fields.
- **Signals, not data:** subscribers receive only the signal and refetch affected queries through TanStack Query. A missed or duplicated signal is harmless; clients also refetch everything each time AppSync acknowledges the subscription (`watchChanges` in `packages/client`): at the first start, which closes the gap after the first fetch, after a failed subscription starts again, and after Amplify reconnects.
- **Pipeline status changes** are writes to the entry item, so they use the same path. The pipeline no longer calls AppSync itself.
- **Reliability:** each rule target retries a signal 10 times within an hour; signals still undelivered, and batches the pipe could not send, go to the SQS dead-letter queue `talktally-<env>-change-signals-dlq`, which gets an alarm with the other alarms of ADR-0015 (F-26b). An error that AppSync returns in a GraphQL response counts as delivered. Delivery is at least once, and ordering is not guaranteed.
- **Clients:** the apps connect to AppSync's real-time WebSocket endpoint (`wss://<id>.appsync-realtime-api.<region>.amazonaws.com`), which their Content Security Policy allows (ADR-0037).
- **Latency:** expected about 1–2 seconds from write to client; measured on the observability dashboard.

## Consequences

- One mechanism for all changes, defined in Terraform instead of application code.
- The same stream and bus serve client notifications and domain events (ADR-0013).
- A small extra delay compared with publishing directly from the resolver.
- The stream keeps records for 24 hours; a long outage of the Pipe loses signals, which is acceptable because clients refetch on reconnect.

## Alternatives considered

- **Publish from resolvers and pipeline steps (ADR-0005 as written):** notification code in many places and dual-write failures.
- **Lambda consumer of the stream that calls AppSync:** works, but adds code, cold starts and permissions that EventBridge already provides.
- **AppSync Events API:** a separate pub/sub API next to the GraphQL API; more surface for the same result.
- **One rule that passes the whole record:** fewer resources, but the GraphQL contract would carry the stream format (event names, both images), and choosing the image would move into resolver code.
- **Lambda resolvers for `publishChange` and `onChange`:** the same language as the other resolvers, but an invocation and a possible cold start per signal and per subscription, for a pass-through and one comparison.
