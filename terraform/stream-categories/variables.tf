variable "project" {
  type = string
}

variable "aws_region" {
  type = string
}

variable "role_arn" {
  type = string
}

variable "stage" {
  type = string
}

variable "event_bus_arn" {
  type = string
}

variable "stream_arn" {
  type        = string
  description = "Stream de ctv-tbl-categories-write-<env>"
}

variable "dlq_arn" {
  type        = string
  description = "Cola SQS de lotes fallidos (ctv-sqs-categories-stream-dlq-<env>)"
}

variable "tags" {
  type    = map(string)
  default = {}
}
