# Unit tests for the static-site module. The AWS provider is mocked, so
# nothing is created in AWS and no credentials are needed.
# Run: terraform -chdir=infra/terraform/modules/static-site init -backend=false
#      terraform -chdir=infra/terraform/modules/static-site test

mock_provider "aws" {
  # The distribution checks the format of these ARNs; random mock values fail
  # that check. A mock set is empty; ACM returns one validation record per
  # name.
  mock_resource "aws_cloudfront_function" {
    defaults = {
      arn = "arn:aws:cloudfront::123456789012:function/talktally-test-web-spa-fallback"
    }
  }

  mock_resource "aws_acm_certificate" {
    defaults = {
      arn = "arn:aws:acm:us-east-1:123456789012:certificate/00000000-0000-0000-0000-000000000000"
      domain_validation_options = [
        {
          domain_name           = "test.talktally.tybu.me"
          resource_record_name  = "_abc.test.talktally.tybu.me."
          resource_record_type  = "CNAME"
          resource_record_value = "_xyz.acm-validations.aws."
        },
      ]
    }
  }
}

variables {
  name            = "talktally-test-web"
  domain_name     = "test.talktally.tybu.me"
  zone_id         = "Z0123456789EXAMPLE"
  connect_sources = ["https://cognito-idp.eu-central-1.amazonaws.com", "https://example.appsync-api.eu-central-1.amazonaws.com"]
}

run "bucket_is_private_and_read_only_by_the_distribution" {
  command = apply

  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.site.block_public_acls,
      aws_s3_bucket_public_access_block.site.block_public_policy,
      aws_s3_bucket_public_access_block.site.ignore_public_acls,
      aws_s3_bucket_public_access_block.site.restrict_public_buckets,
    ])
    error_message = "The bucket must block every kind of public access."
  }

  assert {
    condition     = aws_s3_bucket.site.bucket_prefix == "talktally-test-web-"
    error_message = "The bucket name must start with the site name."
  }

  assert {
    condition = jsondecode(aws_s3_bucket_policy.site.policy).Statement[0] == {
      Sid       = "AllowCloudFrontReads"
      Effect    = "Allow"
      Principal = { Service = "cloudfront.amazonaws.com" }
      Action    = "s3:GetObject"
      Resource  = "${aws_s3_bucket.site.arn}/*"
      Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.site.arn } }
    }
    error_message = "Only this distribution may read the objects, and it may only read them."
  }

  assert {
    condition     = length([for statement in jsondecode(aws_s3_bucket_policy.site.policy).Statement : statement if statement.Effect == "Allow"]) == 1
    error_message = "The bucket policy must allow nothing else."
  }
}

run "distribution_serves_the_app_over_https_on_its_host_name" {
  command = apply

  assert {
    condition     = aws_cloudfront_distribution.site.aliases == toset(["test.talktally.tybu.me"])
    error_message = "The distribution must answer on the site's host name."
  }

  assert {
    condition     = aws_acm_certificate.site.region == "us-east-1" && aws_acm_certificate_validation.site.region == "us-east-1"
    error_message = "CloudFront accepts certificates only from us-east-1."
  }

  assert {
    condition = (
      aws_cloudfront_distribution.site.default_cache_behavior[0].viewer_protocol_policy == "redirect-to-https"
      && one(aws_cloudfront_distribution.site.viewer_certificate).minimum_protocol_version == "TLSv1.2_2021"
    )
    error_message = "The distribution must redirect HTTP to HTTPS and accept TLS 1.2 or later."
  }

  assert {
    condition = (
      one(aws_cloudfront_distribution.site.default_cache_behavior[0].function_association).event_type == "viewer-request"
      && one(aws_cloudfront_distribution.site.default_cache_behavior[0].function_association).function_arn == aws_cloudfront_function.spa_fallback.arn
    )
    error_message = "Every request must pass the SPA fallback function."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.default_cache_behavior[0].allowed_methods == toset(["GET", "HEAD"])
    error_message = "The site must accept only GET and HEAD."
  }

  assert {
    condition = alltrue([
      for type in ["A", "AAAA"] :
      aws_route53_record.site[type].name == "test.talktally.tybu.me"
      && one(aws_route53_record.site[type].alias).name == aws_cloudfront_distribution.site.domain_name
    ])
    error_message = "A and AAAA records must point the host name to the distribution."
  }

  assert {
    condition     = output.url == "https://test.talktally.tybu.me"
    error_message = "The url output must be the HTTPS address of the host name."
  }
}

run "response_headers_lock_the_page_down" {
  command = plan

  assert {
    condition = (
      aws_cloudfront_response_headers_policy.site.security_headers_config[0].content_security_policy[0].content_security_policy
      == "default-src 'self'; connect-src 'self' https://cognito-idp.eu-central-1.amazonaws.com https://example.appsync-api.eu-central-1.amazonaws.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    )
    error_message = "The Content Security Policy must allow only the app's own files and the given connect sources."
  }

  assert {
    condition = (
      aws_cloudfront_response_headers_policy.site.security_headers_config[0].frame_options[0].frame_option == "DENY"
      && aws_cloudfront_response_headers_policy.site.security_headers_config[0].strict_transport_security[0].access_control_max_age_sec >= 31536000
    )
    error_message = "The site must refuse framing and send HSTS for at least a year."
  }

  assert {
    condition     = { for item in aws_cloudfront_response_headers_policy.site.custom_headers_config[0].items : item.header => item.value }["Permissions-Policy"] == "camera=(), geolocation=(), microphone=()"
    error_message = "By default the site must not ask for the camera, the location or the microphone."
  }
}

run "capture_app_can_allow_the_microphone" {
  command = plan

  variables {
    permissions_policy = "camera=(), geolocation=(), microphone=(self)"
  }

  assert {
    condition     = { for item in aws_cloudfront_response_headers_policy.site.custom_headers_config[0].items : item.header => item.value }["Permissions-Policy"] == "camera=(), geolocation=(), microphone=(self)"
    error_message = "The Permissions-Policy header must come from the variable."
  }
}

run "rejects_a_connect_source_with_a_path" {
  command = plan

  variables {
    connect_sources = ["https://example.appsync-api.eu-central-1.amazonaws.com/graphql"]
  }

  expect_failures = [var.connect_sources]
}

run "rejects_a_name_with_uppercase_letters" {
  command = plan

  variables {
    name = "TalkTally-web"
  }

  expect_failures = [var.name]
}
