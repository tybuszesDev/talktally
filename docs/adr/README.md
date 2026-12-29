# Architecture Decision Records

Each significant architecture decision is recorded as a short ADR: technology and AWS service choices, the data model, API and schema contracts, security and cost. ADRs are immutable once accepted: to change a decision, write a new ADR that supersedes or amends the old one. Working rules (pull request size, review, work in progress) live in [WORKING-AGREEMENT](../WORKING-AGREEMENT.md) and [CODE-REVIEW](../CODE-REVIEW.md) and change without an ADR ([ADR-0036](0036-lighter-pull-request-process.md)).

## Status lifecycle

`Proposed` → `Accepted` → (`Superseded by ADR-XXXX` | `Deprecated`)

## Index

| ADR | Title | Status |
|---|---|---|
| [0001](0001-monorepo-pnpm-turborepo.md) | Monorepo with pnpm workspaces and Turborepo | Accepted, amended by 0033 |
| [0002](0002-serverless-aws-and-cost-guardrails.md) | Serverless on AWS with cost guardrails | Accepted, amended by 0028 and 0030 |
| [0003](0003-terraform-infrastructure-as-code.md) | Terraform for all infrastructure | Accepted, amended by 0027, 0028 and 0035 |
| [0004](0004-authentication-with-cognito.md) | Authentication with Amazon Cognito | Accepted, amended by 0032, 0033 and 0039 |
| [0005](0005-graphql-api-with-appsync.md) | GraphQL API with AWS AppSync | Accepted, amended by 0018 |
| [0006](0006-dynamodb-single-table.md) | DynamoDB single-table data store | Accepted |
| [0007](0007-voice-processing-pipeline.md) | Voice processing pipeline | Accepted, amended by 0031 |
| [0008](0008-ai-proposes-changes-code-applies-them.md) | AI proposes change sets, deterministic code applies them | Accepted, amended by 0030 |
| [0009](0009-templates-over-fixed-domain-primitives.md) | Templates configure fixed domain primitives | Accepted |
| [0010](0010-client-applications.md) | Client applications: Vite SPA, Expo, Electron later | Accepted, amended by 0033 |
| [0011](0011-testing-strategy-and-quality-gates.md) | Testing strategy and quality gates | Accepted, amended by 0037 |
| [0012](0012-git-workflow-and-ci-cd.md) | Git workflow and CI/CD | Accepted, amended by 0019, 0027, 0029 and 0036 |
| [0013](0013-event-bus-for-domain-events-and-integrations.md) | Event bus for domain events and future integrations | Accepted |
| [0014](0014-mobile-distribution-and-device-testing.md) | Mobile distribution and device testing | Accepted |
| [0015](0015-observability.md) | Observability | Accepted, amended by 0038 |
| [0016](0016-release-management-and-work-traceability.md) | Release management and work traceability | Accepted, amended by 0025 |
| [0017](0017-code-quality-security-and-cost-checks.md) | Code quality, security and cost checks in CI | Accepted, amended by 0029 |
| [0018](0018-change-notifications-through-the-event-bus.md) | Change notifications through the event bus | Accepted |
| [0019](0019-feature-size-and-splitting.md) | Feature size and splitting | Accepted, amended by 0036 |
| [0020](0020-schema-evolution-and-backward-compatibility.md) | Schema evolution and backward compatibility | Accepted |
| [0021](0021-code-review-for-ai-written-code.md) | Code review for AI-written code | Accepted, amended by 0022, 0023, 0024, 0034 and 0036 |
| [0022](0022-ai-assistance-commit-trailer.md) | AI assistance commit trailer | Accepted |
| [0023](0023-coderabbit-review-cadence-and-fixes.md) | CodeRabbit review cadence and owner-requested fixes | Accepted, amended by 0034 and 0036 |
| [0024](0024-documentation-first-and-session-per-feature.md) | Documentation first and one session per feature | Accepted |
| [0025](0025-release-please-with-a-github-app-token.md) | release-please with a GitHub App token | Accepted |
| [0026](0026-admin-access-with-iam-user-and-aws-login.md) | Administrator access with an IAM user and `aws login` | Accepted |
| [0027](0027-ci-access-to-aws-with-github-oidc-roles.md) | CI access to AWS with GitHub OIDC roles | Accepted, amended by 0028 |
| [0028](0028-route-53-zone-for-the-app-subdomain.md) | Route 53 zones for tybu.me and the app subdomain | Accepted |
| [0029](0029-terraform-pipeline-in-github-actions.md) | Terraform pipeline in GitHub Actions | Accepted, amended by 0035 and 0037 |
| [0030](0030-extraction-model-nova-pro-with-forced-tool-use.md) | Extraction model Amazon Nova Pro with a forced tool call | Accepted |
| [0031](0031-audio-input-formats-and-recording-quality.md) | Audio input formats and recording quality | Accepted, amended by 0033 and 0039 |
| [0032](0032-user-pool-settings-and-invitations.md) | User pool settings and invitations | Accepted, amended by 0033 |
| [0033](0033-interim-web-capture-app.md) | Interim web capture app | Accepted |
| [0034](0034-autonomous-feature-work-in-claude-code.md) | Autonomous feature work in Claude Code | Accepted, amended by 0036 |
| [0035](0035-lambda-bundles-in-the-terraform-pipeline.md) | Lambda bundles in the Terraform pipeline | Accepted |
| [0036](0036-lighter-pull-request-process.md) | Lighter pull request process | Accepted |
| [0037](0037-web-hosting-and-deployment.md) | Web hosting and deployment | Accepted |
| [0038](0038-tracing-without-the-x-ray-sdk-and-alerts.md) | Tracing without the X-Ray SDK, correlation IDs and alerts | Accepted |
| [0039](0039-entry-upload-contract-and-demo-quotas.md) | Entry upload contract and demo quotas | Accepted |

## Template

```markdown
# ADR-XXXX: Title

- Status: Proposed
- Date: YYYY-MM-DD

## Context
What forces are at play. What problem must be solved.

## Decision
What we do. Concrete and testable.

## Consequences
What becomes easier, what becomes harder, what we must watch.

## Alternatives considered
Each option with the reason it was not chosen.
```
