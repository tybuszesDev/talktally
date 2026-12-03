# ADR-0036: Lighter pull request process

- Status: Accepted
- Date: 2026-12-03
- Amends: [ADR-0012](0012-git-workflow-and-ci-cd.md) (one feature = one commit), [ADR-0019](0019-feature-size-and-splitting.md) (split after about two days), [ADR-0021](0021-code-review-for-ai-written-code.md) (CodeRabbit reviews every pull request), [ADR-0023](0023-coderabbit-review-cadence-and-fixes.md) (one automatic review when a pull request is opened) and [ADR-0034](0034-autonomous-feature-work-in-claude-code.md) (a CodeRabbit round in every feature loop)

## Context

After four weeks and 15 pull requests the project has no screen a user can open. M0 and M1 were planned as foundation work, but the pace stays slow in M2 because every pull request has a fixed cost, whatever its size:

- **Small pull requests split by layer.** ADR-0019 splits a feature that takes more than about two days. F-21 became four pull requests (table, schema, resolver Lambda, AppSync API), none of which a user can see. The next user-visible step, sign-in on the web, would take three more (F-21d, F-22, F-23).
- **One pull request in review at a time.** Work waits for the owner's review even when it is independent.
- **A CodeRabbit round on every pull request**, including documentation and CI changes. Since 2026-12-01 CodeRabbit no longer reviews this repository automatically: "This repository does not receive automatic reviews because it has fewer than 10 stars" (#108). Public repositories with less than 10 stars need reviews started by hand, with **Trigger review** in the CodeRabbit status comment or with `@coderabbitai review` ([plans](https://docs.coderabbit.ai/management/plans)). The free plan also limits reviews per time window: on 2026-12-03 four pull requests opened within minutes (#125–#128) and the fourth trigger got "Review limit reached".
- **An ADR for every decision**, including working rules. About ten of the ADRs describe how we work (git, review, sessions, commit trailers) rather than the system.

`@coderabbitai review` reviews the commits pushed since CodeRabbit's last review, must stand alone on its line, and works whether or not automatic reviews are enabled ([review commands](https://docs.coderabbit.ai/reference/review-commands)). To stop automatic reviews entirely, the documentation says to set `enabled: false`, keep `labels` and `description_keyword` empty and use the manual commands ([when reviews run](https://docs.coderabbit.ai/pr-reviews/when-reviews-run)).

The owner decided on 2026-12-03 to keep the safety nets that run by themselves (CI, the `main` ruleset, the owner's reading of the full diff) and to cut the manual cost of each pull request.

## Decision

**1. One pull request delivers one capability end to end.**

- A pull request delivers something that works end to end, for example "sign-in on the web works on `dev`". It may cover several roadmap features and closes all of their issues (`Closes #107`, `Closes #14`, `Closes #15`).
- Its size limit is about **1000 lines of hand-written code and tests**. Generated code, the lockfile and snapshots do not count.
- A capability above the limit is split into smaller capabilities, each working end to end, never into layers (table, API, client, UI).
- The title is one Conventional Commit for the capability. `main` still gets one squash commit per pull request.
- One issue per roadmap feature stays (ADR-0016), and so do daily commits and pushes of the branch (ADR-0019).

**2. At most two pull requests wait for review**, plus one feature in progress.

**3. CodeRabbit reviews pull requests that change code.**

- Code means `apps/**`, `packages/**`, `services/**` and `infra/terraform/**`. A pull request that changes any of these gets a review, even if it changes other files too.
- No CodeRabbit review for pull requests that change only documentation and ADRs, `.github/**` and CI, tool configuration, `scripts/**`, dependency versions, or release-please pull requests. CI and the owner's review cover them.
- Right after opening a pull request that changes code (or marking it ready for review), Claude posts a comment that contains only `@coderabbitai review`.
- The later reviews follow ADR-0023 unchanged: after fixes for Critical or Major findings, or after commits that add behaviour beyond the review fixes. The owner can request a review of any pull request at any time.
- `.coderabbit.yaml` sets `reviews.auto_review.enabled: false`, so the configuration says what happens whatever the star count.

**4. ADRs record architecture decisions only.**

- An ADR is written for technology and AWS service choices, the data model, API and schema contracts, security and cost.
- Working rules (pull request size, review, work in progress, the board, sessions) live in [WORKING-AGREEMENT](../WORKING-AGREEMENT.md) and [CODE-REVIEW](../CODE-REVIEW.md). They change with an ordinary documentation pull request, without an ADR.
- This is the last ADR about the process. The earlier ones stay as the record of how the rules came about; where a working-rule document and an older process ADR disagree, the document wins.

## Consequences

- Fewer pull requests per capability, so fewer descriptions, board moves, CodeRabbit rounds and release-please entries. The release notes name capabilities instead of layers.
- A pull request is bigger, and the owner reads up to about 1000 lines at once instead of a few hundred. Splitting by capability keeps each one testable on `dev`.
- A capability is merged only when it works end to end, so half-finished layers no longer reach `main` and wait there.
- Pull requests that change only documentation, CI or dependencies get no independent AI review. Workflow security (actions pinned by SHA, least privilege, untrusted input through environment variables) is checked by Scorecard, CodeQL and the owner.
- The `main` ruleset cannot tell a pull request that should have been reviewed from one without findings, so before merging a pull request that changes code, the owner checks that CodeRabbit reviewed it.
- Two pull requests in review may need a rebase after the first one is merged.
- Working rules change faster, without ADR history. Their history is the git log of the working-rule documents.

## Alternatives considered

- **Start every review by hand but keep reviewing every pull request:** keeps a CodeRabbit round on documentation and CI changes, where it found little, and uses up the free plan's review limit.
- **CodeRabbit only for domain logic, resolvers, the pipeline and security-related Terraform:** fewer reviews, but UI and client code would get no independent review. The owner wants it for all code.
- **A limit of about 500 lines:** easier to read, but the fixed cost per pull request comes back.
- **No size limit:** one pull request per capability whatever its size; a diff the owner cannot read carefully.
- **Keep ADRs for working rules:** each process change costs an ADR, an index entry and status lines on the ADRs it amends.
