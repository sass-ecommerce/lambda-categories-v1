# GET /store/categories: categorías de una tienda con productos activos
# El permiso de invocación lo crea ctv-infrastructure-api-01, dueño de la ruta.

locals {
  function_name = "${var.project}-lambda-list-store-categories-${var.stage}-01"
  # La llena lambda-event-rule-v1: aquí solo se lee.
  dynamodb_table_categories_read = "${var.project}-tbl-categories-read-${var.stage}"
}

module "lambda" {
  source = "sass-ecommerce/ctv-infraestructura-aws/modules/lambda"

  function_name      = local.function_name
  runtime            = "nodejs24.x"
  handler            = "index.handler"
  role_arn           = var.role_arn
  filename           = "${path.module}/../../list-store-categories.zip"
  source_code_hash   = filebase64sha256("${path.module}/../../list-store-categories.zip")
  memory_size        = 256
  timeout            = 10
  log_retention_days = 7

  environment_variables = {
    STAGE                          = var.stage
    REGION                         = var.aws_region
    DYNAMODB_TABLE_CATEGORIES_READ = local.dynamodb_table_categories_read
  }

  tags = var.tags
}
