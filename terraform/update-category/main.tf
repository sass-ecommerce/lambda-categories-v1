# PATCH /categories/{id}: cambio de nombre/slug.

locals {
  function_name                   = "${var.project}-lambda-update-category-${var.stage}-01"
  dynamodb_table_categories_write = "${var.project}-tbl-categories-write-${var.stage}"
}

module "lambda" {
  source = "sass-ecommerce/ctv-infraestructura-aws/modules/lambda"

  function_name      = local.function_name
  runtime            = "nodejs24.x"
  handler            = "index.handler"
  role_arn           = var.role_arn
  filename           = "${path.module}/../../update-category.zip"
  source_code_hash   = filebase64sha256("${path.module}/../../update-category.zip")
  memory_size        = 256
  timeout            = 10
  log_retention_days = 7

  environment_variables = {
    STAGE                           = var.stage
    REGION                          = var.aws_region
    DYNAMODB_TABLE_CATEGORIES_WRITE = local.dynamodb_table_categories_write
  }

  tags = var.tags
}
