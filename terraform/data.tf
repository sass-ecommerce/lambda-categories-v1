# Parámetros publicados por ctv-infraestructura-aws (module "secrets") y por
# lambda-authorizer-v1.

data "aws_ssm_parameter" "lambda_role_arn" {
  name = "/${local.stage}/${local.project}/iam/lambda-role-arn"
}

data "aws_ssm_parameter" "authorizer_arn" {
  name = "/${local.stage}/${local.project}/lambda/authorizer-arn"
}

data "aws_ssm_parameter" "event_bus_arn" {
  name = "/${local.stage}/${local.project}/eventbridge/event-bus-arn"
}

data "aws_ssm_parameter" "categories_write_stream_arn" {
  name = "/${local.stage}/${local.project}/dynamodb/categories-write-stream-arn"
}

data "aws_ssm_parameter" "categories_stream_dlq_arn" {
  name = "/${local.stage}/${local.project}/sqs/categories-stream-dlq-arn"
}
