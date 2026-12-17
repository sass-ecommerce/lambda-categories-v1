locals {
  function_name = "${var.project}-lambda-http-categories-${var.stage}-01"
}

module "lambda" {
  source = "sass-ecommerce/ctv-infraestructura-aws/modules/lambda"

  function_name    = local.function_name
  runtime          = "nodejs24.x"
  handler          = "index.httpCategories"
  role_arn         = var.role_arn
  filename         = "${path.module}/../../http-categories.zip"
  source_code_hash = filebase64sha256("${path.module}/../../http-categories.zip")
  memory_size      = 512
  # DynamoDB + copia a Postgres (Railway, fuera de AWS) en la misma petición.
  timeout            = 15
  log_retention_days = 7

  environment_variables = {
    STAGE                           = var.stage
    REGION                          = var.aws_region
    DYNAMODB_TABLE_CATEGORIES_WRITE = var.categories_write_table
    POSTGRES_URL_PARAMETER          = var.postgres_url_parameter
  }

  tags = var.tags
}
