data "aws_caller_identity" "current" {}

# Tabla y stream: los crea ctv-infraestructura-aws.
data "aws_dynamodb_table" "categories_write" {
  name = local.categories_write_table
}

# Clave administrada con la que se cifra el SecureString de Postgres.
data "aws_kms_alias" "ssm" {
  name = "alias/aws/ssm"
}

# Parámetros publicados por ctv-infraestructura-aws (module "secrets") y por
# lambda-authorizer-v1.

data "aws_ssm_parameter" "authorizer_arn" {
  name = "/${local.stage}/${local.project}/lambda/authorizer-arn"
}

data "aws_ssm_parameter" "event_bus_arn" {
  name = "/${local.stage}/${local.project}/eventbridge/event-bus-arn"
}

data "aws_ssm_parameter" "categories_stream_dlq_arn" {
  name = "/${local.stage}/${local.project}/sqs/categories-stream-dlq-arn"
}
