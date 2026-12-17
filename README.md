# lambda-categories-v1

Gestión de categorías de la tienda (app de vendedores) en Lambda + API Gateway + DynamoDB. Reemplaza `/api/categories` del backend Nest con el mismo contrato.

- `http-categories`: API REST (`GET/POST /categories`, `GET/PATCH/DELETE /categories/{id}`), protegida por `lambda-authorizer-v1`. Escribe en `ctv-tbl-categories-write-<env>` y, temporalmente, copia a Postgres.
- `stream-categories`: publica `category.created|updated|deleted` en EventBridge a partir del stream de la tabla.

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
