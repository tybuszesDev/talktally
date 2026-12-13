# Observability of the environment (ADR-0015, ADR-0038): alarms that email the
# owner, one dashboard, and a saved Logs Insights query that finds the log
# lines of one request by its correlation ID.
#
# Tracing needs no resources here: AppSync (xray_enabled) and the resolver
# Lambda (tracing_config) send their segments to X-Ray, and one trace shows a
# request from AppSync into the Lambda. Each log line of the Lambda carries
# xray_trace_id and the client's correlation_id.

# The alerts topic of the bootstrap stack, found by name, so the owner's email
# address stays out of the repository. Its policy lets CloudWatch alarms of
# this account publish.
data "aws_sns_topic" "alerts" {
  name = "talktally-alerts"
}

locals {
  dashboard_name = "${local.name_prefix}overview"

  # Every alarm emails when it goes into ALARM and when it is OK again. Five
  # minutes is the standard resolution of these metrics.
  alarm_period_seconds = 300

  alarms = {
    api-errors = {
      description = "The resolver Lambda failed. A rejected request (Unauthorized, ValidationFailed) also ends as a function error. Find the lines with level ERROR or WARN in the Lambda log group."
      namespace   = "AWS/Lambda"
      metric_name = "Errors"
      dimensions  = { FunctionName = aws_lambda_function.api.function_name }
      statistic   = "Sum"
      # No invocations, no errors.
      treat_missing_data = "notBreaching"
    }
    graphql-5xx = {
      description = "The GraphQL API answered with a server error. Errors are in the AppSync log group."
      namespace   = "AWS/AppSync"
      metric_name = "5XXError"
      dimensions  = { GraphQLAPIId = aws_appsync_graphql_api.main.id }
      statistic   = "Sum"
      # No requests, no errors.
      treat_missing_data = "notBreaching"
    }
    change-signals-dlq = {
      description = "Change signals were not delivered (ADR-0018). Read the messages of the dead-letter queue, then purge it."
      namespace   = "AWS/SQS"
      metric_name = "ApproximateNumberOfMessagesVisible"
      dimensions  = { QueueName = aws_sqs_queue.change_signals_dlq.name }
      statistic   = "Maximum"
      # SQS stops sending metrics of a queue without API calls for six hours,
      # also while messages wait in it. The alarm keeps its state then.
      # https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-available-cloudwatch-metrics.html
      treat_missing_data = "ignore"
    }
  }
}

# https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/AlarmThatSendsEmail.html
resource "aws_cloudwatch_metric_alarm" "main" {
  for_each = local.alarms

  alarm_name        = "${local.name_prefix}${each.key}"
  alarm_description = each.value.description

  namespace   = each.value.namespace
  metric_name = each.value.metric_name
  dimensions  = each.value.dimensions
  statistic   = each.value.statistic
  period      = local.alarm_period_seconds

  comparison_operator = "GreaterThanOrEqualToThreshold"
  threshold           = 1
  evaluation_periods  = 1
  treat_missing_data  = each.value.treat_missing_data

  alarm_actions = [data.aws_sns_topic.alerts.arn]
  ok_actions    = [data.aws_sns_topic.alerts.arn]
}

# Lines of the resolver Lambda with the given correlation ID, oldest first.
# The ID comes from Sentry (tag correlation_id) or from the browser's network
# panel (header x-correlation-id); replace the placeholder in the console.
resource "aws_cloudwatch_query_definition" "request_by_correlation_id" {
  name            = "${local.environment}/request-by-correlation-id"
  log_group_names = [aws_cloudwatch_log_group.api.name]

  query_string = <<-EOT
    fields @timestamp, level, message, field, errorType, xray_trace_id
    | filter correlation_id = "REPLACE-WITH-CORRELATION-ID"
    | sort @timestamp asc
  EOT
}

# One dashboard per environment (ADR-0015). Dashboards up to 50 metrics are
# free (three per account). Widget reference:
# https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/CloudWatch-Dashboard-Body-Structure.html
locals {
  dashboard_region = data.aws_region.current.region
  api_id           = aws_appsync_graphql_api.main.id
  api_function     = aws_lambda_function.api.function_name

  dashboard_widgets = [
    {
      type = "alarm", x = 0, y = 0, width = 24, height = 2
      properties = {
        title  = "Alarms"
        alarms = [for alarm in aws_cloudwatch_metric_alarm.main : alarm.arn]
      }
    },
    {
      type = "metric", x = 0, y = 2, width = 8, height = 6
      properties = {
        title  = "GraphQL API: requests and errors"
        region = local.dashboard_region
        stat   = "Sum"
        period = 300
        metrics = [
          # Requests is per account and Region; the sample count of Latency
          # counts the requests of this API.
          # https://docs.aws.amazon.com/appsync/latest/devguide/monitoring.html
          ["AWS/AppSync", "Latency", "GraphQLAPIId", local.api_id, { stat = "SampleCount", label = "Requests" }],
          ["AWS/AppSync", "4XXError", "GraphQLAPIId", local.api_id, { label = "4xx" }],
          ["AWS/AppSync", "5XXError", "GraphQLAPIId", local.api_id, { label = "5xx" }],
        ]
      }
    },
    {
      type = "metric", x = 8, y = 2, width = 8, height = 6
      properties = {
        title  = "GraphQL API: latency (ms)"
        region = local.dashboard_region
        period = 300
        metrics = [
          ["AWS/AppSync", "Latency", "GraphQLAPIId", local.api_id, { stat = "Average", label = "Average" }],
          ["AWS/AppSync", "Latency", "GraphQLAPIId", local.api_id, { stat = "Maximum", label = "Maximum" }],
        ]
      }
    },
    {
      type = "metric", x = 16, y = 2, width = 8, height = 6
      properties = {
        title  = "Resolver Lambda: invocations and errors"
        region = local.dashboard_region
        stat   = "Sum"
        period = 300
        metrics = [
          ["AWS/Lambda", "Invocations", "FunctionName", local.api_function, { label = "Invocations" }],
          ["AWS/Lambda", "Errors", "FunctionName", local.api_function, { label = "Errors" }],
          ["AWS/Lambda", "Throttles", "FunctionName", local.api_function, { label = "Throttles" }],
        ]
      }
    },
    {
      type = "metric", x = 0, y = 8, width = 8, height = 6
      properties = {
        title  = "Resolver Lambda: duration (ms)"
        region = local.dashboard_region
        period = 300
        metrics = [
          ["AWS/Lambda", "Duration", "FunctionName", local.api_function, { stat = "p50", label = "p50" }],
          ["AWS/Lambda", "Duration", "FunctionName", local.api_function, { stat = "p95", label = "p95" }],
          ["AWS/Lambda", "Duration", "FunctionName", local.api_function, { stat = "Maximum", label = "Maximum" }],
        ]
      }
    },
    {
      type = "metric", x = 8, y = 8, width = 8, height = 6
      properties = {
        title  = "Change signals: pipe and rules"
        region = local.dashboard_region
        stat   = "Sum"
        period = 300
        metrics = [
          # Dimensions as documented per metric:
          # https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-pipes-monitoring.html
          ["AWS/EventBridge/Pipes", "Invocations", "AwsAccountId", data.aws_caller_identity.current.account_id, "PipeName", aws_pipes_pipe.changes.name, { label = "Pipe invocations" }],
          ["AWS/EventBridge/Pipes", "ExecutionFailed", "PipeName", aws_pipes_pipe.changes.name, { label = "Pipe failures" }],
          [{
            # Rules of a custom bus report by bus and rule name; a search
            # needs no list of the rules.
            expression = "SEARCH('{AWS/Events,EventBusName,RuleName} EventBusName=\"${aws_cloudwatch_event_bus.main.name}\" MetricName=(\"Invocations\" OR \"FailedInvocations\")', 'Sum', 300)"
            id         = "rules"
            label      = ""
          }],
        ]
      }
    },
    {
      type = "metric", x = 16, y = 8, width = 8, height = 6
      properties = {
        title  = "Change signals: dead-letter queue"
        region = local.dashboard_region
        stat   = "Maximum"
        period = 300
        metrics = [
          ["AWS/SQS", "ApproximateNumberOfMessagesVisible", "QueueName", aws_sqs_queue.change_signals_dlq.name, { label = "Messages" }],
        ]
      }
    },
    {
      type = "log", x = 0, y = 14, width = 24, height = 6
      properties = {
        title  = "Resolver Lambda: latest errors and rejections"
        region = local.dashboard_region
        view   = "table"
        query  = "SOURCE '${aws_cloudwatch_log_group.api.name}' | fields @timestamp, level, message, field, errorType, correlation_id | filter level in ['ERROR', 'WARN'] | sort @timestamp desc | limit 20"
      }
    },
  ]
}

resource "aws_cloudwatch_dashboard" "main" {
  dashboard_name = local.dashboard_name
  dashboard_body = jsonencode({ widgets = local.dashboard_widgets })
}
