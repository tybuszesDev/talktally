# Hosting of the web app on dev.talktally.tybu.me (ADR-0010, ADR-0037). The
# job "Deploy web to dev" in the Terraform workflow uploads the build and
# config.json after every apply.

locals {
  # The app zone of the bootstrap stack (ADR-0028).
  app_domain = "talktally.tybu.me"
  web_domain = "${local.environment}.${local.app_domain}"
  web_url    = "https://${local.web_domain}"
}

# Found by name: CI never reads the bootstrap state.
data "aws_route53_zone" "app" {
  name = local.app_domain
}

module "web" {
  source = "../../modules/static-site"

  name        = "${local.name_prefix}web"
  domain_name = local.web_domain
  zone_id     = data.aws_route53_zone.app.zone_id

  # Amplify signs in against the Cognito endpoint of the region and sends
  # GraphQL requests to AppSync.
  connect_sources = [
    "https://cognito-idp.${data.aws_region.current.region}.amazonaws.com",
    regex("^https://[^/]+", aws_appsync_graphql_api.main.uris["GRAPHQL"]),
  ]
}
