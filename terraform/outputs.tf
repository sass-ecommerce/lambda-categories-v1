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
