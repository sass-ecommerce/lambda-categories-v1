# Una Lambda por endpoint. Añadir un endpoint = una carpeta en
# src/functions/<nombre>/ + una entrada en este mapa (+ su ruta en api-gateway.yaml).
locals {
  functions = {
    list-categories = {
      method      = "GET"
      path        = "/categories"
      policies    = ["dynamodb_read"]
      memory_size = 256
      timeout     = 10
    }
    get-category = {
      method      = "GET"
      path        = "/categories/{id}"
      policies    = ["dynamodb_read"]
      memory_size = 256
      timeout     = 10
    }
    # Las que escriben también copian a Postgres (Railway, fuera de AWS) en la
    # misma petición: más memoria (CPU para TLS) y más tiempo.
    create-category = {
      method      = "POST"
      path        = "/categories"
      policies    = ["dynamodb_write", "postgres_mirror"]
      memory_size = 512
      timeout     = 15
    }
    update-category = {
      method      = "PATCH"
      path        = "/categories/{id}"
      policies    = ["dynamodb_read", "dynamodb_write", "postgres_mirror"]
      memory_size = 512
      timeout     = 15
    }
    delete-category = {
      method      = "DELETE"
      path        = "/categories/{id}"
      policies    = ["dynamodb_read", "dynamodb_write", "postgres_mirror"]
      memory_size = 512
      timeout     = 15
    }
  }

  # Permisos que puede pedir cada función (mínimo privilegio).
  policy_statements = {
    dynamodb_read = [{
      actions   = ["dynamodb:GetItem", "dynamodb:Query"]
      resources = [data.aws_dynamodb_table.categories_write.arn]
    }]
    # Las escrituras son TransactWriteItems: IAM evalúa cada acción incluida.
    dynamodb_write = [{
      actions   = ["dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:ConditionCheckItem"]
      resources = [data.aws_dynamodb_table.categories_write.arn]
    }]
    # TEMPORAL: leer la URL de Postgres.
    postgres_mirror = [
      {
        actions   = ["ssm:GetParameter"]
        resources = ["arn:aws:ssm:${var.aws_region}:${local.account_id}:parameter${local.postgres_url_parameter}"]
      },
      {
        actions   = ["kms:Decrypt"]
        resources = [data.aws_kms_alias.ssm.target_key_arn]
      },
    ]
  }

  function_names = {
    for name in keys(local.functions) : name => "${local.project}-${local.domain}-${name}-${local.stage}"
  }

  # URI de integración de cada ruta. Se arma con el nombre (no con el módulo)
  # porque el permiso de invocación del módulo depende de la API: leerla del
  # módulo crearía un ciclo.
  function_invoke_uris = {
    for name, function_name in local.function_names : name =>
    "arn:aws:apigateway:${var.aws_region}:lambda:path/2015-03-31/functions/arn:aws:lambda:${var.aws_region}:${local.account_id}:function:${function_name}/invocations"
  }

  # Variables de entorno según los permisos: cada función recibe solo lo que usa.
  function_environment = {
    for name, fn in local.functions : name => merge(
      {
        STAGE                           = local.stage
        REGION                          = var.aws_region
        DYNAMODB_TABLE_CATEGORIES_WRITE = local.categories_write_table
      },
      contains(fn.policies, "postgres_mirror") ? { POSTGRES_URL_PARAMETER = local.postgres_url_parameter } : {},
    )
  }
}

module "http" {
  source   = "./modules/lambda-http"
  for_each = local.functions

  function_name         = local.function_names[each.key]
  filename              = "${path.root}/../${each.key}.zip"
  method                = each.value.method
  path                  = each.value.path
  api_execution_arn     = aws_api_gateway_rest_api.this.execution_arn
  policy_statements     = flatten([for policy in each.value.policies : local.policy_statements[policy]])
  environment_variables = local.function_environment[each.key]
  memory_size           = each.value.memory_size
  timeout               = each.value.timeout
  tags                  = local.tags
}
