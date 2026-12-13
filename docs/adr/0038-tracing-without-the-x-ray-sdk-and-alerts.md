# ADR-0038: Tracing without the X-Ray SDK, correlation IDs and alerts

- Status: Accepted
- Date: 2026-12-13
- Amends: [ADR-0015](0015-observability.md) (no Powertools Tracer; how the correlation ID is carried and checked; one alerts topic per account; alarms also in dev)

## Context

F-26b adds tracing, correlation IDs, a dashboard and alarms to dev. ADR-0015 chose the Powertools Tracer and said: "If X-Ray SDK support ends, the Tracer moves to OpenTelemetry (AWS Distro for OpenTelemetry) in a new ADR." Facts that shape the decision:

- **The X-Ray SDKs are in maintenance mode since 2026-02-25 and reach end of support on 2027-02-25** ([X-Ray SDK and daemon support timeline](https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-daemon-timeline.html)). The X-Ray service keeps accepting traces; AWS recommends OpenTelemetry for new instrumentation ([migration blog](https://aws.amazon.com/blogs/mt/aws-x-ray-sdks-daemon-migration-to-opentelemetry/)).
- **The Powertools Tracer is built on the X-Ray SDK** ("Tracer relies on AWS X-Ray SDK over OpenTelemetry Distro (ADOT) for optimal cold start", [Tracer docs](https://docs.aws.amazon.com/powertools/typescript/latest/features/tracer/)).
- **Tracing without an SDK already works.** AppSync with `xray_enabled` and a Lambda with active tracing send their own segments, and AppSync passes the trace header to the Lambda, so one trace shows a request from AppSync into the function. An SDK only adds subsegments, such as one per DynamoDB call.
- **The Powertools Logger adds `xray_trace_id` to every line** when the function is traced, and `setCorrelationId` adds `correlation_id` without the JMESPath package ([Logger docs](https://docs.aws.amazon.com/powertools/typescript/latest/features/logger/)).
- **AppSync passes request headers to a direct Lambda resolver** in `request.headers`, and its CORS preflight allows the headers a browser asks for (checked on dev on 2026-12-12: `access-control-allow-headers` repeated `x-correlation-id`).
- **The bootstrap stack already has the topic `talktally-alerts`** with the owner's email subscription for budgets and cost anomalies; its comment planned CloudWatch alarms on it. The address must stay out of the public repository. CloudWatch publishes as `cloudwatch.amazonaws.com`, which the topic policy must allow; AWS recommends `aws:SourceAccount` and `aws:SourceArn` conditions against the confused deputy problem ([CloudWatch docs](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/US_SetupSNS.html)).
- **Costs.** Ten standard-resolution alarms and three dashboards of up to 50 metrics are in the CloudWatch free tier; X-Ray records 100,000 traces a month at no charge.
- **Handled API errors never reach Sentry.** The apps show them on screen, so Sentry's global handlers do not see them.

## Decision

**Tracing.** No tracing SDK for now. AppSync (`xray_enabled`), the Lambda functions (`tracing_config` `Active`) and, with F-42, Step Functions trace through their own X-Ray integration. The Powertools Tracer is not added. When the voice pipeline needs subsegments of its calls (F-42 or later), it adds OpenTelemetry (ADOT) in a new ADR.

**Correlation ID.**

- The shared client sends a new UUID with every query and mutation in the header `x-correlation-id`, and `ApiError` keeps it as `correlationId`. Where the platform has no `crypto.randomUUID` (React Native without a polyfill), no header is sent.
- The resolver Lambda takes the header only when it is a UUID (stored in lower case). Otherwise it uses AppSync's `x-amzn-trace-id`, which it checks for a safe set of characters. So a caller cannot write arbitrary text into the logs. The keys of the previous request are removed first.
- Every log line of the request carries `correlation_id` and `xray_trace_id`. A successful field logs one line `Request completed` with the field name; failures keep their `Request rejected` and `Resolver failed` lines.
- The apps report unexpected API errors to Sentry from the TanStack Query caches after the retries, tagged with `correlation_id` and `error_type`. Expected errors are not reported: sign-in problems, `NetworkError` and `ValidationFailed`.
- A saved Logs Insights query per environment (`<env>/request-by-correlation-id`) lists the lines of one request.

**Alerts.** One topic for the whole account, `talktally-alerts` in the bootstrap stack, instead of one per environment. The environment stacks find it by name. Its policy lets CloudWatch alarms of this account and Region publish. Alarms run in dev as well as prod, email on ALARM and on OK, and fire on the first occurrence within five minutes:

- Lambda `Errors` of the resolver function. A rejected request also ends as a function error, because a direct Lambda resolver reports errors by throwing.
- AppSync `5XXError` of the API.
- `ApproximateNumberOfMessagesVisible` of every dead-letter queue. Missing data keeps the alarm's state, because SQS stops sending metrics for a queue without API calls for six hours.

**Dashboard.** One per environment, `talktally-<env>-overview`: alarm states, AppSync requests, errors and latency, Lambda invocations, errors, throttles and duration, the change signals pipe and rules, the dead-letter queue, and the latest Lambda errors and rejections from the logs. The pipeline widgets of ADR-0015 are added with F-42.

## Consequences

- Nothing is built on an SDK that loses support in February 2027, and the Lambda bundle stays small.
- A trace shows how long AppSync and the Lambda took, but not each DynamoDB or SSM call inside the Lambda; the logs and the Lambda `Duration` metric fill part of that gap.
- From a Sentry issue, the `correlation_id` tag finds the request in the Lambda logs, and `xray_trace_id` in those lines opens its trace.
- A rejected request emails the owner through the Lambda alarm. Rejections should be rare, because the apps validate input first; if they are not, the alarm moves to a metric filter on `level = ERROR`, which costs one custom metric.
- The owner's email address stays in the bootstrap stack. Changing the topic policy is a local bootstrap apply.
- Alarm emails from dev and prod arrive at the same address; the alarm name starts with the environment prefix.

## Alternatives considered

- **Powertools Tracer:** subsegments and trace annotations, but built on the X-Ray SDK, which reaches end of support about two months after this decision.
- **OpenTelemetry now (ADOT Lambda layer or SDK):** the long-term path, but a layer version to pin, a longer cold start and more configuration for one small function that gains little from subsegments.
- **A topic per environment:** matches ADR-0015's wording, but needs the email address in each stack (variables in CI or a parameter) and a second confirmation email, for the same recipient.
- **A metric filter on error lines instead of Lambda `Errors`:** fewer false alarms, but one custom metric per environment, and rejected requests are rare.
- **Reporting every API error to Sentry:** finds more problems, but fills the free quota with lost connections and expected rejections.
