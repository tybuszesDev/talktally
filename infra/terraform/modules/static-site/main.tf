# tflint-ignore-file: aws_resource_missing_tags
# A module has no provider configuration: the default_tags of the calling root
# module tag every resource here (envs/*/providers.tf).
#
# A single-page app on its own host name (ADR-0010, ADR-0037): a private S3
# bucket that only CloudFront reads, through Origin Access Control. The web app
# uses it in F-23b and the capture app in F-27 (ADR-0033). The deploy job
# uploads the build and config.json; Terraform never manages the files.

locals {
  origin_id = "s3"

  # script-src, style-src and font-src fall back to default-src: the build has
  # no inline scripts or styles, and the fonts ship with it.
  content_security_policy = join("; ", [
    "default-src 'self'",
    "connect-src ${join(" ", concat(["'self'"], var.connect_sources))}",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ])
}

# ---------------------------------------------------------------------------
# Bucket

# Accepted Trivy findings:
# - AWS-0089: no server access logging. It would need a second bucket, the
#   files are the public build of the app, and CloudTrail records who changed
#   the bucket.
# - AWS-0090: no versioning. Every deploy uploads the whole build again from
#   git, and old assets are never deleted.
#trivy:ignore:AWS-0089
#trivy:ignore:AWS-0090
resource "aws_s3_bucket" "site" {
  # S3 adds a unique suffix: bucket names are global.
  bucket_prefix = "${var.name}-"
}

resource "aws_s3_bucket_public_access_block" "site" {
  bucket = aws_s3_bucket.site.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ACLs are disabled; only IAM and the bucket policy control access.
resource "aws_s3_bucket_ownership_controls" "site" {
  bucket = aws_s3_bucket.site.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

# SSE-S3 at no charge. A customer managed KMS key adds AWS KMS charges and
# protects nothing here: the files are public through CloudFront.
#trivy:ignore:AWS-0132
resource "aws_s3_bucket_server_side_encryption_configuration" "site" {
  bucket = aws_s3_bucket.site.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# Only this distribution may read objects, and only over TLS. Without
# s3:ListBucket, S3 answers 403 for a missing file.
# https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html
resource "aws_s3_bucket_policy" "site" {
  bucket = aws_s3_bucket.site.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AllowCloudFrontReads"
        Effect    = "Allow"
        Principal = { Service = "cloudfront.amazonaws.com" }
        Action    = "s3:GetObject"
        Resource  = "${aws_s3_bucket.site.arn}/*"
        Condition = {
          StringEquals = {
            "AWS:SourceArn" = aws_cloudfront_distribution.site.arn
          }
        }
      },
      {
        Sid       = "DenyInsecureTransport"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource = [
          aws_s3_bucket.site.arn,
          "${aws_s3_bucket.site.arn}/*",
        ]
        Condition = {
          Bool = {
            "aws:SecureTransport" = "false"
          }
        }
      },
    ]
  })

  # The policy is rejected while the public access block is being changed.
  depends_on = [aws_s3_bucket_public_access_block.site]
}

# ---------------------------------------------------------------------------
# Certificate: CloudFront uses ACM certificates only from us-east-1 (ADR-0002
# allows this region for them). ACM public certificates have no charge.

resource "aws_acm_certificate" "site" {
  region            = "us-east-1"
  domain_name       = var.domain_name
  validation_method = "DNS"

  # A changed host name issues the new certificate before the distribution
  # lets go of the old one.
  lifecycle {
    create_before_destroy = true
  }
}

# The certificate has one name, so it has one validation record. A single
# resource instead of for_each: the set of validation options is unknown
# until the certificate exists.
locals {
  certificate_validation = one(aws_acm_certificate.site.domain_validation_options)
}

resource "aws_route53_record" "certificate_validation" {
  zone_id         = var.zone_id
  name            = local.certificate_validation.resource_record_name
  type            = local.certificate_validation.resource_record_type
  ttl             = 300
  records         = [local.certificate_validation.resource_record_value]
  allow_overwrite = true
}

resource "aws_acm_certificate_validation" "site" {
  region                  = "us-east-1"
  certificate_arn         = aws_acm_certificate.site.arn
  validation_record_fqdns = [aws_route53_record.certificate_validation.fqdn]
}

# ---------------------------------------------------------------------------
# Distribution

resource "aws_cloudfront_origin_access_control" "site" {
  name                              = var.name
  description                       = "Signed requests from CloudFront to the ${var.name} bucket."
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_function" "spa_fallback" {
  name    = "${var.name}-spa-fallback"
  comment = "Serves index.html for app routes (paths without a file extension)."
  runtime = "cloudfront-js-2.0"
  code    = file("${path.module}/spa-fallback.js")
  publish = true
}

# Caches by path only and honours the Cache-Control of each object, which the
# deploy job sets: hashed assets for a year, index.html and config.json never
# without revalidation.
data "aws_cloudfront_cache_policy" "caching_optimized" {
  name = "Managed-CachingOptimized"
}

resource "aws_cloudfront_response_headers_policy" "site" {
  name    = var.name
  comment = "Security headers of ${var.domain_name}."

  security_headers_config {
    content_security_policy {
      content_security_policy = local.content_security_policy
      override                = true
    }
    content_type_options {
      override = true
    }
    frame_options {
      frame_option = "DENY"
      override     = true
    }
    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }
    # Two years, the value hstspreload.org asks for; no preload, because the
    # preload list would bind every host under the domain.
    strict_transport_security {
      access_control_max_age_sec = 63072000
      include_subdomains         = true
      override                   = true
    }
  }

  custom_headers_config {
    items {
      header   = "Permissions-Policy"
      value    = var.permissions_policy
      override = true
    }
    items {
      header   = "Cross-Origin-Opener-Policy"
      value    = "same-origin"
      override = true
    }
  }
}

# Accepted Trivy findings:
# - AWS-0010: no access logs. The site serves only the public build, the API
#   has its own logs (ADR-0015), and F-26 revisits observability.
# - AWS-0011: no AWS WAF. A web ACL costs at least 5 USD a month, half of the
#   budget (ADR-0002), and the files are static and public; the API is
#   protected by Cognito.
#trivy:ignore:AWS-0010
#trivy:ignore:AWS-0011
resource "aws_cloudfront_distribution" "site" {
  enabled             = true
  comment             = var.domain_name
  aliases             = [var.domain_name]
  default_root_object = "index.html"
  http_version        = "http2and3"
  is_ipv6_enabled     = true
  # Edge locations in Europe and North America: the cheapest class, and the
  # users are in Poland.
  price_class = "PriceClass_100"

  origin {
    origin_id                = local.origin_id
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  default_cache_behavior {
    target_origin_id           = local.origin_id
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.caching_optimized.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.site.id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa_fallback.arn
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
      locations        = []
    }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.site.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}

# ---------------------------------------------------------------------------
# DNS: alias records cost nothing per query.

resource "aws_route53_record" "site" {
  for_each = toset(["A", "AAAA"])

  zone_id = var.zone_id
  name    = var.domain_name
  type    = each.key

  alias {
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = aws_cloudfront_distribution.site.hosted_zone_id
    evaluate_target_health = false
  }
}
