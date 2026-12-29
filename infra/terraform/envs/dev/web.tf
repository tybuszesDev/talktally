# Hosting of the web app on dev.talktally.tybu.me and the capture app on
# capture.dev.talktally.tybu.me (ADR-0010, ADR-0033, ADR-0037). After every
# apply the Terraform workflow uploads each build with its config.json.

locals {
  # The app zone of the bootstrap stack (ADR-0028).
  app_domain     = "talktally.tybu.me"
  web_domain     = "${local.environment}.${local.app_domain}"
  web_url        = "https://${local.web_domain}"
  capture_domain = "capture.${local.environment}.${local.app_domain}"

  # Sentry projects of the apps in the EU region of the organization
  # (ADR-0015). A DSN is public by design: it only lets a client send events to
  # its project, and every browser that loads the app can read it.
  sentry_dsns = {
    web     = "https://0017c57ff25cbde2ea0a94679bc0f405@o4512540168355840.ingest.de.sentry.io/4512540211413072"
    capture = "https://850b578aa1dac1a291678972101e798b@o4512540168355840.ingest.de.sentry.io/4512540211478608"
  }

  # Amplify signs in against the Cognito endpoint of the region, sends
  # GraphQL requests to AppSync and receives change signals over AppSync's
  # real-time WebSocket endpoint (ADR-0018); Sentry receives error reports at
  # the ingest host of the organization. Both apps call only these.
  app_connect_sources = [
    "https://cognito-idp.${data.aws_region.current.region}.amazonaws.com",
    regex("^https://[^/]+", aws_appsync_graphql_api.main.uris["GRAPHQL"]),
    regex("^wss://[^/]+", aws_appsync_graphql_api.main.uris["REALTIME"]),
    "https://o4512540168355840.ingest.de.sentry.io",
  ]

  # Runtime configuration of each app (config.json, read by its src/config.ts).
  app_configs = {
    for app in ["web", "capture"] : app => {
      region           = data.aws_region.current.region
      userPoolId       = aws_cognito_user_pool.users.id
      userPoolClientId = aws_cognito_user_pool_client.app[app].id
      graphqlUrl       = aws_appsync_graphql_api.main.uris["GRAPHQL"]
      errorReporting = {
        dsn         = local.sentry_dsns[app]
        environment = local.environment
      }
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

# The interim capture app (ADR-0033) records with the microphone from F-38 on
# and uploads the recordings straight to the audio bucket (audio.tf), the URL
# of every presigned POST.
module "capture" {
  source = "../../modules/static-site"

  name               = "${local.name_prefix}capture"
  domain_name        = local.capture_domain
  zone_id            = data.aws_route53_zone.app.zone_id
  connect_sources    = concat(local.app_connect_sources, ["https://${aws_s3_bucket.audio.bucket_regional_domain_name}"])
  permissions_policy = "camera=(), geolocation=(), microphone=(self)"
}
