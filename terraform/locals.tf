locals {
  stage   = var.environment
  project = var.project
  domain  = "categories"

  tags = {
    Project    = var.project_name
    Stage      = local.stage
    Repository = var.repository
    ManagedBy  = "terraform"
  }

  # Convención de ctv-infraestructura-aws: ctv-tbl-<entidad>-write-<env>.
  categories_write_table = "${local.project}-tbl-categories-write-${local.stage}"

  # SecureString creado a mano por CLI (no en Terraform). TEMPORAL: solo para
  # la copia a Postgres que necesita Nest products hasta su migración.
  postgres_url_parameter = "/${local.stage}/${local.project}/database/postgres-url"

  account_id = data.aws_caller_identity.current.account_id
}
