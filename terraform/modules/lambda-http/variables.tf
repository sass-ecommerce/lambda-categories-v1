variable "function_name" {
  type        = string
  description = "Nombre de la Lambda: ctv-<dominio>-<verbo>-<recurso>-<env>"
}

variable "filename" {
  type        = string
  description = "Zip con index.js (handler index.handler)"
}

variable "method" {
  type        = string
  description = "Método HTTP del endpoint"
}

variable "path" {
  type        = string
  description = "Ruta del endpoint en API Gateway, p. ej. /categories/{id}"
}

variable "api_execution_arn" {
  type        = string
  description = "execution_arn de la API REST que invoca esta Lambda"
}

variable "policy_statements" {
  type = list(object({
    actions   = list(string)
    resources = list(string)
  }))
  description = "Permisos de la función, además de escribir en su propio log group"
  default     = []
}

variable "environment_variables" {
  type    = map(string)
  default = {}
}

variable "memory_size" {
  type    = number
  default = 256
}

variable "timeout" {
  type    = number
  default = 10
}

variable "reserved_concurrency" {
  type        = number
  description = "Concurrencia reservada; null = sin reservar"
  default     = null
}

variable "log_retention_days" {
  type    = number
  default = 14
}

variable "runtime" {
  type    = string
  default = "nodejs24.x"
}

variable "tags" {
  type    = map(string)
  default = {}
}
