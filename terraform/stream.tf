# stream-categories: stream de ctv-tbl-categories-write-<env> → EventBridge
# (category.*). No es HTTP, así que no usa modules/lambda-http.

locals {
  stream_function_name = "${local.project}-${local.domain}-stream-categories-${local.stage}"
}

resource "aws_cloudwatch_log_group" "stream_categories" {
  name              = "/aws/lambda/${local.stream_function_name}"
  retention_in_days = 14
  tags              = local.tags
}

data "aws_iam_policy_document" "stream_categories_assume_role" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "stream_categories" {
  name               = local.stream_function_name
  assume_role_policy = data.aws_iam_policy_document.stream_categories_assume_role.json
  tags               = local.tags
}

data "aws_iam_policy_document" "stream_categories" {
  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.stream_categories.arn}:*"]
  }

  statement {
    sid       = "ReadStream"
    actions   = ["dynamodb:DescribeStream", "dynamodb:GetRecords", "dynamodb:GetShardIterator"]
    resources = [data.aws_dynamodb_table.categories_write.stream_arn]
  }

  statement {
    sid       = "ListStreams"
    actions   = ["dynamodb:ListStreams"]
    resources = ["*"]
  }

  statement {
    sid       = "FailedBatches"
    actions   = ["sqs:SendMessage"]
    resources = [data.aws_ssm_parameter.categories_stream_dlq_arn.value]
  }

  statement {
    sid       = "PublishEvents"
    actions   = ["events:PutEvents"]
    resources = [data.aws_ssm_parameter.event_bus_arn.value]
  }
}

resource "aws_iam_role_policy" "stream_categories" {
  name   = local.stream_function_name
  role   = aws_iam_role.stream_categories.id
  policy = data.aws_iam_policy_document.stream_categories.json
}

resource "aws_lambda_function" "stream_categories" {
  function_name    = local.stream_function_name
  runtime          = "nodejs24.x"
  handler          = "index.handler"
  role             = aws_iam_role.stream_categories.arn
  filename         = "${path.root}/../stream-categories.zip"
  source_code_hash = filebase64sha256("${path.root}/../stream-categories.zip")
  memory_size      = 256
  timeout          = 30

  environment {
    variables = {
      STAGE         = local.stage
      REGION        = var.aws_region
      EVENT_BUS_ARN = data.aws_ssm_parameter.event_bus_arn.value
    }
  }

  tags = local.tags

  depends_on = [aws_cloudwatch_log_group.stream_categories, aws_iam_role_policy.stream_categories]
}

# Reintentos: ante un fallo, la Lambda devuelve el registro que falló
# (ReportBatchItemFailures) y se reintenta desde ahí, en orden. Si el lote
# sigue fallando se parte en dos (bisect) para aislar el registro. Agotados 10
# reintentos o 1 hora, el lote se descarta y sus datos (shard y rango de
# secuencia) van a la cola de fallidos para reconciliar.
resource "aws_lambda_event_source_mapping" "categories_write_stream" {
  event_source_arn  = data.aws_dynamodb_table.categories_write.stream_arn
  function_name     = aws_lambda_function.stream_categories.arn
  starting_position = "LATEST"
  batch_size        = 10

  function_response_types        = ["ReportBatchItemFailures"]
  bisect_batch_on_function_error = true
  maximum_retry_attempts         = 10
  maximum_record_age_in_seconds  = 3600

  destination_config {
    on_failure {
      destination_arn = data.aws_ssm_parameter.categories_stream_dlq_arn.value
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

  depends_on = [aws_iam_role_policy.stream_categories]
}
