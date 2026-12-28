# Una carpeta por Lambda (igual que lambda-users-products-v1), cada una con el
# módulo compartido ctv-infraestructura-aws/modules/lambda y el rol compartido.
# Añadir un endpoint: carpeta en src/functions/ y en terraform/, su module aquí
# y su ruta en api-gateway.yaml.

module "list_categories" {
  source = "./list-categories"

  project           = local.project
  role_arn          = data.aws_ssm_parameter.lambda_role_arn.value
  stage             = local.stage
  aws_region        = var.aws_region
  api_execution_arn = aws_api_gateway_rest_api.this.execution_arn
  tags              = local.tags
}

module "get_category" {
  source = "./get-category"

  project           = local.project
  role_arn          = data.aws_ssm_parameter.lambda_role_arn.value
  stage             = local.stage
  aws_region        = var.aws_region
  api_execution_arn = aws_api_gateway_rest_api.this.execution_arn
  tags              = local.tags
}

module "create_category" {
  source = "./create-category"

  project           = local.project
  role_arn          = data.aws_ssm_parameter.lambda_role_arn.value
  stage             = local.stage
  aws_region        = var.aws_region
  api_execution_arn = aws_api_gateway_rest_api.this.execution_arn
  tags              = local.tags
}

module "update_category" {
  source = "./update-category"

  project           = local.project
  role_arn          = data.aws_ssm_parameter.lambda_role_arn.value
  stage             = local.stage
  aws_region        = var.aws_region
  api_execution_arn = aws_api_gateway_rest_api.this.execution_arn
  tags              = local.tags
}

module "delete_category" {
  source = "./delete-category"

  project           = local.project
  role_arn          = data.aws_ssm_parameter.lambda_role_arn.value
  stage             = local.stage
  aws_region        = var.aws_region
  api_execution_arn = aws_api_gateway_rest_api.this.execution_arn
  tags              = local.tags
}

module "stream_categories" {
  source = "./stream-categories"

  project    = local.project
  role_arn   = data.aws_ssm_parameter.lambda_role_arn.value
  stage      = local.stage
  aws_region = var.aws_region
  tags       = local.tags
}

module "list_store_categories" {
  source = "./list-store-categories"

  project    = local.project
  role_arn   = data.aws_ssm_parameter.lambda_role_arn.value
  stage      = local.stage
  aws_region = var.aws_region
  tags       = local.tags
}
