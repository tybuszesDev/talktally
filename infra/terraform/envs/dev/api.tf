# Resolver Lambda of the GraphQL API (ADR-0005): one function routes every
# field by type and field name. Its code is services/api, bundled by
# `pnpm --filter @talktally/api build` into services/api/dist/index.mjs; the
# Terraform workflow builds it before every plan (ADR-0035). F-21d connects it
# to AppSync.

locals {
  api_function_name = "${local.name_prefix}api"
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
  retention_in_days = 30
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

# Least privilege: the function reads settings items and the parameter, and
# writes its own logs. Each feature adds the actions its resolvers need.
resource "aws_iam_role_policy" "api" {
  name = "api"
  role = aws_iam_role.api.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ReadItems"
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem"]
        Resource = aws_dynamodb_table.main.arn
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

# Traces to X-Ray (ADR-0015). F-26 adds the Powertools Tracer for subsegments.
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
