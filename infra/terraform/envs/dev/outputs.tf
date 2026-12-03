# Configuration of the apps (ADR-0004). The IDs are not secret; they ship in
# every app bundle.
output "user_pool_id" {
  description = "ID of the Cognito user pool."
  value       = aws_cognito_user_pool.users.id
}

output "web_client_id" {
  description = "ID of the Cognito app client for the web app (and later the desktop app)."
  value       = aws_cognito_user_pool_client.app["web"].id
}

output "capture_client_id" {
  description = "ID of the Cognito app client for the interim capture web app (ADR-0033)."
  value       = aws_cognito_user_pool_client.app["capture"].id
}

output "mobile_client_id" {
  description = "ID of the Cognito app client for the mobile app."
  value       = aws_cognito_user_pool_client.app["mobile"].id
}

output "graphql_url" {
  description = "URL of the GraphQL endpoint of the AppSync API."
  value       = aws_appsync_graphql_api.main.uris["GRAPHQL"]
}

# Runtime configuration of the apps (their src/config.ts), in the shape of
# config.json. The Terraform workflow uploads it next to each build
# (ADR-0037). For local development:
#   pnpm --filter @talktally/web config:dev
#   pnpm --filter @talktally/capture config:dev
output "web_app_config" {
  description = "Runtime configuration of the web app (config.json)."
  value       = local.app_configs["web"]
}

output "capture_app_config" {
  description = "Runtime configuration of the capture app (config.json)."
  value       = local.app_configs["capture"]
}

# Targets of the deploy jobs in the Terraform workflow, by app (ADR-0037). Not
# secret: only CloudFront reads the buckets, and only IAM principals of the
# account with S3 rights (the deploy role, the owner) can write to them.
output "sites" {
  description = "Bucket, CloudFront distribution, address and config.json of each app."
  value = {
    for app, site in { web = module.web, capture = module.capture } : app => {
      bucket               = site.bucket_name
      distribution_id      = site.distribution_id
      url                  = site.url
      config               = local.app_configs[app]
    }
  }
}
