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
| `stream-categories` | stream de la tabla de escritura | publica `category.*` en EventBridge |

Errores de negocio: 20 (404), 21 slug repetido (409), 22 padre inexistente (422), 23 tiene subcategorías (409); nuevos: 24 usuario sin tienda (403), 25 escritura revertida (500).

## Estructura

```
src/
├── functions/<verbo>-<recurso>/   1 carpeta = 1 Lambda = 1 bundle (index.ts → export { handler })
│   └── handler.ts, schema.ts (zod)
├── data/                           único puerto de salida (las funciones no usan el SDK de AWS)
│   ├── categories.repository.ts    interface CategoriesRepository + DynamoDB (categoriesRepo)
│   ├── categories.table.ts         formato de la tabla (sk, reservas de slug, stream → Category)
│   ├── postgres.mirror.ts          copia TEMPORAL a Postgres (categoriesMirror)
│   └── category-events.publisher.ts  EventBridge (categoryEventsPublisher)
├── models/                         tipos sin lógica (Category, respuestas, eventos)
└── shared/                         config, respuestas/errores HTTP, auth, validación, lógica usada por 2+ funciones
```

- **Una función no importa de otra.** Lo que usan 2 o más va a `shared/` (p. ej. `childrenOf`, `mirrorOrRollback`).
- `shared/validation.ts` importa zod: solo lo usan las funciones con body (`create`, `update`). `getCategoryId` está en `http-event.ts` para no sumar zod a las demás.
- Añadir un endpoint: carpeta en `src/functions/`, entrada en `config/functions.yml`, entrada en el mapa `functions` de `terraform/functions.tf`, su ruta en `terraform/api-gateway.yaml` (`uri: "${uris["<función>"]}"`) y su test en `test/functions/<función>/`.

## Diseño

- **Tabla de escritura** `ctv-tbl-categories-write-<env>` (`tenantId` + `sk`): `CATEGORY#<uuid>` (la categoría; `updatedAt`/`deletedAt` solo existen cuando aplican) y `SLUG#<slug>` (reserva: slug único por tenant entre las activas). Alta, cambio de slug y borrado son `TransactWriteItems` (categoría + reserva + `ConditionCheck` del padre). El repositorio traduce las condiciones que fallan a `SlugTakenError`, `ParentNotFoundError` y `CategoryConflictError`; cada handler las convierte en los errores de Nest.
- **Lecturas**: una `Query` consistente de toda la partición del tenant; árbol y `childrenCount` en memoria (una tienda tiene pocas categorías).
- **Copia a Postgres** (`postgres.mirror.ts`): en la misma petición, con el mismo UUID, porque Nest products valida, une y tiene FK contra `categories`. Si falla, se revierte el cambio en DynamoDB y se responde 25. **Se elimina cuando products se migre**, junto con `mirror-or-rollback.ts`, la política `postgres_mirror` y el SecureString.
- **Eventos**: las funciones HTTP no publican nada. `stream-categories` traduce el stream al contrato que publicaba Nest (`models/category-event.ts`); **no cambiar** sin actualizar `event-rule-categories` (lambda-users-products-v1). Reintentos: `ReportBatchItemFailures` + bisect, 10 reintentos / 1 h, luego la cola `ctv-sqs-categories-stream-dlq-<env>` (con alarma).
- **Auth**: `shared/authenticated-user.ts` lee `{ sub, userId, tenantId }` del authorizer; solo en local (`IS_OFFLINE`) valida el token con `local-token.verifier.ts`.
- **Validación**: esquemas zod con los textos de class-validator; `errors` lista primero `property X should not exist` y luego las reglas que fallan. La app solo muestra `message`.
- Borrar una categoría con productos está permitido (decisión de negocio, igual que Nest).

## Comandos

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (a `.build/<función>/`) y `npm run package` (`<función>.zip` en la raíz). `npm run dev`: serverless-offline en el puerto 3008 contra las tablas y la base de dev.

`npm run backfill -- --stage dev [--apply]`: carga inicial Postgres → tabla de escritura (idempotente, con verificación). Sin `--apply` solo simula. Genera `category.created` vía stream para las activas nuevas: correrlo cuando el consumidor ya apunte a la tabla `-read-`.

Tests: uno por función en `test/functions/<función>/` con `categoriesRepo` y `categoriesMirror` reemplazados por mocks (`test/support/mocks.ts`). `test/data/` es el único que mira el formato de DynamoDB (con un cliente falso).

## Infraestructura

- `terraform/modules/lambda-http`: Lambda + **rol IAM propio** + log group + permiso de invocación limitado a su método y ruta. `functions.tf` lo instancia con `for_each` sobre el mapa `functions` (método, ruta, `policies`, memoria, timeout). Las políticas (`dynamodb_read`, `dynamodb_write`, `postgres_mirror`) están en `local.policy_statements`; las variables de entorno se derivan de ellas.
- Nombres: `ctv-categories-<función>-<env>` (Lambda y rol). Handler siempre `index.handler`.
- `stream.tf`: Lambda del stream con su rol (leer el stream, publicar en el bus, enviar a la cola de fallidos) y el event source mapping.
- `api-gateway.tf`/`.yaml`: API REST `ctv-api-categories-admin-<env>`, authorizer en todas las rutas. Las URIs de integración se arman con el nombre de cada Lambda (no con el módulo) para evitar un ciclo con el permiso de invocación.
- Lee de SSM el ARN del authorizer, el bus de EventBridge y la cola de fallidos; la tabla y su stream, con `data "aws_dynamodb_table"`. La tabla y la cola las crea `ctv-infraestructura-aws`; el authorizer, `lambda-authorizer-v1` (desplegar ambos antes).
- La URL de Postgres es un SecureString creado a mano por CLI: `/<env>/ctv/database/postgres-url`.
- State: `ctv-terraform-state-<env>`, key `lambdas/categories/<env>/terraform.tfstate`. `develop` → dev, `staging` → staging, `main` → prod.
