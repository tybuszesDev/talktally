# CLAUDE.md

Instructions for Claude Code in this repository. Work status lives on the [project board](https://github.com/users/tybuszesDev/projects/1), not here.

## Project

**TalkTally** ("you talk, it tallies") is a voice-first tracker for personal projects. At the end of the day the owner dictates a summary in Polish; the system transcribes it, proposes structured changes (tasks, inventory, metrics), applies the confident ones and asks about the rest. Mobile (Expo) is the thin capture tool, web (Vite + React) is the command center, the backend is serverless AWS managed with Terraform. Single user plus a demo account; also a public portfolio project. Details: [docs/VISION.md](docs/VISION.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DOMAIN.md](docs/DOMAIN.md).

## Communication

- Talk to the owner in **Polish**.
- Write code, comments, docs, commit messages, issues and pull requests in **English**.
- The owner wants deliberate, phased work: propose a plan with a recommended option, ask at decision points, and record new architecture decisions in an ADR before implementing them. Working rules (pull request size, review, work in progress) live in `docs/WORKING-AGREEMENT.md` and `docs/CODE-REVIEW.md` and change without an ADR (ADR-0036).

## Sources and sessions (ADR-0024)

- **Documentation first.** To learn how something works, use in this order: (1) this repository (`docs/`, ADRs, existing code); (2) the official documentation of the tool for the version we use (check `package.json`, the lockfile or the workflow pin), through the Context7 MCP server or, when Context7 lacks the library or version, the documentation site; (3) the tool's code and types in `node_modules`. Use other sources only when these do not answer, and say so. Never write an API or configuration option from memory; link the documentation page in the pull request.
- **One session per feature.** A feature starts in a new session after the previous pull request is merged. Before the session ends: follow-ups filed as issues, local facts in memory, branch pushed. After a context compression mid-feature, re-read the issue, `git status --short` (untracked files) and `git diff origin/main` before continuing.

## Repository map

| Path | Content |
|---|---|
| `apps/web` | Vite + React SPA (`@talktally/web`) |
| `apps/mobile` | Expo SDK 58 app, development build (`@talktally/mobile`); `ios/` is generated and gitignored |
| `apps/capture` | Interim web capture app (`@talktally/capture`, ADR-0033) in the mobile role until the iOS app is on TestFlight; Vite + React without a router, on `capture.dev.talktally.tybu.me` |
| `packages/config` | Shared tsconfig, ESLint, Prettier and Vitest presets |
| `packages/client` | Shared client of the apps (`@talktally/client`): Amplify sign-in, GraphQL operations with codegen, TanStack Query hooks; MSW mocks of Cognito and AppSync in `src/mocks` |
| `packages/design-tokens` | Design tokens from DESIGN.md and the Tailwind theme (`theme.css`) |
| `packages/domain` | Platform-neutral domain code (no DOM, React Native or AWS SDK imports) |
| `packages/templates` | Project templates as plain data (`@talktally/templates`, ADR-0009): Blank and Renovation, checked against `templateSchema` from `packages/domain` |
| `packages/graphql-schema` | GraphQL schema for AppSync (`schema.graphql`), tool-only AppSync declarations, generated types, breaking-change check, APPSYNC_JS resolvers of the change signals (`resolvers/`) |
| `services/api` | Resolver Lambda of the GraphQL API (`@talktally/api`), bundled with esbuild and deployed by Terraform (ADR-0035) |
| `infra/terraform/` | Bootstrap stack, the `dev` and `prod` root modules, and shared modules in `modules/` such as `static-site` (ADR-0003, ADR-0029, ADR-0037) |
| `docs/` | Vision, architecture, domain, design, security model, roadmap, working agreement, code review, ADRs |

## Commands

```sh
pnpm install                     # also installs the git hooks (prepare: lefthook install)
pnpm lint                        # ESLint in every workspace + root files + prettier --check
pnpm format                      # prettier --write (normally the pre-commit hook does this)
pnpm typecheck
pnpm test
pnpm test:integration            # against DynamoDB Local: pnpm --filter @talktally/api dynamodb:start (Colima)
pnpm build                       # Vite web build, Metro iOS bundle and Lambda bundles (services/*/dist)
pnpm check:versions              # fails if react, react-dom or typescript resolve to two versions
pnpm check:architecture          # dependency-cruiser: ADR-0001 import rules, cycles, undeclared deps
pnpm check:unused                # knip: unused files, exports, dependencies and catalog entries
pnpm invite <email>              # invite a user to the dev pool (admin session; --env, --resend)
pnpm --filter @talktally/graphql-schema codegen        # regenerate types after a schema change
pnpm --filter @talktally/client codegen                # regenerate typed operations (schema or operation change)
pnpm --filter @talktally/graphql-schema check:breaking # compare the schema with origin/main
pnpm --filter @talktally/web dev # http://localhost:5173, against dev (needs public/config.json)
pnpm --filter @talktally/web config:dev # write public/config.json from Terraform outputs (admin session)
pnpm --filter @talktally/web dev:mock   # against the MSW mocks: owner@, invited@ or totp@example.com
pnpm --filter @talktally/web test:e2e   # Playwright + axe against the MSW mocks (runs in PR CI)
pnpm --filter @talktally/web test:smoke # Playwright + axe against dev.talktally.tybu.me (BASE_URL for another)
pnpm --filter @talktally/capture dev:mock # capture app on http://localhost:5175 against the MSW mocks; dev, config:dev, test:e2e and test:smoke as for web
pnpm --filter @talktally/mobile ios        # build and run on the iPhone 17 simulator
pnpm --filter @talktally/mobile ios:small  # iPhone 16e; ios:large = iPhone 17 Pro Max
pnpm --filter @talktally/mobile ios:clean  # regenerate apps/mobile/ios
```

## Workflow

Full rules: [docs/WORKING-AGREEMENT.md](docs/WORKING-AGREEMENT.md) (Definition of Ready, Definition of Done, checks by area).

1. **Before starting:** `git fetch --prune`, check open pull requests (`gh pr list`, `gh pr view N --json state,reviews,comments`), then `git switch main && git pull --ff-only`.
2. **One feature = one issue; one pull request = one capability** (ADR-0036). Find the issues by title `[F-xx]`; issue numbers differ from feature IDs after M0. A pull request delivers one capability that works end to end (for example "sign-in on the web works on `dev`") and may cover several features; it stays within about 1000 lines of hand-written code and tests (generated code, lockfile and snapshots do not count). A larger capability is split into smaller capabilities, never into layers. At most five pull requests waiting for review and five features in progress (WORKING-AGREEMENT). After a merge, rebase the branches in progress on `origin/main`; a branch that builds on an open pull request is opened against that pull request's branch and rebased onto `origin/main` once it is merged.
3. **Branch:** `<type>/<issue>-<short-description>`, for example `feat/12-entry-upload`. Never commit to `main`.
4. **Board:** move the card to In progress when the branch exists and to In review when the pull request is open (`gh project item-edit`, project 1, field Status).
5. **Commits:** Conventional Commits, enforced by commitlint. Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`, `build`, `perf`. Scope is optional and must be a workspace folder name or `infra`. Every commit ends with the trailer `Assisted-by: Claude Opus 5.5` (the model actually used); never `Co-Authored-By` (ADR-0022).
6. **Pull request:** title = the planned commit title from the issue, or one Conventional Commit for the capability when it covers several issues (it becomes the squash commit). The body follows `.github/pull_request_template.md`: `Closes #<issue>` for every issue it delivers, summary, checks run locally, the Definition of Done boxes (tick only what is true), exactly one manual-test box, and the area checks that apply. Required checks: `CI`, `PR title`, `PR checklist`, `GraphQL schema` (label `breaking-approved` only for an intended break); CodeRabbit threads must be resolved. No "Generated with Claude Code" footer.
7. **Review** ([docs/CODE-REVIEW.md](docs/CODE-REVIEW.md)): fill in the whole description when opening the pull request; review findings are enforced by the ruleset, not by a checkbox. CodeRabbit reviews only pull requests that change code: `apps/**`, `packages/**`, `services/**` or `infra/terraform/**` (ADR-0036). Pull requests that change only documentation, ADRs, `.github/**`, tool configuration, `scripts/**` or dependency versions get no CodeRabbit review. For a pull request that changes code, post a comment that contains only `@coderabbitai review` right after opening it: automatic reviews are off. Read its findings with `gh` (review threads, plus findings outside the diff in the review body), fix or answer each one on the same branch, reply naming the fix commit, and resolve the thread. Later pushes are not reviewed automatically: after pushing the fixes of a round, request `@coderabbitai review` once if any fixed finding was Critical or Major (or the owner treats it as such), or if commits add behaviour beyond the review fixes; Minor and Trivial fixes and answered findings need no new review. **Only the owner merges** (squash merge in the GitHub web UI); nothing is merged automatically.
8. **Autonomous feature work (ADR-0034).** Once the owner approves the plan of a feature, carry it through without asking per edit: branch, code and tests, local checks until green, commit, push, pull request, board, CodeRabbit round when the pull request changes code (fixes, replies, resolved threads), then a summary for the owner. Stop and ask at decisions the plan does not cover, at owner actions that are not done, before any command that uses AWS credentials (in a pull request the Terraform plan comes from CI), and at failures you cannot fix within the plan. `.claude/settings.json` still asks before edits to `.claude/**` and `.github/**` and denies `gh pr merge` and plain force pushes (`--force-with-lease` is allowed); do not try to work around it. The only other source of code changes is CodeRabbit "Fix comments", which the owner triggers per finding (ADR-0023): run `git pull --ff-only` before continuing on a branch and review its commits like any diff.

## Code rules

- TypeScript `strict` with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`; ESLint presets from `packages/config/eslint` (typescript-eslint strict and stylistic type-checked, react-hooks, accessibility plugins).
- **Prettier runs only in the pre-commit hook and in CI.** Never add format-on-save settings or Claude Code formatting hooks. Markdown is not formatted by Prettier.
- Tests ship in the same pull request as the code (ADR-0011). A bug fix starts with a failing test. Unit tests never call real AWS services or Bedrock.
- No `TODO` without an issue number. Follow-up work becomes a new issue.
- Packages never import from apps or services. `packages/domain` stays platform-neutral. dependency-cruiser enforces this in CI; a new rule gets a violation fixture in `scripts/fixtures/architecture/`, so `scripts/check-architecture.test.mjs` proves it fires.
- Exceptions in `knip.config.js` carry a comment saying why the finding is not real.
- UI: every interactive element has a `testID` and an accessibility label; strings live in components or constant modules, not in business logic.
- Logs never contain transcripts, audio URLs, tokens or other user content (ADR-0015).

## Dependencies

- Shared versions live in the pnpm `catalog` in `pnpm-workspace.yaml`; workspaces reference them with `catalog:`.
- Use caret or tilde ranges, never exact pins of fresh releases. `minimumReleaseAge` (3 days) blocks new versions: never bypass it and never add `minimumReleaseAgeExclude`.
- Routine updates come from Renovate ([renovate.json](renovate.json)): weekly pull requests grouped by area, the same 3-day release age. Expo SDK packages and React wait for approval in the Dependency Dashboard and are upgraded with `expo install --fix`.
- pnpm fails on dependency build scripts nobody decided on: record each decision in `allowBuilds` (`pnpm approve-builds '!pkg'` denies).
- `react` is pinned to the exact version the Expo SDK's React Native requires. TypeScript stays on `~6.0` until typescript-eslint supports TypeScript 7.
- A new dependency needs a reason and the alternatives considered in the pull request, and a license compatible with MIT.

## Environment

- Keep the repository outside iCloud-synced folders (Desktop, Documents): iCloud adds extended attributes that break Xcode code signing.
- Homebrew tap formulas need the Xcode Command Line Tools, not only Xcode. Local tools: `gitleaks` (brew), Terraform (`hashicorp/tap/terraform`), `tflint` (cask `terraform-linters/tap/tflint`; no longer in Homebrew core) and `trivy` (brew), for infrastructure checks.
- The mobile app runs as a development build (`expo-dev-client`), not in Expo Go.

## Architecture decisions

Each ADR in one line, as amended. Read the ADR before changing anything in its area. Index: [docs/adr/README.md](docs/adr/README.md).

| ADR | Decision |
|---|---|
| [0001](docs/adr/0001-monorepo-pnpm-turborepo.md) | One pnpm + Turborepo monorepo, TypeScript (strict, ESM) on Node 24; packages never import apps or services. |
| [0002](docs/adr/0002-serverless-aws-and-cost-guardrails.md) | Only pay-per-request or free AWS services in `eu-central-1`; budget alarm at 10 USD/month; no NAT, EC2, RDS or VPC Lambdas. |
| [0003](docs/adr/0003-terraform-infrastructure-as-code.md) | All infrastructure in Terraform (>= 1.10) with S3 state, dev and prod roots, OIDC for CI, secrets in SSM Parameter Store; DNS of `talktally.tybu.me` in Route 53. |
| [0004](docs/adr/0004-authentication-with-cognito.md) | Cognito user pool per environment, SRP sign-in with own screens via Amplify JS v6 (auth and api only), invite-only, demo account (Cognito group `demo` with configurable quotas, ADR-0039). |
| [0005](docs/adr/0005-graphql-api-with-appsync.md) | Schema-first AppSync GraphQL API with one routing Lambda resolver, generated types, owner-filtered subscriptions. |
| [0006](docs/adr/0006-dynamodb-single-table.md) | One on-demand DynamoDB table per environment, single-table design from DOMAIN access patterns, change sets in one transaction. |
| [0007](docs/adr/0007-voice-processing-pipeline.md) | Step Functions pipeline: presigned upload, S3 event, Transcribe `pl-PL`, Bedrock extraction, apply or review; audio archived, never auto-deleted. |
| [0008](docs/adr/0008-ai-proposes-changes-code-applies-them.md) | The model only proposes a Zod-validated change set; tested code applies it, auto-applies only confident safe operations, and supports undo. |
| [0009](docs/adr/0009-templates-over-fixed-domain-primitives.md) | Fixed domain primitives (work items, resources, metrics, plans, routines) configured by versioned templates; projects copy template seeds; the project dashboard shows the enabled modules (no template widgets yet). |
| [0010](docs/adr/0010-client-applications.md) | Web: Vite SPA with TanStack Router/Query, Tailwind and shadcn/ui, Electron-ready; mobile: Expo Router development build, iOS first; interim capture web app until then (ADR-0033). |
| [0011](docs/adr/0011-testing-strategy-and-quality-gates.md) | Test levels from Vitest unit to Playwright and Appium; tests in the same commit; coverage 90% for domain, 70% elsewhere, only going up. |
| [0012](docs/adr/0012-git-workflow-and-ci-cd.md) | Trunk-based, squash merge, one Conventional Commit per pull request (one capability, ADR-0036); lefthook locally; GitHub Actions with OIDC deploys to dev, approved prod. |
| [0013](docs/adr/0013-event-bus-for-domain-events-and-integrations.md) | One EventBridge bus per environment fed by DynamoDB Streams through Pipes; versioned domain events; integrations later, each with an ADR. |
| [0014](docs/adr/0014-mobile-distribution-and-device-testing.md) | EAS Build and Submit to TestFlight; Appium tests by `testID` on simulators nightly and on AWS Device Farm for releases. |
| [0015](docs/adr/0015-observability.md) | Powertools Logger and Metrics, X-Ray through the services' own tracing (no SDK, ADR-0038), correlation IDs from the clients to the Lambda logs and Sentry, SLOs, alarms by email through the account's alerts topic, no user content in logs. |
| [0016](docs/adr/0016-release-management-and-work-traceability.md) | GitHub Issues, milestones and a project board; release-please creates one product version and changelog; `0.x` until the MVP. |
| [0017](docs/adr/0017-code-quality-security-and-cost-checks.md) | Required CI checks: strict lint, dependency-cruiser, knip, CodeQL, gitleaks, trivy, Renovate, Scorecard, accessibility lint and axe; costs watched in AWS instead of Infracost (ADR-0029). |
| [0018](docs/adr/0018-change-notifications-through-the-event-bus.md) | Clients learn about changes through Streams → Pipes → bus → AppSync `publishChange` signals and refetch; at-least-once delivery. |
| [0019](docs/adr/0019-feature-size-and-splitting.md) | Commit and push the branch daily; a pull request delivers one capability end to end within about 1000 hand-written lines and is split by capability, not by layer (ADR-0036). |
| [0020](docs/adr/0020-schema-evolution-and-backward-compatibility.md) | Breaking changes follow expand → migrate → contract; the GraphQL schema only grows within a release; items carry `schemaVersion`. |
| [0021](docs/adr/0021-code-review-for-ai-written-code.md) | Three review layers: CI tools, CodeRabbit (pull requests that change code, ADR-0036), and the owner reading the full diff; only the owner merges. |
| [0022](docs/adr/0022-ai-assistance-commit-trailer.md) | Commits name the model with `Assisted-by: <model>`, not `Co-Authored-By`; AI use is stated in the README. |
| [0023](docs/adr/0023-coderabbit-review-cadence-and-fixes.md) | CodeRabbit reviews once when a pull request that changes code is opened (started by a comment, ADR-0036), again after fixes for Critical or Major findings; "Fix comments" triggered only by the owner per finding; other code-writing finishing touches off; no automatic merges. |
| [0024](docs/adr/0024-documentation-first-and-session-per-feature.md) | Sources in order: repository, official docs for the version in use, package code; nothing from memory; one Claude Code session per feature. |
| [0025](docs/adr/0025-release-please-with-a-github-app-token.md) | release-please runs with a GitHub App token kept in the `release` environment (main only); tags `vX.Y.Z`, title `chore: release X.Y.Z`, first release `0.1.0`. |
| [0026](docs/adr/0026-admin-access-with-iam-user-and-aws-login.md) | Daily admin access is an IAM user with passkey MFA and `aws login` (no access keys); no Identity Center or Organizations while on the free plan, so the credits stay. |
| [0027](docs/adr/0027-ci-access-to-aws-with-github-oidc-roles.md) | CI roles trust the immutable OIDC subject: `plan` for pull requests (ReadOnlyAccess minus user data), `deploy` only for the `dev` and `prod` environments (PowerUserAccess, workload IAM roles need the `talktally-workload-boundary` boundary). |
| [0028](docs/adr/0028-route-53-zone-for-the-app-subdomain.md) | Hostinger only registers `tybu.me`; Route 53 zones `tybu.me` (delegation only) and `talktally.tybu.me` live in the bootstrap stack with `prevent_destroy`; CI cannot touch the `tybu.me` zone, delete the app zone, change its DNSSEC or its NS/SOA records. |
| [0029](docs/adr/0029-terraform-pipeline-in-github-actions.md) | One Terraform workflow on every PR; required check `Terraform` sums fmt, validate, test, TFLint, Trivy (image by digest) and a masked dev plan comment; merge applies dev with a fresh plan; prod only static checks until F-65; no third-party cost tool, costs watched by AWS Budgets and Cost Anomaly Detection. |
| [0030](docs/adr/0030-extraction-model-nova-pro-with-forced-tool-use.md) | Extraction uses Amazon Nova Pro (`eu.amazon.nova-pro-v1:0`, Converse API) with a forced tool call and Zod validation instead of structured outputs; Claude is denied for the account; no auto-apply until the F-45 evaluation set; ambiguous statements become clarifications. |
| [0031](docs/adr/0031-audio-input-formats-and-recording-quality.md) | The pipeline accepts every Transcribe batch format (no conversion, `MediaFormat` from the content type) through a presigned POST limited by type and size; the upload carries the project ID as metadata (ADR-0039); the pipeline copies the upload to a key clients cannot write, reads the duration from the copy and reserves it against the daily quota with a conditional update before transcription; the mobile app records mono at the best quality it can; F-41 picks the settings. |
| [0032](docs/adr/0032-user-pool-settings-and-invitations.md) | Email is the username; deletion protection on; admin-only creation with `pnpm invite`; passwords of 15+ characters without composition rules; optional TOTP; Cognito default email (50/day) until an SES sender before F-63 or F-65; public SRP-only clients with 60-minute tokens and 30-day (web, capture) or 90-day (mobile) refresh tokens, rotated on every refresh. |
| [0033](docs/adr/0033-interim-web-capture-app.md) | Until the iOS app is on TestFlight, the separate web app `apps/capture` takes the mobile role: same API through `packages/client`, `MediaRecorder` in a type Transcribe accepts, no offline queue, own Cognito client `capture`, S3 + CloudFront on `capture.(dev.)talktally.tybu.me`, audio bucket CORS for its origins; voice path moved before the rest of M3; mobile features in the "iOS app" milestone; reviewed after F-46 and F-52. |
| [0034](docs/adr/0034-autonomous-feature-work-in-claude-code.md) | After the owner approves a feature's plan, Claude Code works through to the pull request and the CodeRabbit round without per-edit approval; `ask` only for `.claude/**` and `.github/**`; `gh pr merge` and plain force pushes denied; stops at uncovered decisions, owner actions, AWS-credential commands and failures it cannot fix. |
| [0035](docs/adr/0035-lambda-bundles-in-the-terraform-pipeline.md) | Each Lambda is bundled with esbuild (AWS SDK included) by a Terraform workflow job without AWS credentials; Terraform zips it with `archive_file` and deploys it by hash; the workflow also runs on changes to `services/`, `packages/` and `pnpm-lock.yaml`. |
| [0036](docs/adr/0036-lighter-pull-request-process.md) | One pull request = one capability end to end (about 1000 hand-written lines, split by capability, not layer); work-in-progress limit in WORKING-AGREEMENT; CodeRabbit only for pull requests that change `apps/`, `packages/`, `services/` or `infra/terraform/`, started by `@coderabbitai review` (`auto_review` off); ADRs for architecture only, working rules live in WORKING-AGREEMENT and CODE-REVIEW. |
| [0037](docs/adr/0037-web-hosting-and-deployment.md) | Web and capture apps on S3 + CloudFront through the `static-site` module (OAC, ACM in `us-east-1`, CloudFront Function SPA fallback, strict CSP); after the dev apply a job without credentials builds the app, the deploy job uploads it with `config.json` from the Terraform outputs, and a Playwright + axe smoke test runs; Playwright against the MSW mocks in PR CI. |
| [0038](docs/adr/0038-tracing-without-the-x-ray-sdk-and-alerts.md) | No tracing SDK until OpenTelemetry is needed (X-Ray SDK ends 2027-02-25); clients send `x-correlation-id` (UUID, else AppSync's trace ID), the Lambda logs it with `xray_trace_id`, unexpected API errors go to Sentry tagged with it; alarms (Lambda errors, AppSync 5xx, dead-letter queues) in dev and prod email through the bootstrap topic `talktally-alerts`; one dashboard per environment. |
| [0039](docs/adr/0039-entry-upload-contract-and-demo-quotas.md) | Demo account = Cognito group `demo`, its quotas from the Terraform-set `DEMO_QUOTAS` (default quotas from `packages/domain`), exposed as `Me.quotas`; the upload POST fixes key, `Content-Type`, `x-amz-meta-project-id` and a size of `maxAudioSecondsPerEntry × 192 kB` + 1 MiB for 15 minutes; `createEntryUpload` writes the `UPLOADING` entry and today's usage in one transaction (`QuotaExceeded` while the daily dictation limit is used up); `uploads/` expires after a day, `users/` moves to Deep Archive after 30 days. |

## Owner actions

Some features need something only the owner can do (accounts, DNS, recordings). The list is in [docs/ROADMAP.md](docs/ROADMAP.md#owner-actions).

- Check it before starting each feature. If the feature needs an action that is not done, say so and stop.
- Remind the owner early about upcoming actions, especially the long-running ones: the Mend Renovate app before F-05b, real renovation dictations (3 before F-14, 20+ before F-45), the Apple Developer Program before F-24, the manual upgrade to the AWS paid plan before the free plan ends (ADR-0026).
