# Working agreement

- Status: Accepted 2026-11-05
- Related: [ROADMAP](ROADMAP.md), [ADR-0011](adr/0011-testing-strategy-and-quality-gates.md) (tests), [ADR-0012](adr/0012-git-workflow-and-ci-cd.md) and [ADR-0019](adr/0019-feature-size-and-splitting.md) (git), [ADR-0016](adr/0016-release-management-and-work-traceability.md) (issues and releases), [ADR-0017](adr/0017-code-quality-security-and-cost-checks.md) (CI checks), [ADR-0020](adr/0020-schema-evolution-and-backward-compatibility.md) (schema evolution), [ADR-0021](adr/0021-code-review-for-ai-written-code.md) (code review), [ADR-0036](adr/0036-lighter-pull-request-process.md) (lighter pull request process)

How a piece of work moves from an idea to production, and what "ready" and "done" mean.

These are working rules. They change with an ordinary documentation pull request, without an ADR; architecture decisions still get one ([ADR-0036](adr/0036-lighter-pull-request-process.md)).

## Flow on the project board

| Column | The card is here when |
|---|---|
| Backlog | The issue exists |
| Ready | The [Definition of Ready](#definition-of-ready) is met |
| In progress | A branch for the issue exists |
| In review | A pull request is open and CI is green |
| Done | The [Definition of Done](#definition-of-done-feature) is met: merged and deployed |

At most five pull requests wait for review at a time, and at most five features are in progress. A feature that builds on an open pull request branches from it and opens its pull request against that branch; after the first one is merged, the branch is rebased onto `main` and its pull request retargeted. (Raised from two and one on 2026-12-13: CodeRabbit allows one review per hour, and the owner reviews several pull requests in one sitting.)

## Authoring rules

Most code is written by Claude Code under the owner's supervision ([ADR-0021](adr/0021-code-review-for-ai-written-code.md)).

1. Code is written with Claude Opus 5.5 or a more capable model. The model is named in an `Assisted-by` commit trailer, for example `Assisted-by: Claude Opus 5.5` ([ADR-0022](adr/0022-ai-assistance-commit-trailer.md)).
2. The owner approves the plan of each feature. Claude Code then works through to the pull request and, when it changes code, its CodeRabbit round without per-edit approval, except for edits to `.claude/**` and `.github/**`, and stops at decisions the plan does not cover, owner actions and commands that use AWS credentials ([ADR-0034](adr/0034-autonomous-feature-work-in-claude-code.md)).
3. Only the owner merges pull requests.

## Definition of Ready

An issue moves from Backlog to Ready when:

1. The goal and the acceptance criteria are concrete and testable.
2. Every feature it depends on is Done.
3. The owner actions it needs are done ([ROADMAP](ROADMAP.md#owner-actions)).
4. It fits in one pull request of about 1000 lines of hand-written code and tests (generated code, the lockfile and snapshots do not count). A pull request delivers one capability that works end to end and may cover several issues. A larger capability is split into smaller capabilities, each working end to end, never into layers such as table, API, client and UI.
5. For UI work: the screens and their states (empty, loading, error, offline) are listed in the issue.
6. Open questions are answered. If the work needs a new architecture decision, the ADR is written first.

## Definition of Done (feature)

A pull request, and the features it delivers, is Done when all of the following are true.

**Scope**

1. Every acceptance criterion in the issues it delivers is checked.
2. The change stays inside those issues. Follow-up work is filed as new issues; no `TODO` without an issue number.

**Quality**

3. Tests from [ADR-0011](adr/0011-testing-strategy-and-quality-gates.md) are in the same pull request. A bug fix starts with a failing test. Coverage thresholds hold.
4. All CI checks are green ([ADR-0017](adr/0017-code-quality-security-and-cost-checks.md)).
5. The pull request is reviewed in three layers ([ADR-0021](adr/0021-code-review-for-ai-written-code.md)): CI tools, CodeRabbit, and the owner reading the full diff. CodeRabbit reviews only pull requests that change code (`apps/**`, `packages/**`, `services/**`, `infra/terraform/**`); Claude starts its first review with a `@coderabbitai review` comment right after opening such a pull request ([ADR-0036](adr/0036-lighter-pull-request-process.md)). Every finding is fixed or answered in the pull request. How CodeRabbit runs and how findings are handled: [CODE-REVIEW](CODE-REVIEW.md).

**Product**

6. The change is deployed to `dev` (from M1). Smoke tests pass there.
7. **Manual test is required.** The pull request template has two checkboxes, and exactly one must be ticked:
   - "Manually tested on `dev`", followed by what was checked;
   - "No user-visible change; verified by CI and smoke tests".

   A CI check blocks the merge until one of them and every Definition of Done box are ticked.

**Documentation and history**

8. Documentation that describes the changed behaviour is updated. A new architecture decision has its ADR; the template's "a new decision has its ADR" means the same.
9. The squash commit title is a Conventional Commit written for release notes. The pull request follows the template and contains `Closes #<issue>` for every issue it delivers.
10. The issues are closed by the merge and their cards are in Done.

## Additional checks by area

Apply each row whose area the change touches.

| Area | Additional checks |
|---|---|
| **UI (web, capture or mobile)** | Screenshots of a small and a large screen in the pull request; [DESIGN](DESIGN.md) checklist; no serious or critical axe violations; `testID` and accessibility labels; empty, loading, error and offline states |
| **GraphQL schema** | Expand → migrate → contract ([ADR-0020](adr/0020-schema-evolution-and-backward-compatibility.md)): within a release the schema only grows; removal only after deprecation and a raised `minimumClientVersion`; the schema diff check passes. Generated code is up to date |
| **DynamoDB data** | New access patterns are added to [DOMAIN](DOMAIN.md). Changed item shapes raise `schemaVersion`, old versions stay readable, and migrations are idempotent with a dry run ([ADR-0020](adr/0020-schema-evolution-and-backward-compatibility.md)) |
| **Auth, IAM, resolvers, subscriptions** | Cross-user authorization tests; `/security-review`; [SECURITY-MODEL](SECURITY-MODEL.md) updated when a threat or control changes |
| **Infrastructure** | Terraform plan reviewed, including the cost of new resource types; a new paid service requires an ADR; tags present; apply succeeded |
| **Backend function or pipeline step** | Structured logs with the correlation ID and no user content; a metric or alarm for each new failure mode; retries and idempotency considered |
| **AI prompt or model** | Prompt version increased; evaluation set run; report added to `docs/evals/`. The new version may not be worse than the previous report by more than 2 percentage points in **precision** (share of proposed changes that are correct) or **recall** (share of expected changes that were found) |
| **Capture** | When a change adds or changes recording: recording checked in Chrome on a computer and in Safari on the iPhone, in a tab and from the home screen ([ADR-0033](adr/0033-interim-web-capture-app.md)) |
| **Mobile** | Runs on the smallest and the largest supported iPhone simulator; a new native module means a new development build; permission texts are correct |
| **New dependency** | The pull request explains why it is needed and what alternatives were considered; its license is compatible with MIT |

## Definition of Done (milestone)

1. Every issue of the milestone is Done, or moved to another milestone with a reason.
2. The release pull request is reviewed: the changelog reads well for users. Merging it creates the tag and the GitHub Release.
3. From M6: prod is deployed after approval, and smoke tests pass on prod.
4. From M2: a TestFlight build of the release is installed and checked on the owner's iPhone, once F-24 has produced the first TestFlight build. Until then, the capture app of the release is checked on dev in Chrome on a computer and in Safari on the owner's iPhone ([ADR-0033](adr/0033-interim-web-capture-app.md)).
5. Actual AWS cost compared with the estimate in [ADR-0002](adr/0002-serverless-aws-and-cost-guardrails.md) and noted in the release notes.
6. README and ROADMAP reflect the new state; the demo still works.
7. A short retrospective (what worked, what to change) is added to the release notes.

## Pull request checklist

The [pull request template](../.github/pull_request_template.md) mirrors the feature Definition of Done, contains the two manual-test checkboxes, and lists the area checks as optional items. The `PR checklist` check ([scripts/check-pr-checklist.mjs](../scripts/check-pr-checklist.mjs)) reads the pull request description and fails while a Definition of Done box is unticked, while not exactly one manual-test box is ticked, or when `Closes #<issue>` is missing. Until the `dev` environment exists (M1), "manually tested" means tested locally. Items that can only be true after the merge (deployed to `dev`, issue closed, card in Done) are not in the template. Review findings are not a checkbox either, because they arrive after the pull request is opened: the `main` ruleset blocks the merge while a review thread is unresolved, and the owner checks findings outside the diff before merging. A description filled in completely when the pull request is opened passes the check right away.
