output "api_categories_admin_base_url" {
  description = "URL base del API de gestión de categorías (<base>/categories, ...)"
  value       = aws_api_gateway_stage.this.invoke_url
}

output "lambda_names" {
  description = "Lambdas del repositorio"
  value = [
    module.list_categories.lambda_name,
    module.get_category.lambda_name,
    module.create_category.lambda_name,
    module.update_category.lambda_name,
    module.delete_category.lambda_name,
    module.stream_categories.lambda_name,
    module.list_store_categories.lambda_name,
  ]
}
