# Change notifications (ADR-0018) on the event bus of the environment
# (ADR-0013). Every committed write of an item that clients show goes from the
# table's stream through a pipe to the bus; one rule per kind of change turns
# it into a publishChange call, which AppSync sends to the owner's onChange
# subscriptions. Signals carry only IDs and types, never user content.
#
#   DynamoDB Streams -> pipe (filter, signal attributes only) -> bus -> rules
#   -> AppSync publishChange (IAM) -> onChange -> clients refetch

locals {
  # Every item that clients show stores these attributes (DOMAIN, "Signal
  # attributes"). The pipe copies only these from a stream record.
  signal_attributes = ["ownerId", "projectId", "entityType", "entityId"]

  # Events of the pipe on the bus: one per changed item.
  item_changed_source      = "talktally.table"
  item_changed_detail_type = "ItemChanged"

  # The detail of an ItemChanged event. A path the record lacks becomes an
  # empty string (a settings item has no projectId, an INSERT has no old
  # image), so every key is always there for the rules. Quotes around a
  # placeholder are allowed and keep the text valid JSON.
  # https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-pipes-input-transformation.html
  item_changed_image_templates = {
    for image in ["NewImage", "OldImage"] : image => "{${join(", ", [
      for attribute in local.signal_attributes : "\"${attribute}\": \"<$.dynamodb.${image}.${attribute}.S>\""
    ])}}"
  }
  item_changed_template = "{\"version\": 1, \"eventName\": \"<$.eventName>\", \"newImage\": ${local.item_changed_image_templates["NewImage"]}, \"oldImage\": ${local.item_changed_image_templates["OldImage"]}}"

  # One rule per stream event name. A deleted item exists only in the old
  # image.
  change_kinds = {
    created = { event_name = "INSERT", change_kind = "CREATED", image = "newImage" }
    updated = { event_name = "MODIFY", change_kind = "UPDATED", image = "newImage" }
    deleted = { event_name = "REMOVE", change_kind = "DELETED", image = "oldImage" }
  }

  # The rules call this operation; AppSync matches its result to the
  # onChange subscriptions, so it selects every field of the signal.
  publish_change_operation = "mutation PublishChange($input: ChangeSignalInput!) { publishChange(input: $input) { ownerId projectId entityType entityId changeKind } }"

  # An EventBridge target names the API by its GraphQL endpoint: the first
  # label of the host in the GraphQL URL, which differs from the API ID.
  appsync_graphql_endpoint_arn = format(
    "arn:aws:appsync:%s:%s:endpoints/graphql-api/%s",
    data.aws_region.current.region,
    data.aws_caller_identity.current.account_id,
    split(".", trimprefix(aws_appsync_graphql_api.main.uris["GRAPHQL"], "https://"))[0],
  )

  # Signals are worth little after an hour: clients refetch on reconnect.
  signal_max_age_seconds = 3600
}

# --- Event bus -------------------------------------------------------------

resource "aws_cloudwatch_event_bus" "main" {
  name        = "${local.name_prefix}events"
  description = "Events of the TalkTally ${local.environment} environment (ADR-0013)."
}

# Replays events during development. The events hold IDs and types only.
resource "aws_cloudwatch_event_archive" "main" {
  name             = "${local.name_prefix}events"
  description      = "All events of the bus, for replays."
  event_source_arn = aws_cloudwatch_event_bus.main.arn
  retention_days   = 7
}

# --- Dead-letter queue -----------------------------------------------------

# Signals the rules could not deliver to AppSync, and batches of stream
# records the pipe could not send to the bus. The alarm
# talktally-dev-change-signals-dlq (observability.tf) emails the owner when a
# message arrives. An error that AppSync returns in a GraphQL response counts
# as delivered.
#
# Accepted Trivy finding AWS-0135: SQS-managed encryption (SSE-SQS) protects
# the messages at no charge; a customer managed key adds AWS KMS charges, and
# the messages hold IDs only.
#trivy:ignore:AWS-0135
resource "aws_sqs_queue" "change_signals_dlq" {
  name                      = "${local.name_prefix}change-signals-dlq"
  sqs_managed_sse_enabled   = true
  message_retention_seconds = 14 * 24 * 3600
}

# Only the three rules may send to the queue; the pipe sends with its role.
resource "aws_sqs_queue_policy" "change_signals_dlq" {
  queue_url = aws_sqs_queue.change_signals_dlq.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "RulesSendUndeliveredSignals"
        Effect    = "Allow"
        Principal = { Service = "events.amazonaws.com" }
        Action    = "sqs:SendMessage"
        Resource  = aws_sqs_queue.change_signals_dlq.arn
        Condition = {
          ArnEquals = { "aws:SourceArn" = [for rule in aws_cloudwatch_event_rule.change_signal : rule.arn] }
        }
      },
    ]
  })
}

# --- Pipe: table stream -> bus ---------------------------------------------

resource "aws_iam_role" "changes_pipe" {
  name                 = "${local.name_prefix}changes-pipe"
  description          = "Lets the changes pipe read the table stream and put events on the bus."
  permissions_boundary = data.aws_iam_policy.workload_boundary.arn

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Service = "pipes.amazonaws.com" }
        Action    = "sts:AssumeRole"
        Condition = {
          StringEquals = {
            "aws:SourceAccount" = data.aws_caller_identity.current.account_id
            "aws:SourceArn"     = "arn:aws:pipes:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:pipe/${local.name_prefix}changes"
          }
        }
      },
    ]
  })
}

# Permissions of a DynamoDB stream source and a dead-letter queue from
# https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-pipes-permissions.html
resource "aws_iam_role_policy" "changes_pipe" {
  name = "changes-pipe"
  role = aws_iam_role.changes_pipe.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "ReadStream"
        Effect = "Allow"
        Action = [
          "dynamodb:DescribeStream",
          "dynamodb:GetRecords",
          "dynamodb:GetShardIterator",
          "dynamodb:ListStreams",
        ]
        Resource = aws_dynamodb_table.main.stream_arn
      },
      {
        Sid      = "PutEvents"
        Effect   = "Allow"
        Action   = ["events:PutEvents"]
        Resource = aws_cloudwatch_event_bus.main.arn
      },
      {
        Sid      = "SendFailedBatches"
        Effect   = "Allow"
        Action   = ["sqs:SendMessage"]
        Resource = aws_sqs_queue.change_signals_dlq.arn
      },
    ]
  })
}

resource "aws_iam_role_policies_exclusive" "changes_pipe" {
  role_name    = aws_iam_role.changes_pipe.name
  policy_names = [aws_iam_role_policy.changes_pipe.name]
}

resource "aws_pipes_pipe" "changes" {
  name        = "${local.name_prefix}changes"
  description = "Changes of items that clients show, as ItemChanged events (ADR-0018)."
  role_arn    = aws_iam_role.changes_pipe.arn
  source      = aws_dynamodb_table.main.stream_arn
  target      = aws_cloudwatch_event_bus.main.arn

  source_parameters {
    dynamodb_stream_parameters {
      # LATEST could miss records written while the pipe is created or
      # updated; old records are cut off by their age instead.
      starting_position                  = "TRIM_HORIZON"
      maximum_record_age_in_seconds      = local.signal_max_age_seconds
      maximum_retry_attempts             = 10
      maximum_batching_window_in_seconds = 0
      # The most events one PutEvents call takes.
      batch_size = 10

      dead_letter_config {
        arn = aws_sqs_queue.change_signals_dlq.arn
      }
    }

    # Only items with an entityType give a signal; usage and idempotency
    # items have none. Filters are ORed; exists works only on leaf nodes, so
    # the pattern names the string value.
    filter_criteria {
      filter {
        pattern = jsonencode({ dynamodb = { NewImage = { entityType = { S = [{ exists = true }] } } } })
      }
      filter {
        pattern = jsonencode({ dynamodb = { OldImage = { entityType = { S = [{ exists = true }] } } } })
      }
    }
  }

  target_parameters {
    input_template = local.item_changed_template

    eventbridge_event_bus_parameters {
      source      = local.item_changed_source
      detail_type = local.item_changed_detail_type
    }
  }

  # The role must be able to read the stream before the pipe starts.
  depends_on = [aws_iam_role_policy.changes_pipe]
}

# --- Rules: bus -> AppSync publishChange -----------------------------------

resource "aws_cloudwatch_event_rule" "change_signal" {
  for_each = local.change_kinds

  name           = "${local.name_prefix}change-signal-${each.key}"
  description    = "Sends a ${each.value.change_kind} signal for each ${each.value.event_name} of an item that clients show."
  event_bus_name = aws_cloudwatch_event_bus.main.name

  # The image of this kind of change must name the entity; a record whose
  # other image does is not a change of this kind.
  event_pattern = jsonencode({
    source        = [local.item_changed_source]
    "detail-type" = [local.item_changed_detail_type]
    detail = {
      eventName          = [each.value.event_name]
      (each.value.image) = { entityType = [{ "anything-but" = "" }] }
    }
  })
}

# The role the rules call AppSync with: only publishChange, only from these
# rules.
resource "aws_iam_role" "change_signals" {
  name                 = "${local.name_prefix}change-signals"
  description          = "Lets the change signal rules call publishChange on the GraphQL API."
  permissions_boundary = data.aws_iam_policy.workload_boundary.arn

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Service = "events.amazonaws.com" }
        Action    = "sts:AssumeRole"
        Condition = {
          StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id }
          ArnLike = {
            "aws:SourceArn" = "arn:aws:events:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:rule/${local.name_prefix}events/${local.name_prefix}change-signal-*"
          }
        }
      },
    ]
  })
}

# IAM resource of one field: https://docs.aws.amazon.com/appsync/latest/devguide/security-authz.html
resource "aws_iam_role_policy" "change_signals" {
  name = "publish-change"
  role = aws_iam_role.change_signals.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "PublishChange"
        Effect   = "Allow"
        Action   = ["appsync:GraphQL"]
        Resource = "${aws_appsync_graphql_api.main.arn}/types/Mutation/fields/publishChange"
      },
    ]
  })
}

resource "aws_iam_role_policies_exclusive" "change_signals" {
  role_name    = aws_iam_role.change_signals.name
  policy_names = [aws_iam_role_policy.change_signals.name]
}

resource "aws_cloudwatch_event_target" "change_signal" {
  for_each = local.change_kinds

  rule           = aws_cloudwatch_event_rule.change_signal[each.key].name
  event_bus_name = aws_cloudwatch_event_bus.main.name
  target_id      = "publish-change"
  arn            = local.appsync_graphql_endpoint_arn
  role_arn       = aws_iam_role.change_signals.arn

  # The variables of the operation: the signal attributes of the image this
  # kind of change describes, and the kind itself.
  input_transformer {
    input_paths = {
      for attribute in local.signal_attributes : attribute => "$.detail.${each.value.image}.${attribute}"
    }
    input_template = "{\"input\": {${join(", ", [
      for attribute in local.signal_attributes : "\"${attribute}\": \"<${attribute}>\""
    ])}, \"changeKind\": \"${each.value.change_kind}\"}}"
  }

  appsync_target {
    graphql_operation = local.publish_change_operation
  }

  retry_policy {
    maximum_event_age_in_seconds = local.signal_max_age_seconds
    maximum_retry_attempts       = 10
  }

  dead_letter_config {
    arn = aws_sqs_queue.change_signals_dlq.arn
  }

  # The role must be able to call AppSync before the first event.
  depends_on = [aws_iam_role_policy.change_signals]
}
