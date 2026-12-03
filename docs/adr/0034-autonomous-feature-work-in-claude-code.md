# ADR-0034: Autonomous feature work in Claude Code

- Status: Accepted, amended by [ADR-0036](0036-lighter-pull-request-process.md)
- Date: 2026-12-03
- Amends: [ADR-0021](0021-code-review-for-ai-written-code.md) (every change to a code file approved one by one) and [ADR-0023](0023-coderabbit-review-cadence-and-fixes.md) (findings that change behaviour are fixed in Claude Code with each edit approved)

## Context

ADR-0021 requires the owner to approve every change to a code file one by one. `.claude/settings.json` enforces it with `ask` rules for 18 file patterns, in every permission mode. After a month of work the rule costs more than it gives:

- A feature needs dozens of approvals. The owner approves each edit out of the context of the whole change, so the real review happens anyway in the pull request, where the owner reads the full diff (ADR-0021, layer 3).
- Every prompt stops the work. Claude Code cannot carry a feature from the agreed plan to an open pull request while the owner is away, although the plan is already approved and every later step is checked by CI, CodeRabbit and the owner.

The owner asked (2026-12-03) for Claude Code to work through a whole feature and open the pull request without approvals along the way.

What still protects `main` without per-edit approval:

- The `main` ruleset: pull request required, required status checks, code scanning, linear history, no force push, no deletion, no bypass actors.
- CI, CodeRabbit and the owner's review of the full diff; only the owner merges.

What per-edit approval also protected, because it takes effect **before** the owner reviews the pull request:

- `.claude/**`: Claude Code's own settings and permission rules. An edit there could widen Claude Code's permissions.
- `.github/**`: workflows run on a pull request from a branch of this repository with the repository secrets, and the Terraform job assumes the AWS `plan` role through OIDC (ADR-0027, ADR-0029).
- Merging: `gh` uses the owner's account, which may merge once the required checks pass.

Claude Code evaluates permission rules in the order deny, ask, allow, across all settings scopes; the first match decides ([permissions](https://code.claude.com/docs/en/permissions)). A local `allow` therefore cannot override a project `ask` rule, so the change must be made in the project settings.

## Decision

**The loop of one feature.** The owner approves the plan of a feature (CLAUDE.md: a plan with a recommended option, questions at decision points). Claude Code then works without approval prompts for file edits:

1. Branch, board card to In progress.
2. Code and tests, local checks (lint, typecheck, test, build, architecture, unused code) until they pass.
3. Commits, push, pull request with the full description, board card to In review.
4. CodeRabbit review as ADR-0023 says, fixes or answers for every finding, replies naming the fix commits, resolved threads, a new review when the cadence requires one.
5. A summary for the owner: what changed, what was decided along the way, what is left.

**Where Claude Code stops and asks:**

- a decision the approved plan does not cover (design, a choice at ADR level, a dependency that was not in the plan);
- an owner action from the roadmap that is not done;
- a command that uses AWS credentials (Terraform `init` with the S3 backend, `plan`, `apply`, `import`; the AWS CLI; `pnpm invite`). In a pull request the Terraform plan comes from CI;
- a failure it cannot fix within the plan;
- the merge, which stays with the owner.

**Permission rules in `.claude/settings.json`:**

- `ask` only for `Edit(/.claude/**)` and `Edit(/.github/**)`. `Edit` rules cover every built-in tool that writes files.
- `deny` for `gh pr merge` and for plain force pushes (`--force`, `-f`). `--force-with-lease` stays allowed for rebasing a branch on `origin/main`.
- Bash commands keep the permission mode the owner chooses for the session.

The other authoring rules of ADR-0021 stay: the model (Claude Opus 5.5 or more capable), the `Assisted-by` trailer (ADR-0022), documentation first and one session per feature (ADR-0024). Findings that change behaviour, tests, architecture or security are still fixed in Claude Code, now without per-edit approval; CodeRabbit "Fix comments" stays an owner-triggered option per finding (ADR-0023).

## Consequences

- The owner's time goes to the plan and to the pull request review instead of individual edits. Claude Code can finish a feature while the owner is away.
- The owner no longer sees each line as it is written; the pull request diff is the place to read the code. ADR-0019 keeps a feature to about two days of work, so the diff stays readable.
- Mistakes are found later: by local checks before the push, then CI, CodeRabbit and the owner, instead of at the edit.
- Changes to Claude Code's settings and to CI workflows still need the owner's approval for each edit.
- Bash rules match commands only in the forms they name; other forms (for example `git -C <dir> push --force`) do not match ([permissions](https://code.claude.com/docs/en/permissions)). The deny rules catch mistakes, they are not a security boundary. The `main` ruleset is the hard boundary for pushes; for merges it is the deny rule and the instruction in CLAUDE.md.
- The README no longer says that every edit is approved one by one; it says that the owner approves the plan and reviews the full diff.

## Alternatives considered

- **Keep per-edit approval (ADR-0021 as written):** the owner sees every line twice, but no feature progresses without the owner at the keyboard.
- **No `ask` rules at all:** also removes the approval for `.claude/**` and `.github/**`, so Claude Code could widen its own permissions or change a workflow that runs with secrets and AWS access before the owner reviews it.
- **Also ask for Terraform files (`infra/**`):** Terraform changes reach AWS only after the merge (ADR-0029), and the plan in a pull request runs with a read-only role, so the pull request review is enough.
- **Remove the rules only locally:** a local `allow` cannot override a project `ask`, an uncommitted change to the project file follows every branch, and the published rules would no longer describe how the code is written.
- **`bypassPermissions` mode:** skips every prompt, including writes to `.git` and `.claude`; the documentation recommends it only for isolated environments such as containers ([permission modes](https://code.claude.com/docs/en/permission-modes)).
