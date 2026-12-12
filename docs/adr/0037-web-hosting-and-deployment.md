# ADR-0037: Web hosting and deployment

- Status: Accepted
- Date: 2026-12-03
- Amends: [ADR-0011](0011-testing-strategy-and-quality-gates.md) (web end-to-end tests also run against the mocks on every pull request) and [ADR-0029](0029-terraform-pipeline-in-github-actions.md) (the Terraform workflow also deploys the web app after the apply on `main`)

## Context

F-23b puts the web app on `dev.talktally.tybu.me`. ADR-0010 says "Hosted on S3 + CloudFront with Origin Access Control; SPA fallback to `index.html`", and ADR-0033 asks for a Terraform module that F-27 uses again for the capture app. Neither says how the build and its runtime configuration reach the bucket, how files are cached, which headers protect the page, or what is tested. Facts that shape the details:

- **CloudFront takes certificates only from `us-east-1`.** "The ACM certificate must be in US-EAST-1" ([aws_cloudfront_distribution, provider 6.73](https://github.com/hashicorp/terraform-provider-aws/blob/v6.73.0/website/docs/r/cloudfront_distribution.html.markdown)). ADR-0002 allows `us-east-1` for this. Since provider 6.0, a resource takes a `region` argument ([aws_acm_certificate](https://github.com/hashicorp/terraform-provider-aws/blob/v6.73.0/website/docs/r/acm_certificate.html.markdown)), so no second provider configuration is needed.
- **The plan role cannot read objects outside the state bucket** (ADR-0027, statement `DenyObjectsOutsideStateBucket`). An `aws_s3_object` for `config.json` would be refreshed by every plan with `HeadObject`, which needs `s3:GetObject`, so the pull request plan would fail.
- **One build serves every environment.** The app reads `config.json` at startup (ADR-0010: "Runtime configuration ... is read from one config module"); `pnpm config:dev` already writes it from the Terraform output `web_app_config`.
- **The Terraform workflow already applies dev after every merge** that can change it (ADR-0029, ADR-0035), and ADR-0035 keeps dependency code out of jobs with AWS credentials.
- **Costs.** The CloudFront always-free tier covers 1 TB of transfer, 10 million requests and 2 million CloudFront Function invocations a month; the first 1,000 invalidation paths a month have no charge ([pricing](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/)). Public ACM certificates have no charge. AWS WAF costs at least 5 USD a month.
- **A CloudFront Function sees the request path without the query string** and returns the changed request ([event structure](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/functions-event-structure.html)).
- **Playwright 1.65 starts a web server only from the top level of a configuration**; a web server per project is not in its `TestProject` type.

## Decision

**Module `infra/terraform/modules/static-site`.** One instance per site, with a name, a host name, the app zone, the origins for `connect-src` and a `Permissions-Policy` value:

- A private S3 bucket (`bucket_prefix`, SSE-S3, public access blocked, ACLs off) whose policy lets only this distribution read objects (`s3:GetObject` with `AWS:SourceArn`) and denies requests without TLS. Without `s3:ListBucket`, a missing file gets 403.
- An ACM certificate in `us-east-1`, validated by a DNS record in the app zone, and A and AAAA alias records for the host name.
- A CloudFront distribution with Origin Access Control, HTTPS only (redirect from HTTP, TLS 1.2 or later), HTTP/3, `PriceClass_100`, GET and HEAD only, and the managed cache policy `CachingOptimized`, which honours each object's `Cache-Control`.
- **SPA fallback with a CloudFront Function** on viewer request: a path whose last segment has no dot gets `/index.html`; files pass unchanged, so a missing file gets an error status, not the app's HTML with 200. The function lives in `spa-fallback.js` and is tested with `node --test` in `pnpm test:scripts`.
- **A response headers policy:** `Content-Security-Policy` of `default-src 'self'` plus `connect-src` for the given origins (Cognito, AppSync with its real-time endpoint, and Sentry), `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`; HSTS for two years with subdomains, without preload; `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin`, and `Permissions-Policy` from the variable (camera, location and microphone off by default; the capture app allows `microphone=(self)`, ADR-0033).
- No access logs and no AWS WAF, accepted inline for Trivy: the site serves only the public build, the API has its own logs (ADR-0015), and WAF would cost half the budget. F-26 revisits the logs.
- Terraform never manages the files in the bucket.

The module has its own tests (`terraform test` with a mocked provider) and lock file, so the workflow's loop over directories with a lock file validates and tests it like a root module.

**Runtime configuration.** `config.json` comes from the Terraform output `web_app_config`. The job "Apply dev" passes it, with the bucket, the distribution and the URL, to the deploy job as job outputs; the deploy job writes the file next to the build. No Terraform resource holds it, so the plan role needs no new rights.

**Deploy (`terraform.yml`, pushes to `main`).**

- Pushes to `main` that change `apps/web/` also run the workflow. Pull requests do not plan for them: the web app never changes the plan.
- **Build web app** builds `apps/web` without AWS credentials and uploads `dist` as an artifact for one day.
- **Deploy web to dev** runs after "Apply dev" and the build, in the `dev` environment with the deploy role. It uploads `assets/` with `Cache-Control: public, max-age=31536000, immutable`, then the other files, `config.json` included, with `Cache-Control: no-cache`. Nothing is deleted: a tab opened before the deploy can still load its chunks. It then invalidates `/*` and waits for the invalidation.
- **Smoke test dev** runs Playwright against the deployed URL without AWS credentials and without signing in: the sign-in form shows with no console errors (so no Content Security Policy violation), axe finds no serious or critical violation, the security and cache headers are present, a route such as `/sign-in` opens the app, a missing file gets an error status, and AppSync answers 401 to a request without a token.

**End-to-end tests (`apps/web/e2e`).** Playwright with `@axe-core/playwright`, Chromium only, in two configurations: `deployed.config.ts` for the smoke tests above (`pnpm --filter @talktally/web test:smoke`, `BASE_URL` selects the environment) and `mock.config.ts`, which starts `vite --mode mock` and signs in against the MSW mocks (`test:e2e`). CI runs `test:e2e` on every pull request that affects the web app, through Turborepo's `--affected`.

**Invitation.** The invitation email links to `https://dev.talktally.tybu.me/sign-in`.

**Second site (F-27).** The capture app ([ADR-0033](0033-interim-web-capture-app.md)) is a second instance of the module on `capture.dev.talktally.tybu.me`, with `microphone=(self)`. The build, deploy and smoke-test jobs above run as a matrix over `web` and `capture` (for example "Deploy capture to dev" and "Smoke test capture on dev"). "Apply dev" passes one Terraform output, `sites`, with the bucket, the distribution, the URL and the `config.json` of each app, instead of separate web outputs. Pushes to `main` that change `apps/capture/` also run the workflow. The deploy job uploads `*.webmanifest` files with `Content-Type: application/manifest+json`, the type of the manifest specification ([MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest)). `apps/capture/e2e` has the same two Playwright configurations as the web app.

## Consequences

- A merge that changes the web app, a package it uses, a dependency or the infrastructure reaches `dev.talktally.tybu.me` without a manual step, and the smoke tests show within minutes whether the deployed app works.
- Dependency code runs only in jobs without AWS credentials; the deploy job runs nothing but the AWS CLI.
- A web-only merge also runs the Lambda bundle and a Terraform apply with no changes, about two minutes more.
- The Content Security Policy is strict: a new external origin (Sentry in F-26, AppSync real-time in F-25) needs a `connect-src` entry in the module call, or the browser blocks it, and the smoke tests fail.
- Old hashed assets stay in the bucket. They are small; a lifecycle rule can remove them later.
- F-27 needs only a second module instance with its own name, host name and `Permissions-Policy`.
- The first apply takes a few minutes longer: CloudFront and the certificate validation are slow to create.

## Alternatives considered

- **`config.json` as an `aws_s3_object` in Terraform:** the configuration would change in the same apply as the infrastructure, but the plan role would need `s3:GetObject` on the web buckets, a bootstrap change applied locally by the owner. The deploy runs after every apply anyway.
- **Custom error responses (403 and 404 to `/index.html` with 200) for the SPA fallback:** no function, but a missing file, such as an old chunk after a deploy, would get the app's HTML with 200 and fail with a confusing MIME type error.
- **CloudFront access logs in an S3 bucket:** a second bucket with a lifecycle rule for logs of public files only.
- **A provider alias for `us-east-1`:** the module would need `configuration_aliases`; the `region` argument does the same with less code.
- **A separate deploy workflow triggered by the Terraform workflow (`workflow_run`):** two workflows to follow, and the deploy would need its own logic to find out whether the apply succeeded.
- **The managed `SecurityHeadersPolicy`:** no Content Security Policy and no `Permissions-Policy`.
