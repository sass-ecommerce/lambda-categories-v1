# CLAUDE.md

Guía para Claude Code (claude.ai/code) al trabajar en este repositorio.

## Qué es

Migración a serverless del módulo `categories` de `backend-chapa-tu-venta` (Nest), cambiando además la base de escritura de **Postgres a DynamoDB** (CQRS). Sigue el estándar `../LAMBDA-ARCHITECTURE.md`: **una Lambda por endpoint** (sin routers) con hexagonal ligera. Mismo contrato que `/api/categories`:

| Función (`src/functions/`) | Ruta | Respuesta |
| --- | --- | --- |
| `list-categories` | `GET /categories` | 200, BASE activas por `createdAt` con `childrenCount` |
| `get-category` | `GET /categories/{id}` | 200, subcategorías activas (`[]` si el id no existe, como Nest) |
| `create-category` | `POST /categories` | 201, la categoría (forma de la entidad TypeORM de Nest) |
| `update-category` | `PATCH /categories/{id}` | 200, la categoría (solo `name`/`slug`) |
| `delete-category` | `DELETE /categories/{id}` | 200, `data: null` (borrado lógico; 409 si tiene subcategorías activas) |
| `list-store-categories` | `GET /store/categories` (pública) | 200, `{ items }`: solo las que tienen productos activos; query `tenantId` |
| `stream-categories` | stream de la tabla de escritura | publica `category.*` en EventBridge |

Errores de negocio: 20 (404), 21 slug repetido (409), 22 padre inexistente (422), 23 tiene subcategorías (409); nuevo: 24 usuario sin tienda (403). (25, escritura revertida, ya no existe: era de la copia a Postgres.)

**Tienda pública** (`*store*`, la usa customer-web): sin token, así que nunca debe exponer datos internos. Responde solo los campos de `models/store-category.ts`. Lee `ctv-tbl-categories-read-<env>`, que llena `event-rule-categories` (`lambda-event-rule-v1`); el ítem guardado está en `test/data/store-categories.reader.test.ts`, igual que en el contrato de ese repo. La ruta y su permiso de invocación están en `ctv-infrastructure-api-01`, no aquí.

## Estructura

```
src/
├── functions/<verbo>-<recurso>/   1 carpeta = 1 Lambda = 1 bundle (index.ts → export { handler })
│   └── handler.ts, schema.ts (zod)
├── data/                           único puerto de salida (las funciones no usan el SDK de AWS)
│   ├── categories.repository.ts    interface CategoriesRepository + DynamoDB (categoriesRepo)
│   ├── categories.table.ts         formato de la tabla (sk, reservas de slug, stream → Category)
│   └── category-events.publisher.ts  EventBridge (categoryEventsPublisher)
├── models/                         tipos sin lógica (Category, respuestas, eventos)
└── shared/                         config, respuestas/errores HTTP, auth, validación, lógica usada por 2+ funciones
```

- **Una función no importa de otra.** Lo que usan 2 o más va a `shared/` (p. ej. `childrenOf`).
- `shared/validation.ts` importa zod: solo lo usan las funciones con body (`create`, `update`). `getCategoryId` está en `http-event.ts` para no sumar zod a las demás.
- Añadir un endpoint: carpeta en `src/functions/<función>/`, su entrada en `config/functions.yml`, carpeta `terraform/<función>/` (copiar una existente), su `module` en `terraform/main.tf`, su ruta en `terraform/api-gateway.yaml` (`uri: "${uris["<función>"]}"`, y la entrada en `uris` de `api-gateway.tf`) y su test en `test/functions/<función>/`.

## Diseño

- **Tabla de escritura** `ctv-tbl-categories-write-<env>` (`tenantId` + `sk`): `CATEGORY#<uuid>` (la categoría; `updatedAt`/`deletedAt` solo existen cuando aplican) y `SLUG#<slug>` (reserva: slug único por tenant entre las activas). Alta, cambio de slug y borrado son `TransactWriteItems` (categoría + reserva + `ConditionCheck` del padre). El repositorio traduce las condiciones que fallan a `SlugTakenError`, `ParentNotFoundError` y `CategoryConflictError`; cada handler las convierte en los errores de Nest.
- **Lecturas**: una `Query` consistente de toda la partición del tenant; árbol y `childrenCount` en memoria (una tienda tiene pocas categorías).
- **Sin copia a Postgres** (desde la fase 4): Nest products ya no se usa, así que la escritura es solo en DynamoDB. La carga inicial (`scripts/backfill-from-postgres.ts`) sigue leyendo Postgres.
- **Eventos**: las funciones HTTP no publican nada. `stream-categories` traduce el stream al contrato que publicaba Nest (`models/category-event.ts`); **no cambiar** sin actualizar `event-rule-categories` (lambda-users-products-v1). Reintentos: `ReportBatchItemFailures` + bisect, 10 reintentos / 1 h, luego la cola `ctv-sqs-categories-stream-dlq-<env>` (con alarma).
- **Auth**: `shared/authenticated-user.ts` lee `{ sub, userId, tenantId }` del authorizer; solo en local (`IS_OFFLINE`) valida el token con `local-token.verifier.ts`.
- **Validación**: esquemas zod con los textos de class-validator; `errors` lista primero `property X should not exist` y luego las reglas que fallan. La app solo muestra `message`.
- Borrar una categoría con productos está permitido (decisión de negocio, igual que Nest).

## Comandos

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (a `.build/<función>/`) y `npm run package` (`<función>.zip` en la raíz). `npm run dev`: serverless-offline en el puerto 3008 contra las tablas y la base de dev.

`npm run backfill -- --stage dev [--apply]`: carga inicial Postgres → tabla de escritura (idempotente, con verificación). Sin `--apply` solo simula. Genera `category.created` vía stream para las activas nuevas: correrlo cuando el consumidor ya apunte a la tabla `-read-`.

Tests: uno por función en `test/functions/<función>/` con `categoriesRepo` reemplazado por un mock (`test/support/mocks.ts`). `test/data/` es el único que mira el formato de DynamoDB (con un cliente falso).

## Infraestructura

Misma estructura que `lambda-users-products-v1/terraform`:

- **Una carpeta por Lambda** en `terraform/<función>/` (`main.tf`, `variables.tf`, `outputs.tf`), igual que `event-rule-categories`. Cada una usa el módulo compartido `sass-ecommerce/ctv-infraestructura-aws/modules/lambda` (log group + Lambda + `permissions`); en CI el workflow reescribe el `source` a la rama del ambiente. `terraform/main.tf` las instancia.
- Nombres: `ctv-lambda-<función>-<env>-01`. Handler `index.handler`.
- **Rol IAM compartido** `ctv-lambda-role-<env>` (SSM `/<env>/ctv/iam/lambda-role-arn`), como en los demás repos. Sus permisos se definen en `ctv-infraestructura-aws/infra/main.tf` (tabla de escritura, stream, cola de fallidos, bus): un permiso nuevo se agrega ahí, no en este repo.
- Cada Lambda HTTP solo puede ser invocada desde su método y su ruta (`permissions.allow_api_gateway`).
- `stream-categories/`: la Lambda del stream y el event source mapping (lee de SSM el bus y la cola de fallidos; la tabla y su stream, con `data "aws_dynamodb_table"`).
- `api-gateway.tf`/`.yaml`: API REST `ctv-api-categories-admin-<env>`, authorizer en todas las rutas. Lee de SSM el ARN del authorizer. La tabla y la cola las crea `ctv-infraestructura-aws`; el authorizer, `lambda-authorizer-v1` (desplegar ambos antes).
- La carga inicial lee la URL de Postgres del SecureString creado a mano por CLI: `/<env>/ctv/database/postgres-url`.
- State: `ctv-terraform-state-<env>`, key `lambdas/categories/<env>/terraform.tfstate`. `develop` → dev, `staging` → staging, `main` → prod.
