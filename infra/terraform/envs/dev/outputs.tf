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

output "mobile_client_id" {
  description = "ID of the Cognito app client for the mobile app."
  value       = aws_cognito_user_pool_client.app["mobile"].id
}

output "graphql_url" {
  description = "URL of the GraphQL endpoint of the AppSync API."
  value       = aws_appsync_graphql_api.main.uris["GRAPHQL"]
}

# Runtime configuration of the web app (apps/web/src/config.ts), in the shape
# of its config.json. The job "Deploy web to dev" uploads it next to the build
# (ADR-0037). For local development:
#   pnpm --filter @talktally/web config:dev
output "web_app_config" {
  description = "Runtime configuration of the web app (config.json)."
  value = {
    region           = data.aws_region.current.region
    userPoolId       = aws_cognito_user_pool.users.id
    userPoolClientId = aws_cognito_user_pool_client.app["web"].id
    graphqlUrl       = aws_appsync_graphql_api.main.uris["GRAPHQL"]
  }
}

# Targets of the job "Deploy web to dev" (ADR-0037). Not secret: only
# CloudFront reads the bucket, and only IAM principals of the account with
# S3 rights (the deploy role, the owner) can write to it.
output "web_bucket" {
  description = "Bucket that holds the web app build."
  value       = module.web.bucket_name
}

output "web_distribution_id" {
  description = "CloudFront distribution of the web app."
  value       = module.web.distribution_id
}

output "web_url" {
  description = "Address of the web app."
  value       = module.web.url
}
