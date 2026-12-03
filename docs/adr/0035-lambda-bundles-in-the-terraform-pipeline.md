# ADR-0035: Lambda bundles in the Terraform pipeline

- Status: Accepted
- Date: 2026-12-03
- Amends: [ADR-0003](0003-terraform-infrastructure-as-code.md) (who makes the zip of a Lambda function) and [ADR-0029](0029-terraform-pipeline-in-github-actions.md) (when the Terraform workflow runs and which jobs it has)

## Context

F-21c adds the first Lambda function, the resolver of the GraphQL API in `services/api`. ADR-0003 says: "CI builds each function with esbuild into a zip; Terraform deploys it with `source_code_hash`, so code changes trigger updates." It does not say which job builds it, how the zip reaches Terraform, or when the Terraform workflow runs. Facts that shape the details:

- **The workflow runs only on Terraform changes.** ADR-0029 runs the plan and the apply when `infra/terraform/` or the workflow changes. A change to the function's code, to `packages/domain` (bundled into it) or to a dependency in `pnpm-lock.yaml` changes the deployed code without touching `infra/terraform/`, so main would hold code that dev never gets.
- **Installing dependencies runs their code.** `pnpm install` and the build run code from npm packages. The plan job holds AWS credentials of the plan role. ADR-0027 already denies that role reads of user data because "Pull request jobs may run code from dependency updates".
- **`source_code_hash` is only a trigger.** "User-defined hash of the source code package file. Use this argument to trigger updates when the local function source code changes. This is a synthetic argument tracked only by the AWS provider" ([aws_lambda_function, provider 6.72](https://github.com/hashicorp/terraform-provider-aws/blob/v6.72.0/website/docs/r/lambda_function.html.markdown)). If the same code gave a different zip, every plan would show a change.
- **The `archive_file` data source zips deterministically.** Its zip writer sets every entry's time to a fixed zero value (`fh.SetModTime(time.Time{})` in `zip_archiver.go`), and `output_file_mode` "will ensure that cross platform usage of this module will not vary the modes of archived files (and ultimately checksums)" ([archive provider, `archive_file`](https://github.com/hashicorp/terraform-provider-archive/blob/main/docs/data-sources/file.md)). "The archive is built during the terraform plan, so you must persist the archive through to the terraform apply"; in this pipeline the apply runs in the same job as its plan.
- **The tests mock providers.** `terraform test` with `mock_provider "archive"` needs no bundle, so the static checks stay as they are.
- **The Lambda runtime has its own AWS SDK**, of whatever version AWS installed. Powertools documents an ESM bundle with a `createRequire` banner for CommonJS dependencies ([Powertools upgrade guide](https://docs.aws.amazon.com/powertools/typescript/latest/upgrade/)).

## Decision

**Bundle.** Each function in `services/<name>` has a `build` script that bundles it with esbuild into `services/<name>/dist/index.mjs`: ESM for Node.js 24, the Powertools banner, whitespace and syntax minified but identifiers kept, so stack traces in the logs stay readable without source maps. The bundle includes the AWS SDK: the deployed SDK is the one the tests ran with.

**Zip.** Terraform zips the bundle with the `archive_file` data source of `hashicorp/archive`, with `output_file_mode = "0644"`, and passes `output_base64sha256` as `source_code_hash`. The zip goes to `infra/terraform/envs/<env>/build/`, which git ignores.

**Workflow (`terraform.yml`).**

- It runs, besides on `infra/terraform/` and the workflow, on changes to `services/`, `packages/` and `pnpm-lock.yaml`: everything that can end up in a bundle. The job "Detect Terraform changes" uses the same paths, and so does the `paths` filter of pushes to `main`.
- A new job **Build Lambda bundles** installs the dependencies and runs the `build` script of every workspace in `services/`. It has `contents: read` and no AWS credentials. It uploads `services/*/dist/index.mjs` as an artifact kept for one day.
- **Plan dev** and **Apply dev** download the artifact before `terraform plan`. Neither runs `pnpm install` or any package code. The required check **Terraform** also requires the build job.
- **Terraform checks** stay without a bundle: the tests mock the archive provider.

## Consequences

- A merged change to a function's code, to a bundled package or to a dependency reaches dev by the same apply as an infrastructure change, and its pull request shows the code update in the plan comment (a new `source_code_hash`).
- Dependency code runs only in a job without AWS credentials.
- Pull requests that change only `packages/` or the lockfile run the Terraform jobs too. When the bundle did not change, the plan shows no changes.
- A new function needs only its `build` script and its Terraform resources; the artifact picks up its bundle by the `services/*/dist/` pattern.
- The archive provider is a second provider in the dev root module, and its version is locked like the AWS provider.

## Alternatives considered

- **Build in the plan and apply jobs:** one job less, but dependency code would run next to AWS credentials.
- **Zip with a pnpm script and deploy it with `filebase64sha256`:** no extra provider, but another dev dependency to make deterministic zips, and `terraform test` would need a zip on disk.
- **The `archive_file` resource instead of the data source:** builds at apply time, meant for "a multi-phase CI or build server context" where the plan file and the zip are not kept. Here each apply plans again in the same job.
- **Upload the zip to S3 and deploy with `s3_key`:** needed above the 50 MB direct upload limit; this bundle is about 0.3 MB zipped.
- **Use the SDK of the Lambda runtime:** a smaller bundle, but the deployed SDK version would differ from the tested one and change without notice.
