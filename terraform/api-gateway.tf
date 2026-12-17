locals {
  api_name = "${local.project}-api-categories-admin-${local.stage}"

  # Lambda authorizer compartido, publicado por lambda-authorizer-v1.
  authorizer_lambda_arn = data.aws_ssm_parameter.authorizer_arn.value
  authorizer_invoke_uri = "arn:aws:apigateway:${var.aws_region}:lambda:path/2015-03-31/functions/${local.authorizer_lambda_arn}/invocations"

  api_body = templatefile("${path.module}/api-gateway.yaml", {
    api_name = local.api_name
    # Integración de cada ruta con su Lambda: uris["<función>"].
    uris                  = local.function_invoke_uris
    authorizer_invoke_uri = local.authorizer_invoke_uri
  })
}

resource "aws_api_gateway_rest_api" "this" {
  name        = local.api_name
  description = "API REST de gestión de categorías (app de vendedores)"
  body        = local.api_body

  tags = local.tags
}

resource "aws_api_gateway_deployment" "this" {
  rest_api_id = aws_api_gateway_rest_api.this.id

  # Publicar la API cuando las Lambdas y sus permisos ya existen.
  depends_on = [module.http]

  triggers = {
    redeployment = sha1(local.api_body)
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_api_gateway_stage" "this" {
  deployment_id = aws_api_gateway_deployment.this.id
  rest_api_id   = aws_api_gateway_rest_api.this.id
  stage_name    = local.stage

  tags = local.tags
}

# El permiso de invocar cada Lambda lo crea modules/lambda-http, limitado a su ruta.

# Permite que esta API invoque el authorizer compartido. El statement_id es
# propio de esta API: la Lambda authorizer recibe un permiso por cada API que la usa.
resource "aws_lambda_permission" "api_gateway_authorizer" {
  statement_id  = "AllowApiCategoriesAdminInvokeAuthorizer"
  action        = "lambda:InvokeFunction"
  function_name = local.authorizer_lambda_arn
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_api_gateway_rest_api.this.execution_arn}/authorizers/*"
}
