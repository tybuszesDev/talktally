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
# of its config.json. For local development:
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
