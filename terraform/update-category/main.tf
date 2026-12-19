# PATCH /categories/{id}: cambio de nombre/slug.

locals {
  function_name                   = "${var.project}-lambda-update-category-${var.stage}-01"
  dynamodb_table_categories_write = "${var.project}-tbl-categories-write-${var.stage}"
  # TEMPORAL: SecureString creado a mano por CLI. Solo para la copia a Postgres
  # que necesita Nest products hasta su migración.
  postgres_url_parameter = "/${var.stage}/${var.project}/database/postgres-url"
}

module "lambda" {
  source = "sass-ecommerce/ctv-infraestructura-aws/modules/lambda"

  function_name    = local.function_name
  runtime          = "nodejs24.x"
  handler          = "index.handler"
  role_arn         = var.role_arn
  filename         = "${path.module}/../../update-category.zip"
  source_code_hash = filebase64sha256("${path.module}/../../update-category.zip")
  # Copia a Postgres (Railway, fuera de AWS) en la misma petición: más memoria
  # (CPU para TLS) y más tiempo.
  memory_size        = 512
  timeout            = 15
  log_retention_days = 7

  environment_variables = {
    STAGE                           = var.stage
    REGION                          = var.aws_region
    DYNAMODB_TABLE_CATEGORIES_WRITE = local.dynamodb_table_categories_write
    POSTGRES_URL_PARAMETER          = local.postgres_url_parameter
  }

  # Solo su método y su ruta de la API pueden invocarla.
  permissions = {
    allow_api_gateway = {
      action     = "lambda:InvokeFunction"
      principal  = "apigateway.amazonaws.com"
      source_arn = "${var.api_execution_arn}/*/PATCH/categories/*"
    }
  }

  tags = var.tags
}
