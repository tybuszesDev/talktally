# ADR-0035: CodeRabbit reviews started by a comment

- Status: Accepted
- Date: 2026-12-03
- Amends: [ADR-0023](0023-coderabbit-review-cadence-and-fixes.md) (CodeRabbit reviews a pull request automatically once, when it is opened)

## Context

ADR-0023 relies on one automatic CodeRabbit review when a pull request is opened. Since 2026-12-01 that review no longer starts. CodeRabbit's comment on #108 said: "This repository does not receive automatic reviews because it has fewer than 10 stars." The CodeRabbit plans page states the rule: public repositories with less than 10 stars need reviews triggered manually, with **Trigger review** in the CodeRabbit status comment or with `@coderabbitai review` ([plans](https://docs.coderabbit.ai/management/plans)). The repository has no stars.

`@coderabbitai review` reviews the commits pushed since CodeRabbit's last review and works whether or not automatic reviews are enabled. It must stand alone on its line in the comment ([review commands](https://docs.coderabbit.ai/reference/review-commands)). Pull requests #108 and #124 were reviewed this way.

The owner decided on 2026-12-01 to keep the cadence of ADR-0023 and change only how a review starts.

## Decision

- Right after opening a pull request (or marking a draft ready for review), Claude posts a comment that contains only `@coderabbitai review`. That starts the first review.
- The later reviews follow ADR-0023 unchanged. After the fix commits of a round, Claude posts `@coderabbitai review` once if a fixed finding was Critical or Major (or the owner treats it as such), or if commits add behaviour beyond the review fixes. Minor and Trivial fixes and answered findings need no new review. The owner can request a review at any time.
- `.coderabbit.yaml` keeps `reviews.auto_review.enabled: true` and `auto_incremental_review: false`, with a comment that points to this ADR. If the repository reaches 10 stars, the first review starts automatically again; the command then reviews only commits the automatic review did not cover, so the rule above needs no change.
- Pull requests that Claude does not open (Renovate, release-please, the owner's own) get a CodeRabbit review only when someone posts the command. Whether Renovate pull requests should be reviewed stays open in #82.

## Consequences

- Opening a pull request and posting the command are one step of the feature loop ([ADR-0034](0034-autonomous-feature-work-in-claude-code.md)). A pull request without the comment has no CodeRabbit review.
- The `main` ruleset blocks a merge only while a review thread is unresolved, so a pull request that was never reviewed can be merged. Before merging, the owner checks that CodeRabbit reviewed the pull request.
- Renovate and release-please pull requests are no longer reviewed by CodeRabbit unless someone asks; CI still runs on them.
- The documentation describes one way to start a review, whatever the star count.

## Alternatives considered

- **Set `auto_review.enabled: false`:** the configuration would say exactly what happens whatever the star count, but it changes more than how the first review starts, and a tenth star would not bring the automatic review back without another change.
- **The owner starts every review:** the owner would have to watch every new pull request, while Claude opens it and can post the command in the same step.
- **Trigger review in the status comment:** the same effect, but it needs a person in the browser.
- **Labels or a description keyword (`auto_review.labels`, `auto_review.description_keyword`):** they opt pull requests in when automatic reviews are disabled in the configuration; for repositories under the star limit the documentation names only the button and the commands.
