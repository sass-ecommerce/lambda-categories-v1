# Parámetros publicados por ctv-infraestructura-aws (module "secrets") y por
# lambda-authorizer-v1.

data "aws_ssm_parameter" "lambda_role_arn" {
  name = "/${local.stage}/${local.project}/iam/lambda-role-arn"
}

data "aws_ssm_parameter" "authorizer_arn" {
  name = "/${local.stage}/${local.project}/lambda/authorizer-arn"
}
