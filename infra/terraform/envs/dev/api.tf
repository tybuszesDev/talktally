# GraphQL API (ADR-0005): AppSync with the schema from packages/graphql-schema
# and one resolver Lambda that routes every field by type and field name. The
# Lambda's code is services/api, bundled by `pnpm --filter @talktally/api
# build` into services/api/dist/index.mjs; the Terraform workflow builds it
# before every plan (ADR-0035).

locals {
  api_function_name = "${local.name_prefix}api"
  # ADR-0002: 14 days in dev, 30 days in prod.
  log_retention_days = 14

  # Quotas of the demo account (ADR-0039), the values of DOMAIN. Change them
  # here; the function checks them with quotasSchema when it starts.
  demo_quotas = {
    maxAudioSecondsPerEntry = 2 * 60
    dictationSecondsPerDay  = 5 * 60
    aiCallsPerDay           = 10
  }
}

# The zip is built during the plan, from the bundle on disk. Entries get a
# fixed timestamp and, with output_file_mode, a fixed mode, so the same bundle
# gives the same hash and the function changes only when its code does.
data "archive_file" "api" {
  type             = "zip"
  source_file      = "${path.module}/../../../../services/api/dist/index.mjs"
  output_path      = "${path.module}/build/api.zip"
  output_file_mode = "0644"
}

# Clients older than this version show "Update required" (ADR-0020). Raise it
# here when a release drops support for old builds; `me` picks the new value
# within five minutes.
resource "aws_ssm_parameter" "minimum_client_version" {
  name        = "/${local.name_prefix}api/minimum-client-version"
  description = "Minimum client version that the API accepts (semantic versioning)."
  type        = "String"
  value       = "0.0.0"
}

# Accepted Trivy finding:
# - AWS-0017: the log group is encrypted with the CloudWatch Logs service key
#   at no charge. A customer managed key adds AWS KMS charges, and the logs
#   hold no user content (ADR-0015).
#trivy:ignore:AWS-0017
resource "aws_cloudwatch_log_group" "api" {
  # The name Lambda writes to by default, created here so that it has a
  # retention period and the function needs no logs:CreateLogGroup.
  name              = "/aws/lambda/${local.api_function_name}"
  retention_in_days = local.log_retention_days
}

# Maximum permissions of every role this stack creates (ADR-0027), found by
# name: CI never reads the bootstrap state.
data "aws_iam_policy" "workload_boundary" {
  name = "talktally-workload-boundary"
}

resource "aws_iam_role" "api" {
  name                 = local.api_function_name
  description          = "Resolver Lambda of the GraphQL API."
  permissions_boundary = data.aws_iam_policy.workload_boundary.arn

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Service = "lambda.amazonaws.com" }
        Action    = "sts:AssumeRole"
      },
    ]
  })
}

# Least privilege: the function reads and queries items, writes them (also in
# TransactWriteItems, which needs PutItem, UpdateItem and ConditionCheckItem
# for its Put, Update and ConditionCheck parts:
# https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html),
# signs upload forms, reads the parameter and writes its own logs. Each
# feature adds the actions its resolvers need.
resource "aws_iam_role_policy" "api" {
  name = "api"
  role = aws_iam_role.api.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ReadItems"
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:Query"]
        Resource = aws_dynamodb_table.main.arn
      },
      {
        Sid      = "WriteItems"
        Effect   = "Allow"
        Action   = ["dynamodb:ConditionCheckItem", "dynamodb:PutItem", "dynamodb:UpdateItem"]
        Resource = aws_dynamodb_table.main.arn
      },
      {
        # Presigned POST forms are signed with this role, so S3 accepts an
        # upload only where the role may write: under uploads/ (ADR-0039).
        Sid      = "SignUploads"
        Effect   = "Allow"
        Action   = ["s3:PutObject"]
        Resource = "${aws_s3_bucket.audio.arn}/uploads/*"
      },
      {
        Sid      = "ReadMinimumClientVersion"
        Effect   = "Allow"
        Action   = ["ssm:GetParameter"]
        Resource = aws_ssm_parameter.minimum_client_version.arn
      },
      {
        Sid      = "WriteLogs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.api.arn}:log-stream:*"
      },
    ]
  })
}

# Traces to X-Ray (ADR-0015). The function sends only its own segments: no
# tracing SDK until OpenTelemetry is needed (ADR-0038).
resource "aws_iam_role_policy_attachments_exclusive" "api" {
  role_name   = aws_iam_role.api.name
  policy_arns = ["arn:aws:iam::aws:policy/AWSXRayDaemonWriteAccess"]
}

# Removes inline policies added outside Terraform on the next apply.
resource "aws_iam_role_policies_exclusive" "api" {
  role_name    = aws_iam_role.api.name
  policy_names = [aws_iam_role_policy.api.name]
}

resource "aws_lambda_function" "api" {
  function_name = local.api_function_name
  description   = "Resolver Lambda of the GraphQL API (services/api)."
  role          = aws_iam_role.api.arn

  runtime       = "nodejs24.x"
  architectures = ["arm64"]
  handler       = "index.handler"

  filename         = data.archive_file.api.output_path
  source_code_hash = data.archive_file.api.output_base64sha256

  # AppSync waits at most 30 seconds for a Lambda resolver. More memory also
  # means more CPU, which shortens cold starts; the free tier covers dev.
  memory_size = 512
  timeout     = 10

  environment {
    variables = {
      TABLE_NAME                       = aws_dynamodb_table.main.name
      MINIMUM_CLIENT_VERSION_PARAMETER = aws_ssm_parameter.minimum_client_version.name
      AUDIO_BUCKET                     = aws_s3_bucket.audio.id
      DEMO_QUOTAS                      = jsonencode(local.demo_quotas)
      POWERTOOLS_SERVICE_NAME          = "api"
      POWERTOOLS_LOG_LEVEL             = "INFO"
    }
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.api.name
  }

  tracing_config {
    mode = "Active"
  }

  # The role must be able to write logs and traces before the first call.
  depends_on = [
    aws_iam_role_policy.api,
    aws_iam_role_policy_attachments_exclusive.api,
  ]
}

# --- AppSync -----------------------------------------------------------------

# Fields resolved by the Lambda, as "Type.field". A new field in the schema
# gets its resolver by being added here.
locals {
  api_lambda_fields = toset([
    "Query.me",
    "Query.templates",
    "Query.projects",
    "Query.project",
    "Mutation.updateSettings",
    "Mutation.createProject",
    "Mutation.updateProject",
    "Mutation.archiveProject",
    "Mutation.setEngagement",
    "Mutation.createEntryUpload",
  ])
}

data "aws_caller_identity" "current" {}

data "aws_region" "current" {}

# Clients sign in with the user pool (default mode); backend services such as
# the voice pipeline sign their requests with IAM (additional mode). With an
# additional mode, AppSync enforces the @aws_cognito_user_pools and @aws_iam
# directives of the schema.
resource "aws_appsync_graphql_api" "main" {
  name                = "${local.name_prefix}api"
  authentication_type = "AMAZON_COGNITO_USER_POOLS"

  user_pool_config {
    user_pool_id = aws_cognito_user_pool.users.id
    # ALLOW: every signed-in user of the pool may call the fields marked for
    # the pool; DENY would reject everyone not named in a group directive.
    default_action = "ALLOW"
  }

  additional_authentication_provider {
    authentication_type = "AWS_IAM"
  }

  # Deployed as it is; AppSync defines its scalars and directives itself.
  schema = file("${path.module}/../../../../packages/graphql-schema/schema.graphql")

  # Only errors are logged, without headers, context (the arguments) or
  # resolved templates, so the logs hold no user content (ADR-0015).
  log_config {
    cloudwatch_logs_role_arn = aws_iam_role.api_logs.arn
    field_log_level          = "ERROR"
    exclude_verbose_content  = true
  }

  xray_enabled = true
}

# Accepted Trivy finding AWS-0017, as for the Lambda log group: the service key
# encrypts the logs at no charge, and they hold no user content.
#trivy:ignore:AWS-0017
resource "aws_cloudwatch_log_group" "appsync" {
  # The name AppSync writes to. Created here so that it has a retention
  # period and the logging role needs no logs:CreateLogGroup.
  name              = "/aws/appsync/apis/${aws_appsync_graphql_api.main.id}"
  retention_in_days = local.log_retention_days
}

# The role AppSync assumes to write its logs. Its trust policy cannot name the
# API (the API needs the role first), so it is limited to AppSync APIs of this
# account and region.
resource "aws_iam_role" "api_logs" {
  name                 = "${local.name_prefix}api-logs"
  description          = "Lets AppSync write the logs of the GraphQL API."
  permissions_boundary = data.aws_iam_policy.workload_boundary.arn

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Service = "appsync.amazonaws.com" }
        Action    = "sts:AssumeRole"
        Condition = {
          StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id }
          ArnLike      = { "aws:SourceArn" = "arn:aws:appsync:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:apis/*" }
        }
      },
    ]
  })
}

resource "aws_iam_role_policy" "api_logs" {
  name = "write-logs"
  role = aws_iam_role.api_logs.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "WriteLogs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.appsync.arn}:log-stream:*"
      },
    ]
  })
}

resource "aws_iam_role_policies_exclusive" "api_logs" {
  role_name    = aws_iam_role.api_logs.name
  policy_names = [aws_iam_role_policy.api_logs.name]
}

# The role AppSync assumes to call the resolver Lambda, only for this API.
resource "aws_iam_role" "api_data_source" {
  name                 = "${local.name_prefix}api-data-source"
  description          = "Lets the GraphQL API invoke the resolver Lambda."
  permissions_boundary = data.aws_iam_policy.workload_boundary.arn

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Service = "appsync.amazonaws.com" }
        Action    = "sts:AssumeRole"
        Condition = {
          ArnEquals = { "aws:SourceArn" = aws_appsync_graphql_api.main.arn }
        }
      },
    ]
  })
}

resource "aws_iam_role_policy" "api_data_source" {
  name = "invoke-resolver"
  role = aws_iam_role.api_data_source.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "InvokeResolver"
        Effect   = "Allow"
        Action   = ["lambda:InvokeFunction"]
        Resource = aws_lambda_function.api.arn
      },
    ]
  })
}

resource "aws_iam_role_policies_exclusive" "api_data_source" {
  role_name    = aws_iam_role.api_data_source.name
  policy_names = [aws_iam_role_policy.api_data_source.name]
}

resource "aws_appsync_datasource" "api" {
  api_id           = aws_appsync_graphql_api.main.id
  name             = "resolver_lambda"
  description      = "The resolver Lambda (services/api)."
  type             = "AWS_LAMBDA"
  service_role_arn = aws_iam_role.api_data_source.arn

  lambda_config {
    function_arn = aws_lambda_function.api.arn
  }
}

# Direct Lambda resolvers: no mapping templates, so the function receives the
# whole context (arguments, identity, field) and its result or error goes to
# the client as it is.
resource "aws_appsync_resolver" "lambda" {
  for_each = local.api_lambda_fields

  api_id      = aws_appsync_graphql_api.main.id
  type        = split(".", each.key)[0]
  field       = split(".", each.key)[1]
  kind        = "UNIT"
  data_source = aws_appsync_datasource.api.name
}

# Fields resolved by AppSync itself (runtime APPSYNC_JS, data source NONE),
# as "Type.field" => code in packages/graphql-schema/resolvers. The change
# signals of ADR-0018 need no Lambda: publishChange returns its input, and
# onChange only checks that the caller subscribes to their own signals.
locals {
  api_js_fields = {
    "Mutation.publishChange" = "publish-change.js"
    "Subscription.onChange"  = "on-change.js"
  }
}

resource "aws_appsync_datasource" "none" {
  api_id      = aws_appsync_graphql_api.main.id
  name        = "none"
  description = "No data source: the resolver code returns the result itself."
  type        = "NONE"
}

resource "aws_appsync_resolver" "js" {
  for_each = local.api_js_fields

  api_id      = aws_appsync_graphql_api.main.id
  type        = split(".", each.key)[0]
  field       = split(".", each.key)[1]
  kind        = "UNIT"
  data_source = aws_appsync_datasource.none.name
  code        = file("${path.module}/../../../../packages/graphql-schema/resolvers/${each.value}")

  runtime {
    name            = "APPSYNC_JS"
    runtime_version = "1.0.0"
  }
}
