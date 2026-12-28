# lambda-categories-v1

Gestión de categorías de la tienda (app de vendedores) en Lambda + API Gateway + DynamoDB. Reemplaza `/api/categories` del backend Nest con el mismo contrato. Una Lambda por endpoint, según `LAMBDA-ARCHITECTURE.md`:

| Lambda | Ruta |
| --- | --- |
| `ctv-lambda-list-categories-<env>-01` | `GET /categories` |
| `ctv-lambda-get-category-<env>-01` | `GET /categories/{id}` |
| `ctv-lambda-create-category-<env>-01` | `POST /categories` |
| `ctv-lambda-update-category-<env>-01` | `PATCH /categories/{id}` |
| `ctv-lambda-delete-category-<env>-01` | `DELETE /categories/{id}` |
| `ctv-lambda-list-store-categories-<env>-01` | `GET /store/categories` (pública) |
| `ctv-lambda-stream-categories-<env>-01` | stream de `ctv-tbl-categories-write-<env>` → `category.*` en EventBridge |

Las rutas están protegidas por `lambda-authorizer-v1`. Las escrituras van a `ctv-tbl-categories-write-<env>`.

## Desarrollo

```bash
npm ci
npm run typecheck && npm run lint && npm test
npm run dev        # puerto 3008, ver config/dev.yml
```

Carga inicial desde Postgres: `npm run backfill -- --stage dev` (simulación) y luego con `--apply`.

## Despliegue

GitHub Actions + Terraform: `develop` → dev, `staging` → staging, `main` → prod. Requiere antes `ctv-infraestructura-aws` (tablas, stream, cola) y `lambda-authorizer-v1` en el mismo ambiente. La carga inicial necesita el SecureString `/<env>/ctv/database/postgres-url`. La URL del API queda en el output `api_categories_admin_base_url`.

Ver `CLAUDE.md` para el diseño completo.
