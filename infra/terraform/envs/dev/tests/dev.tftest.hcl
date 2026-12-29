# Unit tests for the dev root module. The AWS provider is mocked, so nothing is
# created in AWS and no credentials are needed.
# Run: terraform -chdir=infra/terraform/envs/dev init -backend=false
#      terraform -chdir=infra/terraform/envs/dev test

mock_provider "aws" {
  # The Lambda function checks the format of its role ARN; a random mock
  # value fails that check when a run applies.
  mock_resource "aws_iam_role" {
    defaults = {
      arn = "arn:aws:iam::123456789012:role/talktally-dev-api"
    }
  }

  # The AppSync data source checks the format of the function ARN.
  mock_resource "aws_lambda_function" {
    defaults = {
      arn = "arn:aws:lambda:eu-central-1:123456789012:function:talktally-dev-api"
    }
  }

  # The outputs read the GraphQL URL from this map; a mock map is empty. The
  # GraphQL host differs from the API ID, as in AWS.
  mock_resource "aws_appsync_graphql_api" {
    defaults = {
      arn = "arn:aws:appsync:eu-central-1:123456789012:apis/exampleapiid"
      uris = {
        GRAPHQL  = "https://example.appsync-api.eu-central-1.amazonaws.com/graphql"
        REALTIME = "wss://example.appsync-realtime-api.eu-central-1.amazonaws.com/graphql"
      }
    }
  }

  # The pipe, its dead-letter queue and the rule targets check the format of
  # these ARNs; random mock values fail that check.
  mock_resource "aws_dynamodb_table" {
    defaults = {
      arn        = "arn:aws:dynamodb:eu-central-1:123456789012:table/talktally-dev-main"
      stream_arn = "arn:aws:dynamodb:eu-central-1:123456789012:table/talktally-dev-main/stream/2026-12-12T00:00:00.000"
    }
  }

  mock_resource "aws_cloudwatch_event_bus" {
    defaults = {
      arn = "arn:aws:events:eu-central-1:123456789012:event-bus/talktally-dev-events"
    }
  }

  # The demo group checks the format of the user pool ID.
  mock_resource "aws_cognito_user_pool" {
    defaults = {
      id = "eu-central-1_example"
    }
  }

  # The capture app's Content Security Policy names the bucket's regional
  # endpoint, which the static-site module checks for a host name.
  mock_resource "aws_s3_bucket" {
    defaults = {
      arn                         = "arn:aws:s3:::talktally-dev-audio-example"
      id                          = "talktally-dev-audio-example"
      bucket_regional_domain_name = "talktally-dev-audio-example.s3.eu-central-1.amazonaws.com"
    }
  }

  mock_resource "aws_sqs_queue" {
    defaults = {
      arn = "arn:aws:sqs:eu-central-1:123456789012:talktally-dev-change-signals-dlq"
    }
  }

  mock_data "aws_caller_identity" {
    defaults = {
      account_id = "123456789012"
    }
  }

  # The web app's distribution checks the format of these ARNs; random mock
  # values fail that check. A mock set is empty; ACM returns one validation
  # record per name.
  mock_resource "aws_cloudfront_function" {
    defaults = {
      arn = "arn:aws:cloudfront::123456789012:function/talktally-dev-web-spa-fallback"
    }
  }

  mock_resource "aws_acm_certificate" {
    defaults = {
      arn = "arn:aws:acm:us-east-1:123456789012:certificate/00000000-0000-0000-0000-000000000000"
      domain_validation_options = [
        {
          domain_name           = "dev.talktally.tybu.me"
          resource_record_name  = "_abc.dev.talktally.tybu.me."
          resource_record_type  = "CNAME"
          resource_record_value = "_xyz.acm-validations.aws."
        },
      ]
    }
  }

  mock_data "aws_region" {
    defaults = {
      region = "eu-central-1"
    }
  }

  # The alerts topic of the bootstrap stack (observability.tf).
  mock_data "aws_sns_topic" {
    defaults = {
      arn = "arn:aws:sns:eu-central-1:123456789012:talktally-alerts"
    }
  }
}

# The archive is built from services/api/dist, which exists only after
# `pnpm build`. Mocked, the tests need no bundle.
mock_provider "archive" {}

# The boundary policy lives in the bootstrap stack; the mock gives it a fixed
# ARN so the tests can compare it.
override_data {
  target = data.aws_iam_policy.workload_boundary
  values = {
    arn = "arn:aws:iam::123456789012:policy/talktally-workload-boundary"
  }
}

run "names_use_the_environment_prefix" {
  command = plan

  assert {
    condition     = local.name_prefix == "talktally-dev-"
    error_message = "Resource names in dev must start with talktally-dev-."
  }

  assert {
    condition     = aws_resourcegroups_group.environment.name == "talktally-dev-resources"
    error_message = "The resource group must be named talktally-dev-resources."
  }
}

run "resource_group_selects_only_this_environment" {
  command = plan

  assert {
    condition = jsondecode(aws_resourcegroups_group.environment.resource_query[0].query) == {
      ResourceTypeFilters = ["AWS::AllSupported"]
      TagFilters = [
        { Key = "Project", Values = ["talktally"] },
        { Key = "Environment", Values = ["dev"] },
      ]
    }
    error_message = "The resource group must select all resources tagged Project=talktally and Environment=dev."
  }
}

# AWS checks the description only when it creates the group, so plan cannot
# catch it (#93). Pattern from the CreateGroup error message.
run "resource_group_description_uses_allowed_characters" {
  command = plan

  assert {
    condition     = can(regex("^[\\sa-zA-Z0-9_.-]*$", aws_resourcegroups_group.environment.description))
    error_message = "The resource group description may contain only letters, digits, spaces, '_', '.' and '-'."
  }
}

# User pool settings from ADR-0032. A changed value here is a decision to
# record first; some (username_attributes) would replace the pool and give
# every user a new sub.
run "user_pool_is_invite_only_with_email_sign_in" {
  command = plan

  assert {
    condition     = aws_cognito_user_pool.users.name == "talktally-dev-users"
    error_message = "The user pool must be named talktally-dev-users."
  }

  assert {
    condition     = aws_cognito_user_pool.users.user_pool_tier == "ESSENTIALS"
    error_message = "The user pool must use the Essentials tier (ADR-0004)."
  }

  assert {
    condition     = aws_cognito_user_pool.users.admin_create_user_config[0].allow_admin_create_user_only
    error_message = "Self sign-up must be disabled: only administrators create users."
  }

  assert {
    condition     = aws_cognito_user_pool.users.deletion_protection == "ACTIVE"
    error_message = "Deletion protection must stay active: a new pool orphans every user's data."
  }

  assert {
    condition     = aws_cognito_user_pool.users.username_attributes == toset(["email"]) && !aws_cognito_user_pool.users.username_configuration[0].case_sensitive
    error_message = "Users must sign in with their email address, case-insensitive."
  }

  assert {
    condition     = aws_cognito_user_pool.users.user_attribute_update_settings[0].attributes_require_verification_before_update == toset(["email"])
    error_message = "A changed email must be verified before it replaces the old one."
  }
}

run "user_pool_sends_invitations_by_cognito_email" {
  command = plan

  assert {
    condition     = aws_cognito_user_pool.users.email_configuration[0].email_sending_account == "COGNITO_DEFAULT"
    error_message = "Email must be sent by Cognito's default email until the SES sender exists (ADR-0032)."
  }

  # Cognito does not deliver an invitation whose template lacks a placeholder.
  assert {
    condition = alltrue([
      for placeholder in ["{username}", "{####}"] :
      strcontains(aws_cognito_user_pool.users.admin_create_user_config[0].invite_message_template[0].email_message, placeholder)
    ])
    error_message = "The invitation email must contain {username} and {####}."
  }

  # CreateUserPool rejects an empty SMS template (at least 6 characters), and
  # the provider sends an empty one when it is not set, although invitations go
  # only by email. Plan cannot catch it, so the test does.
  assert {
    condition = try(alltrue([
      for placeholder in ["{username}", "{####}"] :
      strcontains(aws_cognito_user_pool.users.admin_create_user_config[0].invite_message_template[0].sms_message, placeholder)
    ]), false)
    error_message = "The invitation SMS template must be set and contain {username} and {####}."
  }

  assert {
    condition     = strcontains(aws_cognito_user_pool.users.admin_create_user_config[0].invite_message_template[0].email_message, "expires in ${aws_cognito_user_pool.users.password_policy[0].temporary_password_validity_days} days")
    error_message = "The invitation email must state the validity of the temporary password from the password policy."
  }

  assert {
    condition     = strcontains(aws_cognito_user_pool.users.admin_create_user_config[0].invite_message_template[0].email_message, "<a href=\"https://dev.talktally.tybu.me/sign-in\">")
    error_message = "The invitation email must link to the sign-in page of the dev web app."
  }
}

run "user_pool_password_and_mfa_settings" {
  command = plan

  assert {
    condition = (
      aws_cognito_user_pool.users.password_policy[0].minimum_length == 15
      && !aws_cognito_user_pool.users.password_policy[0].require_lowercase
      && !aws_cognito_user_pool.users.password_policy[0].require_uppercase
      && !aws_cognito_user_pool.users.password_policy[0].require_numbers
      && !aws_cognito_user_pool.users.password_policy[0].require_symbols
    )
    error_message = "Passwords must have at least 15 characters and no composition rules (NIST SP 800-63B Rev. 4)."
  }

  assert {
    condition     = aws_cognito_user_pool.users.password_policy[0].temporary_password_validity_days == 7
    error_message = "Temporary passwords must be valid for 7 days."
  }

  assert {
    condition     = aws_cognito_user_pool.users.mfa_configuration == "OPTIONAL" && aws_cognito_user_pool.users.software_token_mfa_configuration[0].enabled
    error_message = "MFA must be optional, with TOTP enabled."
  }

  assert {
    condition     = length(aws_cognito_user_pool.users.sms_configuration) == 0
    error_message = "SMS must not be configured: no SMS MFA or SMS messages."
  }

  assert {
    condition     = [for mechanism in aws_cognito_user_pool.users.account_recovery_setting[0].recovery_mechanism : mechanism.name] == ["verified_email"]
    error_message = "Account recovery must use only the verified email."
  }
}

run "app_clients_are_public_and_use_srp_only" {
  command = plan

  assert {
    condition     = keys(aws_cognito_user_pool_client.app) == ["capture", "mobile", "web"]
    error_message = "There must be exactly three app clients: web, capture and mobile."
  }

  assert {
    condition = alltrue([
      for key, client in aws_cognito_user_pool_client.app : client.name == "talktally-dev-${key}"
    ])
    error_message = "App clients must be named talktally-dev-<app>."
  }

  assert {
    condition     = alltrue([for client in aws_cognito_user_pool_client.app : client.generate_secret == false])
    error_message = "App clients must be public: no client secret."
  }

  assert {
    condition = alltrue([
      for client in aws_cognito_user_pool_client.app :
      toset(client.explicit_auth_flows) == toset(["ALLOW_USER_SRP_AUTH"])
    ])
    error_message = "App clients must allow only SRP sign-in; rotation requires REFRESH_TOKEN_AUTH to be off."
  }

  assert {
    condition = alltrue([
      for client in aws_cognito_user_pool_client.app :
      client.refresh_token_rotation[0].feature == "ENABLED"
      && client.refresh_token_rotation[0].retry_grace_period_seconds == 10
    ])
    error_message = "App clients must rotate refresh tokens, with a 10-second grace period for retries."
  }

  # Callback URLs and OAuth scopes need this flag, so it covers them too.
  assert {
    condition     = alltrue([for client in aws_cognito_user_pool_client.app : client.allowed_oauth_flows_user_pool_client == false])
    error_message = "App clients must not use OAuth flows (no hosted login page)."
  }

  assert {
    condition = alltrue([
      for client in aws_cognito_user_pool_client.app :
      client.prevent_user_existence_errors == "ENABLED" && client.enable_token_revocation
    ])
    error_message = "App clients must hide whether a user exists and allow token revocation."
  }
}

run "app_client_token_lifetimes" {
  command = plan

  assert {
    condition = alltrue([
      for client in aws_cognito_user_pool_client.app :
      client.access_token_validity == 60 && client.id_token_validity == 60
      && client.token_validity_units[0].access_token == "minutes"
      && client.token_validity_units[0].id_token == "minutes"
      && client.token_validity_units[0].refresh_token == "days"
    ])
    error_message = "Access and ID tokens must be valid for 60 minutes."
  }

  assert {
    condition     = aws_cognito_user_pool_client.app["web"].refresh_token_validity == 30
    error_message = "Web refresh tokens must be valid for 30 days."
  }

  # The capture app keeps its tokens in browser storage, like the web app (ADR-0033).
  assert {
    condition     = aws_cognito_user_pool_client.app["capture"].refresh_token_validity == 30
    error_message = "Capture refresh tokens must be valid for 30 days."
  }

  assert {
    condition     = aws_cognito_user_pool_client.app["mobile"].refresh_token_validity == 90
    error_message = "Mobile refresh tokens must be valid for 90 days."
  }
}

# Key design from DOMAIN (ADR-0006). A changed key would replace the table and
# lose its data; prevent_destroy makes such a plan fail.
run "table_uses_the_single_table_key_design" {
  command = plan

  assert {
    condition     = aws_dynamodb_table.main.name == "talktally-dev-main"
    error_message = "The table must be named talktally-dev-main."
  }

  assert {
    condition     = aws_dynamodb_table.main.billing_mode == "PAY_PER_REQUEST"
    error_message = "The table must use on-demand capacity (ADR-0002)."
  }

  assert {
    condition     = aws_dynamodb_table.main.hash_key == "PK" && aws_dynamodb_table.main.range_key == "SK"
    error_message = "The table keys must be PK (partition) and SK (sort)."
  }

  # Declaring an attribute that no key uses makes every plan show a change.
  assert {
    condition = toset([
      for attribute in aws_dynamodb_table.main.attribute : "${attribute.name}:${attribute.type}"
    ]) == toset(["PK:S", "SK:S", "GSI1PK:S", "GSI1SK:S"])
    error_message = "Only the string key attributes PK, SK, GSI1PK and GSI1SK may be declared."
  }

  assert {
    condition = length(aws_dynamodb_table.main.global_secondary_index) == 1 && alltrue([
      for index in aws_dynamodb_table.main.global_secondary_index :
      index.name == "GSI1" && index.projection_type == "ALL"
      && toset([for key in index.key_schema : "${key.key_type}:${key.attribute_name}"]) == toset(["HASH:GSI1PK", "RANGE:GSI1SK"])
    ])
    error_message = "The only index must be GSI1, keyed by GSI1PK and GSI1SK, with projection ALL."
  }
}

run "table_streams_changes_and_expires_items" {
  command = plan

  # The event bus needs old and new images to see transitions (ADR-0018).
  assert {
    condition     = aws_dynamodb_table.main.stream_enabled && aws_dynamodb_table.main.stream_view_type == "NEW_AND_OLD_IMAGES"
    error_message = "The stream must be enabled with new and old images."
  }

  assert {
    condition     = one(aws_dynamodb_table.main.ttl).enabled && one(aws_dynamodb_table.main.ttl).attribute_name == "expiresAt"
    error_message = "TTL must be enabled on the attribute expiresAt."
  }
}

run "table_is_protected_from_deletion" {
  command = plan

  assert {
    condition     = aws_dynamodb_table.main.deletion_protection_enabled
    error_message = "Deletion protection must stay on: deleting the table deletes all user data."
  }
}

# Resolver Lambda (ADR-0005, ADR-0035).
run "api_function_runs_the_bundle_on_node_24_arm64" {
  # Apply with the mocked provider: the environment names the bucket, whose
  # name a plan does not know yet.
  command = apply

  assert {
    condition     = aws_lambda_function.api.function_name == "talktally-dev-api"
    error_message = "The resolver function must be named talktally-dev-api."
  }

  assert {
    condition = (
      aws_lambda_function.api.runtime == "nodejs24.x"
      && aws_lambda_function.api.architectures == tolist(["arm64"])
      && aws_lambda_function.api.handler == "index.handler"
    )
    error_message = "The function must run index.handler on Node.js 24 on arm64."
  }

  assert {
    condition = (
      endswith(data.archive_file.api.source_file, "/services/api/dist/index.mjs")
      && data.archive_file.api.output_file_mode == "0644"
      && aws_lambda_function.api.filename == data.archive_file.api.output_path
      && aws_lambda_function.api.source_code_hash == data.archive_file.api.output_base64sha256
    )
    error_message = "The function must deploy the zipped bundle of services/api with a fixed file mode and the hash of the zip."
  }

  # AppSync waits at most 30 seconds for a Lambda resolver.
  assert {
    condition     = aws_lambda_function.api.timeout < 30
    error_message = "The function timeout must stay below the 30-second AppSync limit."
  }

  assert {
    condition     = aws_lambda_function.api.tracing_config[0].mode == "Active"
    error_message = "X-Ray tracing must be active (ADR-0015)."
  }

  assert {
    condition = aws_lambda_function.api.environment[0].variables == tomap({
      TABLE_NAME                       = "talktally-dev-main"
      MINIMUM_CLIENT_VERSION_PARAMETER = "/talktally-dev-api/minimum-client-version"
      AUDIO_BUCKET                     = "talktally-dev-audio-example"
      DEMO_QUOTAS                      = jsonencode({ maxAudioSecondsPerEntry = 120, dictationSecondsPerDay = 300, aiCallsPerDay = 10 })
      POWERTOOLS_SERVICE_NAME          = "api"
      POWERTOOLS_LOG_LEVEL             = "INFO"
    })
    error_message = "The function must get the table, the parameter, the audio bucket, the demo quotas of DOMAIN, the service name and log level INFO, and nothing else."
  }
}

run "api_function_logs_to_its_log_group_with_retention" {
  command = plan

  assert {
    condition = (
      aws_cloudwatch_log_group.api.name == "/aws/lambda/talktally-dev-api"
      && aws_lambda_function.api.logging_config[0].log_group == aws_cloudwatch_log_group.api.name
    )
    error_message = "The function must log to /aws/lambda/talktally-dev-api."
  }

  assert {
    condition     = aws_cloudwatch_log_group.api.retention_in_days == 14
    error_message = "Logs must expire after 14 days in dev (ADR-0002)."
  }
}

run "minimum_client_version_is_a_semantic_version" {
  command = plan

  assert {
    condition = (
      aws_ssm_parameter.minimum_client_version.type == "String"
      && can(regex("^[0-9]+[.][0-9]+[.][0-9]+$", aws_ssm_parameter.minimum_client_version.value))
    )
    error_message = "The minimum client version must be a plain String such as 1.2.3; the resolver rejects anything else."
  }
}

# Apply with the mocked provider: the policy refers to ARNs that a plan does
# not know yet. Nothing is created in AWS.
run "api_role_has_the_boundary_and_least_privilege" {
  command = apply

  assert {
    condition     = aws_iam_role.api.name == "talktally-dev-api"
    error_message = "The role must be named talktally-dev-api (the deploy role manages only talktally-dev-* roles)."
  }

  assert {
    condition     = aws_iam_role.api.permissions_boundary == "arn:aws:iam::123456789012:policy/talktally-workload-boundary"
    error_message = "The role must carry the workload boundary (ADR-0027)."
  }

  assert {
    condition = jsondecode(aws_iam_role.api.assume_role_policy).Statement == [
      {
        Effect    = "Allow"
        Principal = { Service = "lambda.amazonaws.com" }
        Action    = "sts:AssumeRole"
      },
    ]
    error_message = "Only Lambda may assume the role."
  }

  assert {
    condition = {
      for statement in jsondecode(aws_iam_role_policy.api.policy).Statement :
      statement.Sid => [statement.Effect, statement.Action, statement.Resource]
      } == {
      ReadItems                = ["Allow", ["dynamodb:GetItem", "dynamodb:Query"], aws_dynamodb_table.main.arn]
      WriteItems               = ["Allow", ["dynamodb:ConditionCheckItem", "dynamodb:PutItem", "dynamodb:UpdateItem"], aws_dynamodb_table.main.arn]
      SignUploads              = ["Allow", ["s3:PutObject"], "arn:aws:s3:::talktally-dev-audio-example/uploads/*"]
      ReadMinimumClientVersion = ["Allow", ["ssm:GetParameter"], aws_ssm_parameter.minimum_client_version.arn]
      WriteLogs                = ["Allow", ["logs:CreateLogStream", "logs:PutLogEvents"], "${aws_cloudwatch_log_group.api.arn}:log-stream:*"]
    }
    error_message = "The role may only read, query and write items of the table, sign uploads under uploads/, read the parameter and write its own logs."
  }

  assert {
    condition     = aws_iam_role_policy_attachments_exclusive.api.policy_arns == toset(["arn:aws:iam::aws:policy/AWSXRayDaemonWriteAccess"])
    error_message = "The only managed policy must be AWSXRayDaemonWriteAccess."
  }
}

# AppSync API (ADR-0005). Apply with the mocked provider, because the checks
# compare IDs and ARNs that a plan does not know yet.
run "graphql_api_uses_the_user_pool_and_iam" {
  command = apply

  assert {
    condition     = aws_appsync_graphql_api.main.name == "talktally-dev-api"
    error_message = "The GraphQL API must be named talktally-dev-api."
  }

  assert {
    condition = (
      aws_appsync_graphql_api.main.authentication_type == "AMAZON_COGNITO_USER_POOLS"
      && aws_appsync_graphql_api.main.user_pool_config[0].user_pool_id == aws_cognito_user_pool.users.id
      && aws_appsync_graphql_api.main.user_pool_config[0].default_action == "ALLOW"
    )
    error_message = "Clients must sign in with the user pool, the default mode."
  }

  assert {
    condition     = [for provider in aws_appsync_graphql_api.main.additional_authentication_provider : provider.authentication_type] == ["AWS_IAM"]
    error_message = "IAM must be the only additional mode (backend services)."
  }

  assert {
    condition = (
      aws_appsync_graphql_api.main.log_config[0].field_log_level == "ERROR"
      && aws_appsync_graphql_api.main.log_config[0].exclude_verbose_content
      && aws_appsync_graphql_api.main.log_config[0].cloudwatch_logs_role_arn == aws_iam_role.api_logs.arn
    )
    error_message = "The API must log only errors and no verbose content (ADR-0015)."
  }

  assert {
    condition     = aws_appsync_graphql_api.main.xray_enabled
    error_message = "X-Ray tracing must be enabled (ADR-0015)."
  }

  assert {
    condition = (
      aws_cloudwatch_log_group.appsync.name == "/aws/appsync/apis/${aws_appsync_graphql_api.main.id}"
      && aws_cloudwatch_log_group.appsync.retention_in_days == 14
    )
    error_message = "AppSync logs must go to its log group, which expires logs after 14 days in dev (ADR-0002)."
  }
}

run "graphql_api_resolves_fields_with_the_lambda" {
  command = apply

  assert {
    condition = (
      aws_appsync_datasource.api.type == "AWS_LAMBDA"
      && aws_appsync_datasource.api.lambda_config[0].function_arn == aws_lambda_function.api.arn
      && aws_appsync_datasource.api.service_role_arn == aws_iam_role.api_data_source.arn
    )
    error_message = "The data source must be the resolver Lambda, called with its own role."
  }

  assert {
    condition = alltrue([
      for key, resolver in aws_appsync_resolver.lambda :
      "${resolver.type}.${resolver.field}" == key
      && resolver.kind == "UNIT"
      && resolver.data_source == aws_appsync_datasource.api.name
      && resolver.request_template == null
      && resolver.response_template == null
    ])
    error_message = "Every Lambda field must have a direct Lambda resolver (no mapping templates)."
  }

  assert {
    condition = keys(aws_appsync_resolver.lambda) == [
      "Mutation.archiveProject",
      "Mutation.createEntryUpload",
      "Mutation.createProject",
      "Mutation.setEngagement",
      "Mutation.updateProject",
      "Mutation.updateSettings",
      "Query.me",
      "Query.project",
      "Query.projects",
      "Query.templates",
    ]
    error_message = "The settings, project and entry fields must be resolved by the Lambda."
  }
}

run "graphql_api_roles_have_the_boundary_and_least_privilege" {
  command = apply

  assert {
    condition = alltrue([
      for role in [aws_iam_role.api_logs, aws_iam_role.api_data_source] :
      role.permissions_boundary == "arn:aws:iam::123456789012:policy/talktally-workload-boundary"
    ])
    error_message = "The AppSync roles must carry the workload boundary (ADR-0027)."
  }

  assert {
    condition     = aws_iam_role.api_logs.name == "talktally-dev-api-logs" && aws_iam_role.api_data_source.name == "talktally-dev-api-data-source"
    error_message = "The AppSync roles must be named talktally-dev-api-logs and talktally-dev-api-data-source."
  }

  assert {
    condition = jsondecode(aws_iam_role.api_data_source.assume_role_policy).Statement == [
      {
        Effect    = "Allow"
        Principal = { Service = "appsync.amazonaws.com" }
        Action    = "sts:AssumeRole"
        Condition = { ArnEquals = { "aws:SourceArn" = aws_appsync_graphql_api.main.arn } }
      },
    ]
    error_message = "Only this AppSync API may assume the data source role."
  }

  assert {
    condition = jsondecode(aws_iam_role.api_logs.assume_role_policy).Statement == [
      {
        Effect    = "Allow"
        Principal = { Service = "appsync.amazonaws.com" }
        Action    = "sts:AssumeRole"
        Condition = {
          StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id }
          ArnLike      = { "aws:SourceArn" = "arn:aws:appsync:eu-central-1:${data.aws_caller_identity.current.account_id}:apis/*" }
        }
      },
    ]
    error_message = "Only AppSync APIs in this account and region may assume the logging role."
  }

  assert {
    condition = [
      for statement in jsondecode(aws_iam_role_policy.api_data_source.policy).Statement :
      [statement.Effect, statement.Action, statement.Resource]
    ] == [["Allow", ["lambda:InvokeFunction"], aws_lambda_function.api.arn]]
    error_message = "The data source role may only invoke the resolver Lambda."
  }

  assert {
    condition = [
      for statement in jsondecode(aws_iam_role_policy.api_logs.policy).Statement :
      [statement.Effect, statement.Action, statement.Resource]
    ] == [["Allow", ["logs:CreateLogStream", "logs:PutLogEvents"], "${aws_cloudwatch_log_group.appsync.arn}:log-stream:*"]]
    error_message = "The logging role may only write to the AppSync log group."
  }
}

run "outputs_configure_the_apps" {
  command = apply

  assert {
    condition = output.web_app_config == {
      region           = "eu-central-1"
      userPoolId       = aws_cognito_user_pool.users.id
      userPoolClientId = aws_cognito_user_pool_client.app["web"].id
      graphqlUrl       = "https://example.appsync-api.eu-central-1.amazonaws.com/graphql"
      errorReporting = {
        dsn         = local.sentry_dsns["web"]
        environment = "dev"
      }
    }
    error_message = "web_app_config must hold the region, the pool, the web client, the GraphQL URL and the web Sentry project."
  }

  assert {
    condition = output.capture_app_config == {
      region           = "eu-central-1"
      userPoolId       = aws_cognito_user_pool.users.id
      userPoolClientId = aws_cognito_user_pool_client.app["capture"].id
      graphqlUrl       = "https://example.appsync-api.eu-central-1.amazonaws.com/graphql"
      errorReporting = {
        dsn         = local.sentry_dsns["capture"]
        environment = "dev"
      }
    }
    error_message = "capture_app_config must hold the region, the pool, the capture client, the GraphQL URL and the capture Sentry project."
  }

  # The deploy jobs write each app's config.json from this output.
  assert {
    condition = (
      keys(output.sites) == ["capture", "web"]
      && output.sites["web"].config == output.web_app_config
      && output.sites["capture"].config == output.capture_app_config
      && output.sites["web"].bucket == module.web.bucket_name
      && output.sites["capture"].distribution_id == module.capture.distribution_id
    )
    error_message = "sites must hold the deploy targets and the configuration of the web and capture apps."
  }
}

run "apps_are_hosted_on_dev_subdomains" {
  command = apply

  assert {
    condition     = output.sites["web"].url == "https://dev.talktally.tybu.me"
    error_message = "The web app must be served on dev.talktally.tybu.me."
  }

  assert {
    condition     = output.sites["capture"].url == "https://capture.dev.talktally.tybu.me"
    error_message = "The capture app must be served on capture.dev.talktally.tybu.me."
  }

  # Both apps call the same API with the same client package; only the capture
  # app uploads recordings, straight to the audio bucket (ADR-0039).
  assert {
    condition = module.capture.content_security_policy == replace(
      module.web.content_security_policy,
      "https://o4512540168355840.ingest.de.sentry.io;",
      "https://o4512540168355840.ingest.de.sentry.io https://talktally-dev-audio-example.s3.eu-central-1.amazonaws.com;",
    )
    error_message = "The capture app must have the web app's Content Security Policy plus connections to the audio bucket."
  }

  # The Content Security Policy lets the app reach only Cognito, AppSync (with
  # its real-time endpoint for change signals) and the Sentry ingest host.
  assert {
    condition = strcontains(
      module.web.content_security_policy,
      "connect-src 'self' https://cognito-idp.eu-central-1.amazonaws.com https://example.appsync-api.eu-central-1.amazonaws.com wss://example.appsync-realtime-api.eu-central-1.amazonaws.com https://o4512540168355840.ingest.de.sentry.io;",
    )
    error_message = "The web app may connect only to itself, the Cognito endpoint of the region, the AppSync API and its real-time endpoint, and Sentry."
  }

  # The Sentry DSNs must point at the ingest host that the CSP allows.
  assert {
    condition = alltrue([
      for dsn in values(local.sentry_dsns) :
      startswith(dsn, "https://") && strcontains(dsn, "@o4512540168355840.ingest.de.sentry.io/")
    ])
    error_message = "Every Sentry DSN must use the ingest host in connect-src."
  }
}

# AppSync resolves the change signal fields itself (ADR-0018).
run "graphql_api_resolves_change_signals_in_appsync" {
  command = apply

  assert {
    condition     = aws_appsync_datasource.none.type == "NONE"
    error_message = "The change signal fields must use a NONE data source: no Lambda, no table."
  }

  assert {
    condition     = keys(aws_appsync_resolver.js) == ["Mutation.publishChange", "Subscription.onChange"]
    error_message = "Mutation.publishChange and Subscription.onChange must be resolved in AppSync."
  }

  assert {
    condition = alltrue([
      for key, resolver in aws_appsync_resolver.js :
      "${resolver.type}.${resolver.field}" == key
      && resolver.kind == "UNIT"
      && resolver.data_source == aws_appsync_datasource.none.name
      && resolver.runtime[0].name == "APPSYNC_JS"
      && resolver.runtime[0].runtime_version == "1.0.0"
    ])
    error_message = "Every change signal field must have a JavaScript unit resolver on the NONE data source."
  }

  # The tested code is the deployed code.
  assert {
    condition = (
      aws_appsync_resolver.js["Mutation.publishChange"].code == file("${path.module}/../../../../packages/graphql-schema/resolvers/publish-change.js")
      && aws_appsync_resolver.js["Subscription.onChange"].code == file("${path.module}/../../../../packages/graphql-schema/resolvers/on-change.js")
    )
    error_message = "The resolvers must deploy the code in packages/graphql-schema/resolvers."
  }
}

# Event bus of the environment (ADR-0013).
run "event_bus_keeps_an_archive" {
  command = apply

  assert {
    condition     = aws_cloudwatch_event_bus.main.name == "talktally-dev-events"
    error_message = "The event bus must be named talktally-dev-events."
  }

  assert {
    condition = (
      aws_cloudwatch_event_archive.main.event_source_arn == aws_cloudwatch_event_bus.main.arn
      && aws_cloudwatch_event_archive.main.retention_days == 7
      && aws_cloudwatch_event_archive.main.event_pattern == null
    )
    error_message = "The archive must keep every event of the bus for 7 days."
  }
}

# The pipe is the only reader of the stream that leaves the table: it must
# copy nothing but the signal attributes (ADR-0018, ADR-0015).
run "changes_pipe_copies_only_signal_attributes" {
  command = apply

  assert {
    condition = (
      aws_pipes_pipe.changes.source == aws_dynamodb_table.main.stream_arn
      && aws_pipes_pipe.changes.target == aws_cloudwatch_event_bus.main.arn
      && aws_pipes_pipe.changes.role_arn == aws_iam_role.changes_pipe.arn
    )
    error_message = "The pipe must read the table stream and put events on the bus with its own role."
  }

  assert {
    condition = jsondecode(aws_pipes_pipe.changes.target_parameters[0].input_template) == {
      version   = 1
      eventName = "<$.eventName>"
      newImage = {
        ownerId    = "<$.dynamodb.NewImage.ownerId.S>"
        projectId  = "<$.dynamodb.NewImage.projectId.S>"
        entityType = "<$.dynamodb.NewImage.entityType.S>"
        entityId   = "<$.dynamodb.NewImage.entityId.S>"
      }
      oldImage = {
        ownerId    = "<$.dynamodb.OldImage.ownerId.S>"
        projectId  = "<$.dynamodb.OldImage.projectId.S>"
        entityType = "<$.dynamodb.OldImage.entityType.S>"
        entityId   = "<$.dynamodb.OldImage.entityId.S>"
      }
    }
    error_message = "The pipe must send the event name and the four signal attributes of each image, and nothing else."
  }

  assert {
    condition = (
      aws_pipes_pipe.changes.target_parameters[0].eventbridge_event_bus_parameters[0].source == "talktally.table"
      && aws_pipes_pipe.changes.target_parameters[0].eventbridge_event_bus_parameters[0].detail_type == "ItemChanged"
    )
    error_message = "The pipe events must have the source talktally.table and the detail type ItemChanged."
  }

  # Usage and idempotency items have no entityType and give no signal.
  assert {
    condition = toset([
      for filter in aws_pipes_pipe.changes.source_parameters[0].filter_criteria[0].filter : jsondecode(filter.pattern)
      ]) == toset([
      { dynamodb = { NewImage = { entityType = { S = [{ exists = true }] } } } },
      { dynamodb = { OldImage = { entityType = { S = [{ exists = true }] } } } },
    ])
    error_message = "The pipe must pass only records whose new or old image has an entityType."
  }

  assert {
    condition = (
      aws_pipes_pipe.changes.source_parameters[0].dynamodb_stream_parameters[0].starting_position == "TRIM_HORIZON"
      && aws_pipes_pipe.changes.source_parameters[0].dynamodb_stream_parameters[0].batch_size == 10
      && aws_pipes_pipe.changes.source_parameters[0].dynamodb_stream_parameters[0].maximum_batching_window_in_seconds == 0
      && aws_pipes_pipe.changes.source_parameters[0].dynamodb_stream_parameters[0].maximum_record_age_in_seconds == 3600
      && aws_pipes_pipe.changes.source_parameters[0].dynamodb_stream_parameters[0].maximum_retry_attempts == 10
      && aws_pipes_pipe.changes.source_parameters[0].dynamodb_stream_parameters[0].dead_letter_config[0].arn == aws_sqs_queue.change_signals_dlq.arn
    )
    error_message = "The pipe must send each record at once in batches of at most 10, retry a failed batch 10 times within an hour and then dead-letter it."
  }
}

run "change_signal_rules_publish_each_kind_of_change" {
  command = apply

  assert {
    condition = {
      for key, rule in aws_cloudwatch_event_rule.change_signal : key => jsondecode(rule.event_pattern)
      } == {
      created = {
        source        = ["talktally.table"]
        "detail-type" = ["ItemChanged"]
        detail        = { eventName = ["INSERT"], newImage = { entityType = [{ "anything-but" = "" }] } }
      }
      updated = {
        source        = ["talktally.table"]
        "detail-type" = ["ItemChanged"]
        detail        = { eventName = ["MODIFY"], newImage = { entityType = [{ "anything-but" = "" }] } }
      }
      deleted = {
        source        = ["talktally.table"]
        "detail-type" = ["ItemChanged"]
        detail        = { eventName = ["REMOVE"], oldImage = { entityType = [{ "anything-but" = "" }] } }
      }
    }
    error_message = "One rule per stream event name must match the ItemChanged events whose image of that kind names an entity."
  }

  assert {
    condition     = alltrue([for rule in aws_cloudwatch_event_rule.change_signal : rule.event_bus_name == aws_cloudwatch_event_bus.main.name])
    error_message = "The rules must belong to the environment's bus."
  }

  # The target is the GraphQL endpoint, named by the host of the GraphQL URL
  # (https://example.appsync-api...), not by the API ID.
  assert {
    condition = alltrue([
      for target in aws_cloudwatch_event_target.change_signal :
      target.arn == "arn:aws:appsync:eu-central-1:123456789012:endpoints/graphql-api/example"
      && target.role_arn == aws_iam_role.change_signals.arn
      && target.appsync_target[0].graphql_operation == "mutation PublishChange($input: ChangeSignalInput!) { publishChange(input: $input) { ownerId projectId entityType entityId changeKind } }"
    ])
    error_message = "Every rule must call publishChange on the GraphQL endpoint with the change signals role, selecting every field of the signal."
  }

  # INSERT and MODIFY describe the new image; REMOVE only has the old one.
  assert {
    condition = keys(aws_cloudwatch_event_target.change_signal) == ["created", "deleted", "updated"] && alltrue([
      for key, kind in {
        created = ["newImage", "CREATED"]
        updated = ["newImage", "UPDATED"]
        deleted = ["oldImage", "DELETED"]
      } :
      aws_cloudwatch_event_target.change_signal[key].input_transformer[0].input_paths == tomap({
        ownerId    = "$.detail.${kind[0]}.ownerId"
        projectId  = "$.detail.${kind[0]}.projectId"
        entityType = "$.detail.${kind[0]}.entityType"
        entityId   = "$.detail.${kind[0]}.entityId"
      })
      && jsondecode(aws_cloudwatch_event_target.change_signal[key].input_transformer[0].input_template) == {
        input = {
          ownerId    = "<ownerId>"
          projectId  = "<projectId>"
          entityType = "<entityType>"
          entityId   = "<entityId>"
          changeKind = kind[1]
        }
      }
    ])
    error_message = "Each rule must pass the signal attributes of its image and its change kind as the input of publishChange."
  }

  assert {
    condition = alltrue([
      for target in aws_cloudwatch_event_target.change_signal :
      target.retry_policy[0].maximum_event_age_in_seconds == 3600
      && target.retry_policy[0].maximum_retry_attempts == 10
      && target.dead_letter_config[0].arn == aws_sqs_queue.change_signals_dlq.arn
    ])
    error_message = "Every rule must retry a signal 10 times within an hour and then dead-letter it."
  }
}

run "change_signal_roles_have_the_boundary_and_least_privilege" {
  command = apply

  assert {
    condition = (
      aws_iam_role.changes_pipe.name == "talktally-dev-changes-pipe"
      && aws_iam_role.change_signals.name == "talktally-dev-change-signals"
      && alltrue([
        for role in [aws_iam_role.changes_pipe, aws_iam_role.change_signals] :
        role.permissions_boundary == "arn:aws:iam::123456789012:policy/talktally-workload-boundary"
      ])
    )
    error_message = "The pipe and rule roles must be named talktally-dev-* and carry the workload boundary (ADR-0027)."
  }

  assert {
    condition = jsondecode(aws_iam_role.changes_pipe.assume_role_policy).Statement == [
      {
        Effect    = "Allow"
        Principal = { Service = "pipes.amazonaws.com" }
        Action    = "sts:AssumeRole"
        Condition = {
          StringEquals = {
            "aws:SourceAccount" = "123456789012"
            "aws:SourceArn"     = "arn:aws:pipes:eu-central-1:123456789012:pipe/talktally-dev-changes"
          }
        }
      },
    ]
    error_message = "Only the changes pipe may assume the pipe role."
  }

  assert {
    condition = {
      for statement in jsondecode(aws_iam_role_policy.changes_pipe.policy).Statement :
      statement.Sid => [statement.Effect, statement.Action, statement.Resource]
      } == {
      ReadStream        = ["Allow", ["dynamodb:DescribeStream", "dynamodb:GetRecords", "dynamodb:GetShardIterator", "dynamodb:ListStreams"], aws_dynamodb_table.main.stream_arn]
      PutEvents         = ["Allow", ["events:PutEvents"], aws_cloudwatch_event_bus.main.arn]
      SendFailedBatches = ["Allow", ["sqs:SendMessage"], aws_sqs_queue.change_signals_dlq.arn]
    }
    error_message = "The pipe role may only read the table stream, put events on the bus and dead-letter failed batches."
  }

  assert {
    condition = jsondecode(aws_iam_role.change_signals.assume_role_policy).Statement == [
      {
        Effect    = "Allow"
        Principal = { Service = "events.amazonaws.com" }
        Action    = "sts:AssumeRole"
        Condition = {
          StringEquals = { "aws:SourceAccount" = "123456789012" }
          ArnLike      = { "aws:SourceArn" = "arn:aws:events:eu-central-1:123456789012:rule/talktally-dev-events/talktally-dev-change-signal-*" }
        }
      },
    ]
    error_message = "Only the change signal rules of the bus may assume the rule role."
  }

  # The role can call no other field: not updateSettings, not me.
  assert {
    condition = [
      for statement in jsondecode(aws_iam_role_policy.change_signals.policy).Statement :
      [statement.Effect, statement.Action, statement.Resource]
    ] == [["Allow", ["appsync:GraphQL"], "arn:aws:appsync:eu-central-1:123456789012:apis/exampleapiid/types/Mutation/fields/publishChange"]]
    error_message = "The rule role may only call Mutation.publishChange."
  }

  assert {
    condition = jsondecode(aws_sqs_queue_policy.change_signals_dlq.policy).Statement == [
      {
        Sid       = "RulesSendUndeliveredSignals"
        Effect    = "Allow"
        Principal = { Service = "events.amazonaws.com" }
        Action    = "sqs:SendMessage"
        Resource  = aws_sqs_queue.change_signals_dlq.arn
        Condition = {
          ArnEquals = { "aws:SourceArn" = [for key in ["created", "deleted", "updated"] : aws_cloudwatch_event_rule.change_signal[key].arn] }
        }
      },
    ]
    error_message = "Only the change signal rules may send to the dead-letter queue."
  }

  assert {
    condition     = aws_sqs_queue.change_signals_dlq.sqs_managed_sse_enabled && aws_sqs_queue.change_signals_dlq.message_retention_seconds == 1209600
    error_message = "The dead-letter queue must be encrypted and keep messages for 14 days."
  }
}

run "alarms_email_the_owner_through_the_alerts_topic" {
  command = apply

  assert {
    condition     = toset(keys(aws_cloudwatch_metric_alarm.main)) == toset(["api-errors", "graphql-5xx", "change-signals-dlq"])
    error_message = "dev must alarm on Lambda errors, GraphQL server errors and the change signals dead-letter queue."
  }

  assert {
    condition = alltrue([
      for alarm in aws_cloudwatch_metric_alarm.main :
      alarm.alarm_actions == toset(["arn:aws:sns:eu-central-1:123456789012:talktally-alerts"]) &&
      alarm.ok_actions == toset(["arn:aws:sns:eu-central-1:123456789012:talktally-alerts"])
    ])
    error_message = "Every alarm must email through the alerts topic when it fires and when it is OK again."
  }

  assert {
    condition = alltrue([
      for alarm in aws_cloudwatch_metric_alarm.main :
      alarm.comparison_operator == "GreaterThanOrEqualToThreshold" && alarm.threshold == 1 && alarm.evaluation_periods == 1 && alarm.period == 300
    ])
    error_message = "Every alarm must fire on the first error or message within five minutes."
  }

  assert {
    condition = (
      aws_cloudwatch_metric_alarm.main["api-errors"].namespace == "AWS/Lambda" &&
      aws_cloudwatch_metric_alarm.main["api-errors"].metric_name == "Errors" &&
      aws_cloudwatch_metric_alarm.main["api-errors"].dimensions == tomap({ FunctionName = "talktally-dev-api" })
    )
    error_message = "The Lambda alarm must watch the errors of the resolver Lambda."
  }

  assert {
    condition = (
      aws_cloudwatch_metric_alarm.main["graphql-5xx"].namespace == "AWS/AppSync" &&
      aws_cloudwatch_metric_alarm.main["graphql-5xx"].metric_name == "5XXError" &&
      aws_cloudwatch_metric_alarm.main["graphql-5xx"].dimensions == tomap({ GraphQLAPIId = aws_appsync_graphql_api.main.id })
    )
    error_message = "The GraphQL alarm must watch the server errors of the API."
  }

  assert {
    condition = (
      aws_cloudwatch_metric_alarm.main["change-signals-dlq"].namespace == "AWS/SQS" &&
      aws_cloudwatch_metric_alarm.main["change-signals-dlq"].metric_name == "ApproximateNumberOfMessagesVisible" &&
      aws_cloudwatch_metric_alarm.main["change-signals-dlq"].dimensions == tomap({ QueueName = "talktally-dev-change-signals-dlq" }) &&
      aws_cloudwatch_metric_alarm.main["change-signals-dlq"].treat_missing_data == "ignore"
    )
    error_message = "The queue alarm must watch the messages of the dead-letter queue and keep its state while SQS sends no metrics."
  }
}

run "dashboard_shows_the_alarms_api_and_change_signals" {
  command = apply

  assert {
    condition     = aws_cloudwatch_dashboard.main.dashboard_name == "talktally-dev-overview"
    error_message = "The dashboard of dev must be named talktally-dev-overview."
  }

  assert {
    condition = toset(jsondecode(aws_cloudwatch_dashboard.main.dashboard_body).widgets[0].properties.alarms) == toset([
      for alarm in aws_cloudwatch_metric_alarm.main : alarm.arn
    ])
    error_message = "The first widget must show every alarm."
  }

  assert {
    condition = alltrue([
      for name in [aws_appsync_graphql_api.main.id, "talktally-dev-api", "talktally-dev-changes", "talktally-dev-change-signals-dlq", "talktally-dev-events"] :
      strcontains(aws_cloudwatch_dashboard.main.dashboard_body, name)
    ])
    error_message = "The dashboard must show the API, the resolver Lambda, the pipe, the rules of the bus and the dead-letter queue."
  }

  # Metrics are matched by their exact set of dimensions, as list-metrics
  # shows them on dev: AppSync's Requests has only Region, and the pipe's
  # Invocations has only PipeName.
  assert {
    condition = (
      !strcontains(aws_cloudwatch_dashboard.main.dashboard_body, "\"AWS/AppSync\",\"Requests\"") &&
      strcontains(aws_cloudwatch_dashboard.main.dashboard_body, trimsuffix(jsonencode(["AWS/AppSync", "Latency", "GraphQLAPIId", aws_appsync_graphql_api.main.id]), "]")) &&
      strcontains(aws_cloudwatch_dashboard.main.dashboard_body, trimsuffix(jsonencode(["AWS/EventBridge/Pipes", "Invocations", "PipeName", "talktally-dev-changes"]), "]"))
    )
    error_message = "The dashboard must count the API's requests with the Latency sample count and select the pipe's invocations by PipeName."
  }
}

run "saved_query_finds_a_request_by_correlation_id" {
  command = plan

  assert {
    condition     = aws_cloudwatch_query_definition.request_by_correlation_id.log_group_names == tolist(["/aws/lambda/talktally-dev-api"])
    error_message = "The query must read the log group of the resolver Lambda."
  }

  assert {
    condition     = strcontains(aws_cloudwatch_query_definition.request_by_correlation_id.query_string, "filter correlation_id = ")
    error_message = "The query must filter by the correlation_id key that the Lambda logs."
  }
}

# Audio bucket (ADR-0031, ADR-0039).
run "audio_bucket_is_private_and_protected" {
  command = apply

  assert {
    condition     = aws_s3_bucket.audio.bucket_prefix == "talktally-dev-audio-"
    error_message = "The audio bucket must be named talktally-dev-audio-<suffix>."
  }

  assert {
    condition = (
      aws_s3_bucket_public_access_block.audio.block_public_acls
      && aws_s3_bucket_public_access_block.audio.block_public_policy
      && aws_s3_bucket_public_access_block.audio.ignore_public_acls
      && aws_s3_bucket_public_access_block.audio.restrict_public_buckets
      && aws_s3_bucket_ownership_controls.audio.rule[0].object_ownership == "BucketOwnerEnforced"
    )
    error_message = "The audio bucket must block all public access and disable ACLs."
  }

  assert {
    condition     = one(aws_s3_bucket_server_side_encryption_configuration.audio.rule).apply_server_side_encryption_by_default[0].sse_algorithm == "AES256"
    error_message = "Recordings must be encrypted at rest (SSE-S3)."
  }

  assert {
    condition = jsondecode(aws_s3_bucket_policy.audio.policy).Statement == [
      {
        Sid       = "DenyInsecureTransport"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource  = ["arn:aws:s3:::talktally-dev-audio-example", "arn:aws:s3:::talktally-dev-audio-example/*"]
        Condition = { Bool = { "aws:SecureTransport" = "false" } }
      },
    ]
    error_message = "The bucket policy must only deny requests without TLS; access comes from IAM."
  }
}

run "audio_bucket_accepts_browser_uploads_only_from_the_capture_app" {
  command = apply

  assert {
    condition = (
      length(aws_s3_bucket_cors_configuration.audio.cors_rule) == 1
      && one(aws_s3_bucket_cors_configuration.audio.cors_rule).allowed_methods == toset(["POST"])
      && one(aws_s3_bucket_cors_configuration.audio.cors_rule).allowed_origins == toset([
        "https://capture.dev.talktally.tybu.me",
        "http://localhost:5175",
      ])
      && one(aws_s3_bucket_cors_configuration.audio.cors_rule).allowed_headers == null
    )
    error_message = "Browsers may only POST, and only from the capture app on dev and its local development server (ADR-0033)."
  }
}

run "audio_bucket_expires_uploads_and_archives_recordings" {
  command = apply

  assert {
    condition = {
      for rule in aws_s3_bucket_lifecycle_configuration.audio.rule : rule.id => {
        status     = rule.status
        prefix     = one(rule.filter).prefix
        expiration = [for expiration in rule.expiration : expiration.days]
        transition = [for transition in rule.transition : [transition.days, transition.storage_class]]
      }
      } == {
      expire-uploads = {
        status     = "Enabled"
        prefix     = "uploads/"
        expiration = [1]
        transition = []
      }
      archive-recordings = {
        status     = "Enabled"
        prefix     = "users/"
        expiration = []
        transition = [[30, "DEEP_ARCHIVE"]]
      }
    }
    error_message = "Unprocessed uploads must expire after a day and recordings move to Deep Archive after 30 days (ADR-0007, ADR-0039)."
  }
}

run "demo_group_exists_in_the_user_pool" {
  command = apply

  assert {
    condition = (
      aws_cognito_user_group.demo.name == "demo"
      && aws_cognito_user_group.demo.user_pool_id == aws_cognito_user_pool.users.id
      && aws_cognito_user_group.demo.role_arn == null
    )
    error_message = "The user pool must have the group demo, without an IAM role (ADR-0039)."
  }
}
