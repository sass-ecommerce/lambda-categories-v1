locals {
  function_name = "${var.project}-lambda-stream-categories-${var.stage}-01"
}

module "lambda" {
  source = "sass-ecommerce/ctv-infraestructura-aws/modules/lambda"

  function_name      = local.function_name
  runtime            = "nodejs24.x"
  handler            = "index.streamCategories"
  role_arn           = var.role_arn
  filename           = "${path.module}/../../stream-categories.zip"
  source_code_hash   = filebase64sha256("${path.module}/../../stream-categories.zip")
  memory_size        = 256
  timeout            = 30
  log_retention_days = 14

  environment_variables = {
    STAGE         = var.stage
    REGION        = var.aws_region
    EVENT_BUS_ARN = var.event_bus_arn
  }

  tags = var.tags
}

# Stream de ctv-tbl-categories-write-<env> → esta Lambda.
# Reintentos: ante un fallo, la Lambda devuelve el registro que falló
# (ReportBatchItemFailures) y se reintenta desde ahí, en orden. Si el lote
# sigue fallando se parte en dos (bisect) para aislar el registro. Agotados 10
# reintentos o 1 hora, el lote se descarta y sus datos (shard y rango de
# secuencia) van a la cola de fallidos para reconciliar.
resource "aws_lambda_event_source_mapping" "categories_write_stream" {
  event_source_arn  = var.stream_arn
  function_name     = module.lambda.function_arn
  starting_position = "LATEST"
  batch_size        = 10

  function_response_types        = ["ReportBatchItemFailures"]
  bisect_batch_on_function_error = true
  maximum_retry_attempts         = 10
  maximum_record_age_in_seconds  = 3600

  destination_config {
    on_failure {
      destination_arn = var.dlq_arn
    }
  }

  # Solo los ítems de categoría; las reservas de slug (SLUG#) no generan eventos.
  filter_criteria {
    filter {
      pattern = jsonencode({
        dynamodb = { Keys = { sk = { S = [{ prefix = "CATEGORY#" }] } } }
      })
    }
  }
}
