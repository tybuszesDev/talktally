# Sign-in for the web, capture and mobile apps (ADR-0004, settings from ADR-0032,
# the capture client from ADR-0033).
# Essentials tier: free up to 10,000 monthly active users.

locals {
  temporary_password_days = 7
}

# The user pool holds the accounts. Its `sub` is the owner ID of all data in
# DynamoDB, so a new pool would orphan every user's data: deletion protection
# stays on, and settings that force a new pool (such as username_attributes)
# must not change.
resource "aws_cognito_user_pool" "users" {
  name           = "${local.name_prefix}users"
  user_pool_tier = "ESSENTIALS"

  deletion_protection = "ACTIVE"

  # Users sign in with their email address; there is no separate username.
  username_attributes = ["email"]
  username_configuration {
    case_sensitive = false
  }

  # Cognito sends a code to confirm a new email, and the old address stays in
  # use until the user enters it.
  auto_verified_attributes = ["email"]
  user_attribute_update_settings {
    attributes_require_verification_before_update = ["email"]
  }

  # Invite-only: no self sign-up. `pnpm invite <email>` creates users.
  admin_create_user_config {
    allow_admin_create_user_only = true

    invite_message_template {
      email_subject = "Your invitation to TalkTally"
      email_message = <<-EOT
        <p>You have been invited to TalkTally.</p>
        <p>Sign in at <a href="${local.web_url}/sign-in">${local.web_domain}</a> with your email address and this temporary password: <strong>{####}</strong></p>
        <p>You will choose your own password when you first sign in. The temporary password expires in ${local.temporary_password_days} days.</p>
        <p>Account: {username}</p>
      EOT
      # Never sent (invitations go by email), but CreateUserPool rejects an
      # empty SMS template, which the provider sends when this is unset.
      sms_message = "TalkTally account {username}, temporary password {####}"
    }
  }

  # NIST SP 800-63B Rev. 4: at least 15 characters, no composition rules.
  password_policy {
    minimum_length                   = 15
    require_lowercase                = false
    require_uppercase                = false
    require_numbers                  = false
    require_symbols                  = false
    temporary_password_validity_days = local.temporary_password_days
  }

  # Optional authenticator-app codes (TOTP). No SMS: it costs per message and
  # needs an SNS role.
  mfa_configuration = "OPTIONAL"
  software_token_mfa_configuration {
    enabled = true
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  # Sender no-reply@verificationemail.com, at most 50 emails a day for the
  # whole account. An SES sender on talktally.tybu.me replaces it before the
  # public demo or prod (ADR-0032).
  email_configuration {
    email_sending_account = "COGNITO_DEFAULT"
  }
}

# Public app clients: no secret, because a secret cannot be kept in a browser
# or an app bundle. Only SRP sign-in, with no OAuth flows or callback URLs,
# because the apps have their own sign-in screens (ADR-0004).
#
# Refresh token rotation (decided in F-22): every refresh returns a new refresh
# token and invalidates the old one, so a stolen refresh token stops working
# at the owner's next refresh. Amplify JS v6 refreshes with
# GetTokensFromRefreshToken and keeps the new token. The validity window does
# not slide: a session still ends refresh_token_days after the sign-in.
# Rotation requires the REFRESH_TOKEN_AUTH flow to be off.
locals {
  app_clients = {
    # Also used by the desktop app later.
    web = { refresh_token_days = 30 }
    # The interim capture web app (ADR-0033): the settings of web, because its
    # tokens also live in browser storage. Its own client ID shows which app
    # made a call, and it can be removed without touching the others.
    capture = { refresh_token_days = 30 }
    # Tokens are kept in secure storage on the phone.
    mobile = { refresh_token_days = 90 }
  }
}

resource "aws_cognito_user_pool_client" "app" {
  for_each = local.app_clients

  name         = "${local.name_prefix}${each.key}"
  user_pool_id = aws_cognito_user_pool.users.id

  generate_secret     = false
  explicit_auth_flows = ["ALLOW_USER_SRP_AUTH"]
  refresh_token_rotation {
    feature = "ENABLED"
    # The old token stays valid this long, so a retried refresh still works.
    retry_grace_period_seconds = 10
  }
  # Without OAuth, callback URLs and scopes cannot be set either.
  allowed_oauth_flows_user_pool_client = false

  # Sign-in and password recovery do not reveal whether an email has an account.
  prevent_user_existence_errors = "ENABLED"
  # Sign-out can revoke the refresh token.
  enable_token_revocation = true

  access_token_validity  = 60
  id_token_validity      = 60
  refresh_token_validity = each.value.refresh_token_days
  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }
}

# The demo account for portfolio visitors (ADR-0039). Members get the demo
# quotas from the API (DEMO_QUOTAS in api.tf) through the cognito:groups claim
# of their tokens; F-63 adds the demo user. Membership survives the nightly
# reset of the demo data.
resource "aws_cognito_user_group" "demo" {
  name         = "demo"
  user_pool_id = aws_cognito_user_pool.users.id
  description  = "The demo account; members get the demo quotas."
}
