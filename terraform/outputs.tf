output "http_categories_lambda_name" {
  description = "Nombre de la Lambda http-categories"
  value       = module.http_categories.lambda_name
}

output "stream_categories_lambda_name" {
  description = "Nombre de la Lambda que publica category.* desde el stream"
  value       = module.stream_categories.lambda_name
}

output "api_categories_admin_base_url" {
  description = "URL base del API de gestión de categorías (<base>/categories, ...)"
  value       = aws_api_gateway_stage.this.invoke_url
}
