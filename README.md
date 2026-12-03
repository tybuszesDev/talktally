# TalkTally

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/tybuszesDev/talktally/badge)](https://scorecard.dev/viewer/?uri=github.com/tybuszesDev/talktally)

> You talk, it tallies.

A voice-first tracker for the projects in your life. At the end of the day you talk to your phone; TalkTally turns what you said into updated tasks, inventory and progress, and shows you a plan for today.

> **Status:** early development, milestone M0 Foundation. There is no usable app yet. Progress is tracked on the [project board](https://github.com/users/tybuszesDev/projects/1) and in the [roadmap](docs/ROADMAP.md).

## Why

Keeping track of a renovation, a side project or a sales pipeline means forms, spreadsheets and task apps, and nobody wants to fill in tables at the end of a day on a building site. Talking is the lowest-friction input; structuring is what software is good at.

Example dictation for a *Renovation* project (in Polish):

> "Zużyłem 4 kleje Atlas, położyłem 3 m² płytek, naprawiłem wczorajszy problem z hydrauliką, muszę kupić silikon sanitarny."

TalkTally proposes: tile adhesive −4 bags, tiles laid +3 m², "Fix plumbing leak" done, new purchase "Buy sanitary silicone". Confident changes are applied, unclear ones become questions ("Atlas Plus or Atlas Geoflex?"), and every change can be undone.

## How it works

- **Mobile app** (Expo, iOS first): today's plan, dictation, review of proposed changes.
- **Web app** (Vite + React): projects, tables, inventory, metrics, history and undo.
- **Backend** (serverless AWS, Terraform): Cognito, AppSync GraphQL with live subscriptions, DynamoDB, a Step Functions pipeline with Amazon Transcribe and Amazon Nova on Amazon Bedrock.
- **AI proposes, code applies:** the model returns a validated change set; deterministic, tested code applies it ([ADR-0008](docs/adr/0008-ai-proposes-changes-code-applies-them.md)).
- Running cost target: under 10 USD per month for one active user ([ADR-0002](docs/adr/0002-serverless-aws-and-cost-guardrails.md)).

## Documentation

| Document | Content |
|---|---|
| [Vision](docs/VISION.md) | Problem, users, core loop, scope |
| [Architecture](docs/ARCHITECTURE.md) | System context, main flows, environments |
| [Domain](docs/DOMAIN.md) | Domain model and access patterns |
| [Design](docs/DESIGN.md) | UI principles, tokens, accessibility |
| [Security model](docs/SECURITY-MODEL.md) | Assets, threats and mitigations, privacy |
| [Roadmap](docs/ROADMAP.md) | Milestones and features |
| [Working agreement](docs/WORKING-AGREEMENT.md) | Definition of Ready and Done, checks by area |
| [Code review](docs/CODE-REVIEW.md) | Review layers, CodeRabbit rules, merging |
| [Architecture decisions](docs/adr/README.md) | 34 ADRs |

## How this project is built

This is a portfolio project built by one developer with an AI coding assistant:

- Most code is written by [Claude Code](https://claude.com/claude-code) (Claude Opus 5.5 or a more capable model) under the owner's supervision.
- The owner approves the plan of each feature; the assistant then writes the code, runs the checks and opens the pull request, and the owner reads the full diff before merging. Changes to the assistant's own settings and to CI workflows are still approved edit by edit ([ADR-0034](docs/adr/0034-autonomous-feature-work-in-claude-code.md)).
- Each commit names the model in an `Assisted-by` trailer ([ADR-0022](docs/adr/0022-ai-assistance-commit-trailer.md)).
- The assistant works from the official documentation of the tool versions in use, not from memory: version-specific library docs come from [Context7](https://context7.com) through its MCP server, with the documentation sites as the fallback. Each feature starts in a fresh session ([ADR-0024](docs/adr/0024-documentation-first-and-session-per-feature.md)).
- Planning came first: vision, ADRs, domain model and roadmap were written and accepted before any code.

## Code review

Because most code is written by an AI assistant, every pull request is reviewed in three layers ([ADR-0021](docs/adr/0021-code-review-for-ai-written-code.md)):

1. **CI tools:** lint, typecheck, tests and build, architecture rules and unused code, a secret scan, CodeQL code scanning, a Conventional Commit title, and a description that follows the Definition of Done template.
2. **[CodeRabbit](https://coderabbit.ai)**, an independent AI reviewer from another vendor. It reviews each pull request that changes code once when it is opened, and again after fixes for critical or major findings, and is tuned to report real problems only. Pull requests that change only documentation, CI or dependencies are covered by CI and the owner ([ADR-0036](docs/adr/0036-lighter-pull-request-process.md)). Every finding is fixed or answered, and open review threads block the merge. The owner can let CodeRabbit fix a small finding itself; it never merges and its other code-writing features are off ([ADR-0023](docs/adr/0023-coderabbit-review-cadence-and-fixes.md)). Automatic reviews are off: the assistant requests each review with a comment.
3. **The owner** reads the full diff and is the only one who merges.

Details, including how findings are handled and the CodeRabbit commands: [docs/CODE-REVIEW.md](docs/CODE-REVIEW.md).

## Getting started

See [CONTRIBUTING.md](CONTRIBUTING.md) for prerequisites, setup and the local workflow.

## Security

Please report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).

Automated checks ([ADR-0017](docs/adr/0017-code-quality-security-and-cost-checks.md)):

- **[CodeQL](https://codeql.github.com)** scans the TypeScript code and the GitHub Actions workflows on every pull request, on `main` and weekly. New high or critical security alerts and new error-level alerts block the merge.
- **[gitleaks](https://github.com/gitleaks/gitleaks)** scans the commits of every pull request and push to `main` for secrets, and the staged changes before every commit.
- **[Renovate](https://docs.renovatebot.com)** (the Mend Renovate app) opens dependency updates once a week, grouped by area, and security updates right away. New versions are proposed and installed only after they are 3 days old.
- **[OpenSSF Scorecard](https://scorecard.dev)** rates the security practices of the repository on `main` and weekly; the result is the badge at the top.

## License

[MIT](LICENSE) © 2026 Łukasz Tybuszewski
