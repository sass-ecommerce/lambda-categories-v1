locals {
  # Convención de ctv-infraestructura-aws: ctv-tbl-<entidad>-write-<env>.
  categories_write_table = "${local.project}-tbl-categories-write-${local.stage}"

  # SecureString creado a mano (no en Terraform). TEMPORAL: solo para la copia
  # a Postgres que necesita Nest products hasta su migración.
  postgres_url_parameter = "/${local.stage}/${local.project}/database/postgres-url"
}

module "http_categories" {
  source = "./http-categories"

  project                = local.project
  role_arn               = data.aws_ssm_parameter.lambda_role_arn.value
  stage                  = local.stage
  aws_region             = var.aws_region
  categories_write_table = local.categories_write_table
  postgres_url_parameter = local.postgres_url_parameter
  tags                   = local.tags
}

module "stream_categories" {
  source = "./stream-categories"

  project       = local.project
  role_arn      = data.aws_ssm_parameter.lambda_role_arn.value
  stage         = local.stage
  aws_region    = var.aws_region
  event_bus_arn = data.aws_ssm_parameter.event_bus_arn.value
  stream_arn    = data.aws_ssm_parameter.categories_write_stream_arn.value
  dlq_arn       = data.aws_ssm_parameter.categories_stream_dlq_arn.value
  tags          = local.tags
}
