output "bucket_name" {
  description = "Name of the bucket the deploy job uploads the build to."
  value       = aws_s3_bucket.site.bucket
}

output "distribution_id" {
  description = "ID of the CloudFront distribution, for invalidations after a deploy."
  value       = aws_cloudfront_distribution.site.id
}

output "url" {
  description = "Address of the site."
  value       = "https://${var.domain_name}"
}

output "content_security_policy" {
  description = "Content-Security-Policy header of the site."
  value       = local.content_security_policy
}
