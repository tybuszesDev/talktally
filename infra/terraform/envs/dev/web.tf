# Hosting of the web app on dev.talktally.tybu.me and the capture app on
# capture.dev.talktally.tybu.me (ADR-0010, ADR-0033, ADR-0037). After every
# apply the Terraform workflow uploads each build with its config.json.

locals {
  # The app zone of the bootstrap stack (ADR-0028).
  app_domain     = "talktally.tybu.me"
  web_domain     = "${local.environment}.${local.app_domain}"
  web_url        = "https://${local.web_domain}"
  capture_domain = "capture.${local.environment}.${local.app_domain}"

  # Amplify signs in against the Cognito endpoint of the region and sends
  # GraphQL requests to AppSync. Both apps call only these.
  app_connect_sources = [
    "https://cognito-idp.${data.aws_region.current.region}.amazonaws.com",
    regex("^https://[^/]+", aws_appsync_graphql_api.main.uris["GRAPHQL"]),
  ]

  # Runtime configuration of each app (config.json, read by its src/config.ts).
  app_configs = {
    for app in ["web", "capture"] : app => {
      region           = data.aws_region.current.region
      userPoolId       = aws_cognito_user_pool.users.id
      userPoolClientId = aws_cognito_user_pool_client.app[app].id
      graphqlUrl       = aws_appsync_graphql_api.main.uris["GRAPHQL"]
    }
  }
}

# Found by name: CI never reads the bootstrap state.
data "aws_route53_zone" "app" {
  name = local.app_domain
}

module "web" {
  source = "../../modules/static-site"

  name            = "${local.name_prefix}web"
  domain_name     = local.web_domain
  zone_id         = data.aws_route53_zone.app.zone_id
  connect_sources = local.app_connect_sources
}

# The interim capture app (ADR-0033) records with the microphone from F-38 on.
module "capture" {
  source = "../../modules/static-site"

  name               = "${local.name_prefix}capture"
  domain_name        = local.capture_domain
  zone_id            = data.aws_route53_zone.app.zone_id
  connect_sources    = local.app_connect_sources
  permissions_policy = "camera=(), geolocation=(), microphone=(self)"
}
