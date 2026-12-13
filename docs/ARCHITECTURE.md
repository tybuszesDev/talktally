# Architecture

This page gives the overview. Each decision and its alternatives are in the [ADRs](adr/README.md).

## System context

```mermaid
flowchart LR
  subgraph Clients
    M[Mobile app<br/>Expo]
    C[Capture app<br/>Vite + React, interim]
    W[Web app<br/>Vite + React]
    D[Desktop<br/>Electron, later]
  end

  subgraph AWS["AWS eu-central-1"]
    COG[Cognito<br/>user pool]
    CF[CloudFront + S3<br/>web hosting]
    APS[AppSync<br/>GraphQL + subscriptions]
    API[Lambda<br/>resolvers]
    DDB[(DynamoDB<br/>single table)]
    S3A[(S3<br/>audio)]
    SFN[Step Functions<br/>entry processing]
    TR[Transcribe<br/>pl-PL]
    EX[Lambda<br/>extract + apply]
    BR[Bedrock<br/>Nova Pro]
    EB[EventBridge<br/>bus, Pipes, Scheduler]
    PL[Lambda<br/>plan suggestions]
  end

  M & C & W & D -- sign in --> COG
  C & W & D -- load app --> CF
  M & C & W & D -- queries, mutations, subscriptions --> APS
  APS --> API --> DDB
  M & C -- presigned POST --> S3A
  S3A -- object created --> EB
  EB -- start --> SFN
  SFN --> TR
  SFN --> EX
  EX --> BR
  EX --> DDB
  EX -- publish mutation (IAM) --> APS
  DDB -- streams via Pipes --> EB
  EB --> PL --> BR
  PL --> DDB
```

## Main flows

### Dictation (ADR-0007, ADR-0008)

1. The mobile app, or until it is on TestFlight the capture web app ([ADR-0033](adr/0033-interim-web-capture-app.md)), calls `createEntryUpload` and uploads audio to S3 with a presigned POST.
2. EventBridge starts the Step Functions workflow for the entry.
3. Transcribe produces the transcript. A Lambda sends it with project context to Bedrock.
4. Bedrock returns a change set proposal that matches the schema. Code validates it.
5. Confident, safe operations are applied in one DynamoDB transaction; the rest wait for review.
6. Each status change is published through AppSync. All clients update in real time.

### Daily plan (ADR-0009, ADR-0013)

1. The user adds plan items manually or by voice. Template routines add recurring items.
2. After an evening summary, or by the morning schedule, a Lambda asks Bedrock for plan suggestions.
3. Suggestions stay pending until the user accepts or edits them.

### Sign-in (ADR-0004)

All clients use the same Cognito user pool through Amplify Auth with the SRP flow. AppSync authorizes every request with the user's token, and every resolver checks project ownership.

## Repository layout

See [ADR-0001](adr/0001-monorepo-pnpm-turborepo.md).

## Environments

| Environment | Web app | Deployed from | Purpose |
|---|---|---|---|
| `dev` | `dev.talktally.tybu.me` | every merge to `main` | integration, end-to-end and device tests, work in progress |
| `prod` | `talktally.tybu.me` | release tag with manual approval | public demo |

Both environments live in one AWS account, separated by resource name prefixes ([ADR-0003](adr/0003-terraform-infrastructure-as-code.md)).

## Cross-cutting concerns

- **Security:** least-privilege IAM per function, OIDC for CI, invite-only sign-up, owner checks in every resolver and subscription, no secrets in the repository.
- **Cost:** pay-per-request services only, budgets and anomaly alerts, quotas per user ([ADR-0002](adr/0002-serverless-aws-and-cost-guardrails.md)).
- **Observability:** structured JSON logs with a correlation ID from the clients, X-Ray tracing across AppSync, Lambda and Step Functions without a tracing SDK, a CloudWatch dashboard per environment and alarms that email the owner ([ADR-0015](adr/0015-observability.md), [ADR-0038](adr/0038-tracing-without-the-x-ray-sdk-and-alerts.md)).
