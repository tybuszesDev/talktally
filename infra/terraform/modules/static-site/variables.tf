variable "name" {
  description = "Name of the site's resources, such as talktally-dev-web. The bucket name adds a unique suffix to it."
  type        = string

  # The bucket prefix may have at most 37 characters, and CloudFront names
  # allow only letters, digits, hyphens and underscores.
  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{0,35}$", var.name))
    error_message = "The name must have 1 to 36 lowercase letters, digits or hyphens, and start with a letter or digit."
  }
}

variable "domain_name" {
  description = "Host name of the site, such as dev.talktally.tybu.me."
  type        = string
}

variable "zone_id" {
  description = "ID of the Route 53 hosted zone that holds domain_name."
  type        = string
}

variable "connect_sources" {
  description = "Origins the app may call besides its own, for the connect-src directive of the Content Security Policy."
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for source in var.connect_sources : can(regex("^(https|wss)://[a-z0-9.-]+$", source))])
    error_message = "Each connect source must be an https:// or wss:// origin without a path."
  }
}

variable "permissions_policy" {
  description = "Value of the Permissions-Policy header. The capture app allows microphone=(self) (ADR-0033)."
  type        = string
  default     = "camera=(), geolocation=(), microphone=()"
}
