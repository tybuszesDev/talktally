# Domain model

- Status: Accepted 2026-11-05
- Related: [ADR-0006](adr/0006-dynamodb-single-table.md) (data store), [ADR-0008](adr/0008-ai-proposes-changes-code-applies-them.md) (change sets), [ADR-0009](adr/0009-templates-over-fixed-domain-primitives.md) (templates)

## Conventions

- **IDs** are ULIDs: unique, URL-safe and sortable by creation time.
- **Timestamps** are UTC ISO 8601 strings (`2026-11-05T18:42:00Z`).
- **Calendar dates** (plan dates, "when it happened") are local dates `YYYY-MM-DD` in the user's time zone (default `Europe/Warsaw`).
- **Quantities** are exact decimals. DynamoDB stores numbers as exact decimals; the repository reads them without converting to JavaScript floats, and `packages/domain` calculates with [big.js](https://mikemcl.github.io/big.js/). In code a quantity is a decimal string in canonical form (`3.5`, never `3.50`, `+3.5` or `3.5e0`), so equal quantities are equal strings; it has at most 38 significant digits, the precision of a DynamoDB number.
- **Units** come from a fixed list in `packages/domain`: `piece`, `bag`, `pack`, `tube`, `roll`, `m`, `m2`, `m3`, `l`, `kg`, `hour`. Each unit has Polish and English aliases for extraction ("worek" → `bag`, "metr kwadratowy" / "m²" → `m2`, "kartusz" → `tube`). There is no conversion between units in the MVP; a mismatch becomes a clarification.
- **No hard deletes** in normal use: projects are archived, work items are cancelled. Hard deletion happens only for entry deletion and account deletion.
- **Optimistic locking:** mutable items (projects, work items, resources, metrics, entries, plan items and routines) carry `createdAt`, `updatedAt` and `version`; every update has a condition on `version`. A request that loses that race fails with the error type `Conflict`, and the client reloads and retries.
- **Ownership:** items below a project also store `projectId` and `ownerId` (see the notes under [DynamoDB key design](#dynamodb-key-design)).

## Entities

Each entity has a Zod schema in `packages/domain`, which also checks the rules listed here.

### User settings

| Field | Type | Notes |
|---|---|---|
| `userId` | string | Cognito `sub` |
| `timeZone` | string | IANA name, default `Europe/Warsaw` |
| `dictationLanguage` | string | default `pl-PL`; one of `dictationLanguages` in `packages/domain` (`pl-PL`, `en-US`), the languages the voice pipeline is set up for |
| `autoApplyThreshold` | decimal | default `0.85` |
| `dailyCapacity` | object | `{ defaultMinutes, weekdayOverrides }`; see below |
| `activeProjectId` | ID? | project preselected on mobile |

The user's [quotas](#quotas) are not a setting: they follow from membership of the Cognito group `demo` (ADR-0039).

The defaults live in `defaultSettings` in `packages/domain`; `userSettingsSchema` checks complete settings (the time zone and language by shape only). `updateSettings` also rejects a time zone the runtime does not know and a language outside `dictationLanguages`. The settings item stores only the fields the user has set, plus `schemaVersion` (ADR-0020); readers fill in the rest from the defaults, so a changed default reaches every user who never set that field.

**Daily capacity** is the time available for planned work.

- `defaultMinutes`: 240 by default, set with a slider from 60 to 600 minutes in steps of 15.
- `weekdayOverrides`: a map from weekday (`MON` … `SUN`) to minutes, stored as a list of `{ weekday, minutes }` with at most one entry per weekday; minutes from 0 (a day off) to 600 in steps of 15. Always empty in the MVP; the UI for it comes after the MVP.
- All code reads capacity only through one domain function, `capacityFor(settings, date)`, which returns the override for that weekday or the default. Adding per-weekday capacity later therefore changes only the settings UI, not the API, the storage or the allocation logic.

### Project

| Field | Type | Notes |
|---|---|---|
| `id`, `ownerId` | ID | |
| `name` | string | |
| `status` | `ACTIVE` \| `ARCHIVED` | |
| `engagementPercent` | int | share of the daily capacity, 0–100; active projects sum to 100; archived projects have 0 |
| `templateId`, `templateVersion` | string, int | snapshot of the template used |
| `modules` | list | enabled modules: `workItems`, `resources`, `metrics`, `routines` |
| `attributeDefinitions` | list | custom fields from the template: `key`, `label`, `required` and a type `TEXT`, `NUMBER`, `DATE` or `SELECT` (with its options); stored values are strings |
| `vocabulary` | list | `{ term, synonyms }`: extraction hints and Transcribe terms, copied from the template |
| `createdAt`, `updatedAt`, `version` | | |

### Work item

| Field | Type | Notes |
|---|---|---|
| `id`, `projectId` | ID | |
| `kind` | `TASK` \| `ISSUE` \| `PURCHASE` | purchases form the shopping list |
| `title`, `notes` | string | |
| `status` | `OPEN` \| `DONE` \| `CANCELLED` | |
| `dueOn` | date? | |
| `resourceId`, `quantity` | ID?, decimal? | only for purchases: what and how much (more than 0) to buy |
| `attributes` | map | validated against `attributeDefinitions` |
| `origin` | `USER` \| `AI` | with `entryId` when created from a dictation |
| `completedAt` | timestamp? | set exactly while the status is `DONE` |

### Resource and movement

| Resource field | Type | Notes |
|---|---|---|
| `id`, `projectId` | ID | |
| `name`, `aliases` | string, list | aliases help extraction ("klej Atlas", "klej") |
| `unit` | unit | |
| `quantity` | decimal | cached current value, updated with each movement |
| `lowStockThreshold` | decimal? | crossing it emits `ResourceLow` |

| Movement field | Type | Notes |
|---|---|---|
| `id`, `resourceId` | ID | |
| `type` | `CONSUME` \| `RESTOCK` \| `ADJUST` | |
| `delta`, `quantityAfter` | decimal | `delta` is negative for `CONSUME`, positive for `RESTOCK` and not zero for `ADJUST` |
| `occurredOn` | date | |
| `entryId`, `operationId` | ID? | link to the change that caused it; an operation always comes with its entry |

### Metric and metric entry

| Metric field | Type | Notes |
|---|---|---|
| `id`, `projectId` | ID | |
| `name`, `aliases`, `unit` | | for example "Tiles laid", `m2` |
| `aggregation` | `SUM` \| `LATEST` | sum of progress, or the latest reading |
| `target` | decimal? | more than 0, for example 40 m² |
| `value` | decimal | cached aggregated value |

| Metric entry field | Type | Notes |
|---|---|---|
| `id`, `metricId` | ID | |
| `value`, `occurredOn` | decimal, date | |
| `entryId`, `operationId` | ID? | |

### Entry and change set

An entry is one dictation or text note. Its change set is stored **inside the entry item**, because the two always change together.

| Entry field | Type | Notes |
|---|---|---|
| `id`, `projectId`, `ownerId` | ID | |
| `source` | `VOICE` \| `TEXT` | |
| `status` | `UPLOADING` \| `TRANSCRIBING` \| `EXTRACTING` \| `NEEDS_REVIEW` \| `APPLIED` \| `FAILED` | |
| `occurredOn` | date | the day the entry describes; default today in the user's time zone |
| `audio` | object? | voice entries only: the recording's S3 key `users/<sub>/entries/<entryId>.<ext>`, duration in seconds (once known), `AVAILABLE` \| `ARCHIVED` |
| `transcript` | string? | |
| `failure` | object? | only while `FAILED`: the step that failed (`UPLOADING`, `TRANSCRIBING` or `EXTRACTING`) and a reason code, never user content |
| `changeSet` | object? | see below |

| Change set field | Type | Notes |
|---|---|---|
| `operations` | list | see below |
| `model` | object | model ID, prompt version, input and output tokens, latency in milliseconds, estimated cost in USD as a decimal (ADR-0015) |
| `createdAt` | timestamp | |

| Operation field | Type | Notes |
|---|---|---|
| `id` | ID | |
| `type` | string | `<entity>.<action>`: `task.complete`, `resource.consume`, `plan.add`, ... (ADR-0008) |
| `payload` | object | validated by the Zod schema of its type |
| `confidence`, `evidence` | number, string | confidence from 0 to 1 |
| `clarification` | object? | question and suggested answers |
| `state` | `PENDING` \| `AUTO_APPLIED` \| `CONFIRMED` \| `EDITED` \| `REJECTED` \| `UNDONE` | |
| `inverse` | object? | stored when applied, used by undo |

Entry status rules:

- `NEEDS_REVIEW` while at least one operation is `PENDING`; `APPLIED` when none are.
- A failed entry can be retried. Extraction can be repeated only while no operation of the entry has been applied.

### Daily plan item

The plan belongs to the **user**, not to a project: one plan per day across all projects.

| Field | Type | Notes |
|---|---|---|
| `id`, `ownerId` | ID | |
| `date` | date | |
| `title` | string | |
| `projectId`, `workItemId` | ID? | link to a project and optionally a work item (only with the project) |
| `position` | string | fractional index for ordering without rewriting other items |
| `estimateMinutes` | int? | expected duration; suggested by AI, editable |
| `source` | `MANUAL` \| `ROUTINE` \| `AI` \| `VOICE` | |
| `status` | `SUGGESTED` \| `PLANNED` \| `DONE` \| `SKIPPED` | `SUGGESTED` items wait for acceptance; only `AI` items are suggested |
| `suggestionReason` | string? | `AI` items only: why the AI suggested it |
| `routineId` | ID? | set exactly for `ROUTINE` items, which also name the project |

Completing a plan item that links a work item also completes the work item, in one transaction.

### Routine

| Field | Type | Notes |
|---|---|---|
| `id`, `projectId` | ID | |
| `title` | string | |
| `schedule` | object | `{ type: DAILY }`, `{ type: WEEKDAYS }` (Monday to Friday), or `{ type: WEEKLY, weekdays }` with at least one weekday |
| `active` | boolean | |

Routine plan items are created for a date the first time that date's plan is read or generated. Creation is idempotent per routine and date.

### Daily plan allocation

The user divides their attention between projects with **engagement percentages**, for example Renovation 60%, Learning English 30%, Raking leaves 10%. The daily plan is arranged according to these shares.

**Rules**

- Engagement of all active projects sums to 100% (while at least one project is active). The first active project starts at 100%; a later one starts at 0% and is not planned until the user gives it a share. In general a new project gets what the active projects leave free (`newProjectShare` in `packages/domain`).
- `setEngagement` sets all shares at once: every active project exactly once, whole numbers from 0 to 100, a total of 100. It writes the changed projects in one transaction.
- **Engagement revision.** The user's engagement item (`USER#<sub>` / `ENGAGEMENT`) holds a `revision` and the IDs of the active projects. Every write that changes which projects are active or their shares (create, archive, `setEngagement`) checks in the same transaction that the revision is still the one it read, raises it, and checks the version of every active project it does not write. Of two such writes at the same time, one therefore fails with `Conflict`, also when one of them creates a project that the other has not read. `setEngagement` does so even when no share changes, because a Query can return a mix of two writes that also sums to 100. A rename changes neither and does not raise the revision. The item is read before the projects; a Query is only read-committed against a transaction in progress ([DynamoDB isolation levels](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html#transaction-isolation)), so the read fails with `Conflict` when the active projects it finds differ from the IDs in the item. Before the first project the item does not exist (revision 0).
- When a project is archived, its share is redistributed to the other active projects in proportion to their current shares, rounded to whole percent with the largest remainder method (ties go to the older project). If they are all at 0%, the share is split evenly. The user can adjust it afterwards. Archiving an archived project changes nothing.
- A project at 0% is paused: it keeps its data but receives no plan suggestions.

**Algorithm** (the same principle as ADR-0008: code decides the numbers, AI chooses the content)

1. **Budget per project (code).** `capacityFor(settings, date)` × engagement, rounded to 5 minutes with the largest-remainder method, so the budgets add up exactly to the capacity.
   - Example: 240 min at 60 / 30 / 10% gives 145, 70 and 25 minutes.
2. **Fixed items first (code).** Items already in the plan (manual, voice, accepted suggestions) and routines due that day are subtracted from their project's budget. Items without a project are shown separately and do not use any budget.
3. **Filling the rest (AI).** For each project with remaining budget, the model picks open work items and estimates their duration. Priorities: overdue, due soon, unfinished yesterday, open issues; purchases are grouped into one item. If a project has no open work, the model may propose a new item (for example "30 min vocabulary practice"). Each suggestion has a short reason.
4. **Validation (code).** Suggestions may reference only open work items of that project. Estimates must be between 5 and 240 minutes. If a project's suggestions exceed its remaining budget by more than 10%, the lowest-priority ones are dropped.
5. **Approval (user).** Suggestions appear as `SUGGESTED`. The user accepts, edits or dismisses them. Nothing enters the plan without the user's approval.

**Presentation**

The top of the plan shows one quiet line per project: planned minutes against the budget, for example "Renovation 2 h 25 min of 2 h 25 min · English 40 min of 1 h 10 min · Leaves 0 of 25 min". When the plan is over capacity, the total shows "30 min over", without colour or warnings.

**Post-MVP:**

- Capacity per weekday (the data model already supports it).
- A weekly balance: time of completed items per project against the target shares.
- A weekly summary email with that balance (Amazon SES, sent by EventBridge Scheduler).
- Recording actual durations by voice ("English took me an hour").

### Usage

Per user per local date (in the user's time zone): dictation seconds, entries, AI calls. Used for quota checks; expires 90 days after its date. Quotas are stored in seconds and calls.

- `createEntryUpload` adds 1 to `entries` in the same transaction that stores the new entry, and only while `dictationSeconds` is below the daily limit (ADR-0039). The pipeline adds the measured duration to `dictationSeconds` before transcription (ADR-0031, F-42), and extraction adds to `aiCalls` (F-44).
- A counter nobody has added to yet is missing from the item and counts as 0.

### Template

Templates are code in `packages/templates` (ADR-0009), not database items. A project keeps a copy of what it needs.

| Field | Type | Notes |
|---|---|---|
| `id`, `version` | string, int | lower-case ID with hyphens (`renovation`); the version goes up with every change |
| `name`, `description` | string | shown in the template gallery |
| `modules`, `attributeDefinitions`, `vocabulary` | | copied into the project as they are |
| `resources` | list | seeds: `name`, `aliases`, `unit`, `lowStockThreshold?` |
| `metrics` | list | seeds: `name`, `aliases`, `unit`, `aggregation`, `target?` |
| `routines` | list | seeds: `title`, `schedule` |

A template seeds only the modules it enables, and the names within each list (seeds and vocabulary terms) are unique, ignoring case. `instantiateTemplate` in `packages/domain` turns a template into a new project and its items: the project is `ACTIVE` at 0% engagement and records `templateId` and `templateVersion`, resources start at quantity 0, metrics at value 0, and routines are active. It is a pure function: the caller passes the project ID, the time and an ID generator for the items, and stores the result.

The MVP templates are **Blank** (every module, nothing seeded) and **Renovation** (materials, area metrics, a weekday "Check deliveries" routine, a `room` attribute and renovation vocabulary). Names are in English like the interface; aliases and vocabulary hold the Polish words of dictations. Seeds have no targets or low-stock thresholds, because these differ from job to job.

The template format is plain data validated by a Zod schema. This keeps two post-MVP features possible without changing the model: user-defined templates stored in the database, and templates drafted by AI from a dictation (see [VISION](VISION.md#templates)).

## Quotas

| Quota | Default | Demo account |
|---|---|---|
| Maximum audio length per entry | 10 min | 2 min |
| Dictation minutes per day | 30 | 5 |
| AI calls per day (extraction + plan suggestions) | 50 | 10 |

The demo account is the member of the Cognito group `demo`; the API gives members of that group the demo quotas (ADR-0039). The defaults are the constants `defaultQuotas` of `packages/domain`. The demo values are configurable: Terraform sets them in the resolver Lambda's `DEMO_QUOTAS`, which the function checks against `quotasSchema` when it starts. Clients read their quotas from `Me.quotas`.

## Access patterns

| ID | Pattern | Used by |
|---|---|---|
| AP1 | List my projects | web, mobile |
| AP2 | Get a project with its open work items, resources, metrics and routines | web dashboard, extraction context |
| AP3 | List open work items of a project, optionally by kind (shopping list = `PURCHASE`) | web, mobile, extraction |
| AP4 | List all work items of a project, newest first, paged | web |
| AP5 | Movement history of one resource, newest first | web |
| AP6 | Entry history of one metric, by date | web charts |
| AP7 | Entries of a project, newest first, paged | web, mobile, extraction context |
| AP8 | Get one entry with its change set | web, mobile, pipeline |
| AP9 | Entries waiting for review across all my projects | mobile badge, web inbox |
| AP10 | Plan items for one date | mobile today, web |
| AP11 | Plan items for a date range | web week view |
| AP12 | Active routines of my projects | plan materialization |
| AP13 | Usage of today | quota checks |
| AP14 | Settings | all clients |

## DynamoDB key design

One table `talktally-<env>-main` with `PK`, `SK` and one sparse global secondary index `GSI1` (`GSI1PK`, `GSI1SK`, projection ALL).

| Item | PK | SK | GSI1PK | GSI1SK |
|---|---|---|---|---|
| Settings | `USER#<sub>` | `SETTINGS` | | |
| Engagement | `USER#<sub>` | `ENGAGEMENT` | | |
| Usage | `USER#<sub>` | `USAGE#<date>` | | |
| Project | `USER#<sub>` | `PROJECT#<projectId>` | | |
| Plan item | `USER#<sub>` | `PLAN#<date>#<itemId>` | | |
| Work item | `PROJECT#<projectId>` | `WI#<itemId>` | `PROJECT#<projectId>#OPEN` (only while `OPEN`) | `<kind>#<itemId>` |
| Resource | `PROJECT#<projectId>` | `RES#<resourceId>` | | |
| Movement | `PROJECT#<projectId>` | `MOV#<resourceId>#<movementId>` | | |
| Metric | `PROJECT#<projectId>` | `MET#<metricId>` | | |
| Metric entry | `PROJECT#<projectId>` | `METE#<metricId>#<date>#<entryId>` | | |
| Routine | `PROJECT#<projectId>` | `ROUT#<routineId>` | | |
| Entry | `PROJECT#<projectId>` | `ENTRY#<entryId>` | `USER#<sub>#REVIEW` (only while `NEEDS_REVIEW`) | `<entryId>` |
| Idempotency record | `IDEMP#<key>` | `IDEMP` | | |

How each access pattern is served:

| ID | Operation |
|---|---|
| AP1 | Query `PK = USER#<sub>`, `SK begins_with PROJECT#`; before a change of the active projects or their shares, GetItem `ENGAGEMENT` first |
| AP2 | GetItem project (also the ownership check), then Query `PK = PROJECT#<id>` for `RES#`, `MET#`, `ROUT#`, plus AP3 |
| AP3 | Query `GSI1PK = PROJECT#<id>#OPEN`, optionally `GSI1SK begins_with <kind>#` |
| AP4 | Query `PK = PROJECT#<id>`, `SK begins_with WI#`, descending, paged |
| AP5 | Query `SK begins_with MOV#<resourceId>#`, descending |
| AP6 | Query `SK begins_with METE#<metricId>#`, optionally `between` two dates |
| AP7 | Query `SK begins_with ENTRY#`, descending, paged |
| AP8 | GetItem `ENTRY#<entryId>` |
| AP9 | Query `GSI1PK = USER#<sub>#REVIEW` |
| AP10 | Query `PK = USER#<sub>`, `SK begins_with PLAN#<date>#`; sorted by `position` in code |
| AP11 | Query `SK between PLAN#<from># and PLAN#<to>#~` |
| AP12 | AP1, then Query `ROUT#` per active project (a user has few projects) |
| AP13 | GetItem `USAGE#<date>` |
| AP14 | GetItem `SETTINGS` |

Notes:

- **Ownership is in the key.** A project item exists only under its owner's `USER#<sub>` partition. Every resolver that receives a `projectId` first reads `USER#<caller>/PROJECT#<projectId>`; if it does not exist, the request fails with `NotFound`. Child items also store `ownerId` for defence in depth.
- **Signal attributes.** Every item that clients show also stores `ownerId`, `entityType` and `entityId` (and `projectId` below a project), so the change stream can build a signal without reading user content (ADR-0018). The settings item has `entityType` `SETTINGS` and the user's `sub` as `entityId`. Technical items (engagement, usage, idempotency) have no `entityType` and give no signal. `entityType` is a value of the GraphQL enum `EntityType`; a feature that adds an item type clients show adds its value there and its queries to `watchChanges` in `packages/client`.
- **Sparse indexes** keep "open work items" and "entries waiting for review" cheap: the GSI attributes exist only in those states and are removed on transition.
- **Applying a change set** is one `TransactWriteItems` call: the entry (operation states), and the affected work items, resources, movements, metrics, metric entries and plan items. The domain function checks the 100-item limit before writing; a larger change set is split into several transactions.
- Usage and idempotency items use DynamoDB TTL: the attribute `expiresAt` holds the expiry time as a number of epoch seconds. DynamoDB ignores other formats, and items without `expiresAt` never expire ([DynamoDB TTL](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/time-to-live-ttl-before-you-start.html)).
- The table has DynamoDB Streams with new and old images (ADR-0018) and deletion protection. Point-in-time recovery is enabled in prod only (ADR-0006).

## Change notification flow

Accepted as [ADR-0018](adr/0018-change-notifications-through-the-event-bus.md).

All writes, from users and from the pipeline, notify clients through one path:

```
DynamoDB Streams → EventBridge Pipes → event bus → rule → AppSync publish mutation (IAM) → subscription → client
```

- EventBridge can call an AppSync mutation as a rule target, so no custom Lambda is needed for notifications.
- The pipe copies only the event name and the signal attributes of the new and old image; one rule per event name (`INSERT`, `MODIFY`, `REMOVE`) turns them into `publishChange` with `changeKind` `CREATED`, `UPDATED` or `DELETED`, from the new image or, for `REMOVE`, the old one. ADR-0018 lists the details.
- Subscription payloads are **signals**, not data: `{ ownerId, projectId, entityType, entityId, changeKind }`. Clients refetch the affected queries through TanStack Query. This keeps the subscription small, avoids leaking fields, and makes missed messages harmless: refetching on reconnect is enough.
- This amends ADR-0005, where the pipeline itself called the publish mutations.

## GraphQL schema draft

The shape of the API, not the final schema. Pagination uses `first` / `after` cursors. `Operation.payload` is `AWSJSON`; clients validate it with the same Zod schemas as the server (`packages/domain`), which avoids a large GraphQL union of payload types.

The implemented part lives in [packages/graphql-schema/schema.graphql](../packages/graphql-schema/schema.graphql) and replaces the draft for those types. So far: `Query.me` with `Me` (`id`, `minimumClientVersion`, `settings`) and the [user settings](#user-settings) except `quotas`, `Mutation.updateSettings` for the time zone and the dictation language (a field left out stays as it is; `null` returns it to its default), the change signals: `Mutation.publishChange` (IAM), `Subscription.onChange(ownerId)` and `ChangeSignal`, projects (F-32): `Query.templates`, `Query.projects(status)`, `Query.project(id)` (null for an ID the caller has no project with), `Mutation.createProject`, `updateProject` (the name so far), `archiveProject` and `setEngagement`, and the entry upload (F-40): `Me.quotas`, `Mutation.createEntryUpload(input: { projectId, contentType })` returning `EntryUpload { entry, upload }`, where `upload` is a `PresignedPost` (`url`, `fields` as a list of `{ name, value }`, `maxBytes`, `expiresAt`), and `Entry` so far with `id`, `projectId`, `source`, `status`, `occurredOn`, `createdAt`, `updatedAt` and `version`. `Project` has the template as `templateId` and `templateVersion` instead of the draft's `TemplateRef`; its other fields come with their features. `EntityType` so far: `SETTINGS`, `PROJECT`, `RESOURCE`, `METRIC` and `ROUTINE` for the seed items a new project starts with, and `ENTRY`. AppSync requires the subscription to return the mutation's type, so both return a nullable `ChangeSignal`. GraphQL has no map type, so `weekdayOverrides` is a list of `{ weekday, minutes }`.

```graphql
type Query {
  me: Me!
  templates: [Template!]!
  projects(status: ProjectStatus): [Project!]!
  project(id: ID!): Project
  entry(projectId: ID!, id: ID!): Entry
  pendingReviews: [Entry!]!
  plan(date: AWSDate!): [PlanItem!]!
  planRange(from: AWSDate!, to: AWSDate!): [PlanItem!]!
  planAllocation(date: AWSDate!): [ProjectAllocation!]!   # budget and planned minutes per project
}

type Project {
  id: ID!
  name: String!
  status: ProjectStatus!
  engagementPercent: Int!
  template: TemplateRef!
  openWorkItems(kind: WorkItemKind): [WorkItem!]!
  workItems(first: Int, after: String): WorkItemConnection!
  resources: [Resource!]!
  metrics: [Metric!]!
  routines: [Routine!]!
  entries(first: Int, after: String): EntryConnection!
}

type Mutation {
  createProject(input: CreateProjectInput!): Project!
  updateProject(input: UpdateProjectInput!): Project!
  archiveProject(id: ID!): Project!
  setEngagement(input: [EngagementInput!]!): [Project!]!          # all shares at once; must sum to 100

  createWorkItem(input: CreateWorkItemInput!): WorkItem!
  updateWorkItem(input: UpdateWorkItemInput!): WorkItem!
  setWorkItemStatus(projectId: ID!, id: ID!, status: WorkItemStatus!): WorkItem!

  createResource(input: CreateResourceInput!): Resource!
  updateResource(input: UpdateResourceInput!): Resource!
  recordMovement(input: RecordMovementInput!): Resource!

  createMetric(input: CreateMetricInput!): Metric!
  updateMetric(input: UpdateMetricInput!): Metric!
  recordMetricEntry(input: RecordMetricEntryInput!): Metric!

  createRoutine(input: CreateRoutineInput!): Routine!
  updateRoutine(input: UpdateRoutineInput!): Routine!

  createEntryUpload(input: CreateEntryUploadInput!): EntryUpload!   # entry + presigned POST
  createTextEntry(input: CreateTextEntryInput!): Entry!
  retryEntry(projectId: ID!, id: ID!): Entry!
  reviewOperation(input: ReviewOperationInput!): Entry!            # confirm, edit or reject
  undoOperation(projectId: ID!, entryId: ID!, operationId: ID!): Entry!
  deleteEntry(projectId: ID!, id: ID!): Boolean!

  addPlanItem(input: AddPlanItemInput!): PlanItem!
  updatePlanItem(input: UpdatePlanItemInput!): PlanItem!            # title, date, position, status
  requestPlanSuggestions(date: AWSDate!): Boolean!                 # "suggest my day"; results arrive as signals
  acceptSuggestion(id: ID!, date: AWSDate!): PlanItem!
  dismissSuggestion(id: ID!, date: AWSDate!): Boolean!

  updateSettings(input: UpdateSettingsInput!): Me!
  requestDataExport: DataExport!
  deleteAccount: Boolean!

  # Backend only (IAM authorization)
  publishChange(input: ChangeSignalInput!): ChangeSignal! @aws_iam
}

type Subscription {
  onChange(ownerId: ID!): ChangeSignal
    @aws_subscribe(mutations: ["publishChange"])
}

type ChangeSignal @aws_iam @aws_cognito_user_pools {
  ownerId: ID!
  projectId: ID
  entityType: EntityType!   # PROJECT, WORK_ITEM, RESOURCE, METRIC, ENTRY, PLAN_ITEM, ROUTINE
  entityId: ID!
  changeKind: ChangeKind!   # CREATED, UPDATED, DELETED
}

type Operation {
  id: ID!
  type: String!
  payload: AWSJSON!
  confidence: Float!
  evidence: String!
  clarification: Clarification
  state: OperationState!
}
```

The subscription resolver rejects the request unless `ownerId` equals the caller's `sub`. Automated tests check that a user never receives another user's signals.

## Example: the renovation dictation

Input (Polish): "Zużyłem 4 kleje Atlas, położyłem 3 m² płytek, naprawiłem wczorajszy problem z hydrauliką, muszę kupić silikon sanitarny."

Context sent to the model: resources `Tile adhesive Atlas Plus (bag)` and `Tile adhesive Atlas Geoflex (bag)`, metric `Tiles laid (m2)`, open issue `Plumbing leak under the sink`.

Proposal:

| Operation | Payload | Confidence | State |
|---|---|---|---|
| `resource.consume` | 4 `bag`, resource undecided | 0.55 | `PENDING`, clarification: "Atlas Plus or Atlas Geoflex?" |
| `metric.record` | Tiles laid +3 `m2` | 0.95 | `AUTO_APPLIED` |
| `task.complete` | "Plumbing leak under the sink" | 0.90 | `AUTO_APPLIED` |
| `task.create` | `PURCHASE` "Sanitary silicone", 1 `tube` | 0.92 | `AUTO_APPLIED` |

Entry status: `NEEDS_REVIEW` until the user answers the clarification.

## Review decisions (2026-11-05)

1. One daily plan per user across all projects, arranged by engagement percentages (see [Daily plan allocation](#daily-plan-allocation)).
2. Work item statuses `OPEN`, `DONE` and `CANCELLED` are enough for the MVP.
3. The change notification flow is accepted as ADR-0018.
4. The quota defaults are accepted.
