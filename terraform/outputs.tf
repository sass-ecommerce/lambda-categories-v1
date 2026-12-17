output "api_categories_admin_base_url" {
  description = "URL base del API de gestión de categorías (<base>/categories, ...)"
  value       = aws_api_gateway_stage.this.invoke_url
}

output "http_function_names" {
  description = "Lambda de cada endpoint"
  value       = { for name, fn in module.http : name => fn.function_name }
}

output "stream_categories_function_name" {
  description = "Lambda que publica category.* desde el stream"
  value       = aws_lambda_function.stream_categories.function_name
}
