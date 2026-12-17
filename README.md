# lambda-categories-v1

Gestión de categorías de la tienda (app de vendedores) en Lambda + API Gateway + DynamoDB. Reemplaza `/api/categories` del backend Nest con el mismo contrato. Una Lambda por endpoint, según `LAMBDA-ARCHITECTURE.md`:

| Lambda | Ruta |
| --- | --- |
| `ctv-categories-list-categories-<env>` | `GET /categories` |
| `ctv-categories-get-category-<env>` | `GET /categories/{id}` |
| `ctv-categories-create-category-<env>` | `POST /categories` |
| `ctv-categories-update-category-<env>` | `PATCH /categories/{id}` |
| `ctv-categories-delete-category-<env>` | `DELETE /categories/{id}` |
| `ctv-categories-stream-categories-<env>` | stream de `ctv-tbl-categories-write-<env>` → `category.*` en EventBridge |

Las rutas están protegidas por `lambda-authorizer-v1`. Las escrituras van a `ctv-tbl-categories-write-<env>` y, temporalmente, se copian a Postgres.

## Desarrollo

```bash
npm ci
npm run typecheck && npm run lint && npm test
npm run dev        # puerto 3008, ver config/dev.yml
```

Carga inicial desde Postgres: `npm run backfill -- --stage dev` (simulación) y luego con `--apply`.

## Despliegue

GitHub Actions + Terraform: `develop` → dev, `staging` → staging, `main` → prod. Requiere antes `ctv-infraestructura-aws` (tablas, stream, cola) y `lambda-authorizer-v1` en el mismo ambiente, y el SecureString `/<env>/ctv/database/postgres-url`. La URL del API queda en el output `api_categories_admin_base_url`.

Ver `CLAUDE.md` para el diseño completo.
