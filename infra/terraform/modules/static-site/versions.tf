terraform {
  required_version = ">= 1.15"

  required_providers {
    aws = {
      source = "hashicorp/aws"
      # 6.0 added the `region` argument that puts the certificate in us-east-1
      # without a second provider configuration.
      version = "~> 6.72"
    }
  }
}
