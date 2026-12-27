variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "project_name" {
  type    = string
  default = "covenant"
}

variable "environment" {
  type    = string
  default = "production"
}

variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

variable "db_instance_class" {
  type    = string
  default = "db.r6g.large"
}

variable "db_name" {
  type    = string
  default = "covenant"
}

variable "db_username" {
  type      = string
  default   = "covenant_app"
  sensitive = true
}

variable "db_password" {
  description = "RDS master password — pass via TF_VAR_db_password, never commit a real value"
  type        = string
  sensitive   = true
}

variable "redis_node_type" {
  type    = string
  default = "cache.r6g.large"
}

variable "eks_node_instance_types" {
  type    = list(string)
  default = ["m6i.large"]
}

variable "eks_node_desired_size" {
  type    = number
  default = 3
}

variable "eks_node_min_size" {
  type    = number
  default = 2
}

variable "eks_node_max_size" {
  type    = number
  default = 8
}

variable "ecr_repository_names" {
  type    = list(string)
  default = ["covenant-api", "covenant-web", "covenant-embedding-service"]
}
