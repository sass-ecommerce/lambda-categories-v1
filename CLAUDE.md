# CLAUDE.md

Guía para Claude Code (claude.ai/code) al trabajar en este repositorio.

## Qué es

Migración a serverless del módulo `categories` de `backend-chapa-tu-venta` (Nest), cambiando además la base de escritura de **Postgres a DynamoDB** (CQRS). Mismo contrato que `/api/categories`:

| Ruta | Respuesta |
| --- | --- |
| `GET /categories` | 200, BASE activas por `createdAt` con `childrenCount` |
| `GET /categories/{id}` | 200, subcategorías activas (`[]` si el id no existe, como Nest) |
| `POST /categories` | 201, la categoría (forma de la entidad TypeORM de Nest) |
| `PATCH /categories/{id}` | 200, la categoría (solo `name`/`slug`) |
| `DELETE /categories/{id}` | 200, `data: null` (borrado lógico; 409 si tiene subcategorías activas) |

Errores de negocio: 20 (404), 21 slug repetido (409), 22 padre inexistente (422), 23 tiene subcategorías (409); nuevos: 24 usuario sin tienda (403), 25 escritura revertida (500).

## Arquitectura

```
App ─► API Gateway (lambda-authorizer-v1) ─► http-categories
                                              ├─ ctv-tbl-categories-write-<env>  (fuente de verdad)
                                              └─ Postgres categories              (copia TEMPORAL)
ctv-tbl-categories-write-<env> ─stream─► stream-categories ─► EventBridge category.*
   ─► event-rule-categories (lambda-users-products-v1) ─► ctv-tbl-categories-read-<env>
```

- **Tabla de escritura** (`tenantId` + `sk`): `CATEGORY#<uuid>` (la categoría; `updatedAt`/`deletedAt` solo existen cuando aplican) y `SLUG#<slug>` (reserva: slug único por tenant entre las activas). Alta, cambio de slug y borrado son `TransactWriteItems` (categoría + reserva + `ConditionCheck` del padre). Modelo en `src/shared/category.model.ts`.
- **Lecturas**: una `Query` consistente de toda la partición del tenant; árbol y `childrenCount` en memoria (una tienda tiene pocas categorías).
- **Copia a Postgres** (`postgres.mirror.ts`): en la misma petición, con el mismo UUID, porque Nest products valida, une y tiene FK contra `categories`. Si falla, se revierte el cambio en DynamoDB (compensación) y se responde 25. **Se elimina cuando products se migre.**
- **Eventos**: `http-categories` no publica nada. `stream-categories` traduce el stream (`category-event.mapper.ts`) al contrato que publicaba Nest; **no cambiar** sin actualizar `event-rule-categories`. Reintentos: `ReportBatchItemFailures` + bisect, 10 reintentos / 1 h, luego la cola `ctv-sqs-categories-stream-dlq-<env>` (con alarma).
- Auth: `authenticated-user.ts` lee `{ sub, userId, tenantId }` del authorizer; solo en local (`IS_OFFLINE`) valida el token con `local-token.verifier.ts`.

## Reglas

- **Validación idéntica a class-validator** (`categories.validation.ts`): mensajes, orden y `property X should not exist`. No usar zod aquí: class-validator reporta todas las reglas que fallan por propiedad.
- Las escrituras en DynamoDB siempre con condición (no pisar cambios concurrentes); nunca `Put` sin condición sobre una categoría existente.
- Borrar una categoría con productos está permitido (decisión de negocio, igual que Nest).

## Comandos

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (a `.build/<lambda>/`) y `npm run package` (`http-categories.zip`, `stream-categories.zip`). `npm run dev`: serverless-offline en el puerto 3008 contra las tablas y la base de dev.

`npm run backfill -- --stage dev [--apply]`: carga inicial Postgres → tabla de escritura (idempotente, con verificación). Sin `--apply` solo simula. Genera `category.created` vía stream para las activas nuevas: correrlo cuando el consumidor ya apunte a la tabla `-read-`.

## Infraestructura

- `terraform/`: Lambdas `ctv-lambda-http-categories-<env>-01` y `ctv-lambda-stream-categories-<env>-01` (rol compartido), event source mapping del stream y API REST `ctv-api-categories-admin-<env>` (OpenAPI en `api-gateway.yaml`, authorizer en todas las rutas).
- Lee de SSM: rol, ARN del authorizer, bus de EventBridge, stream de la tabla de escritura y cola de fallidos. La tabla y la cola las crea `ctv-infraestructura-aws`; el authorizer, `lambda-authorizer-v1` (desplegar ambos antes).
- La URL de Postgres es un SecureString creado a mano: `/<env>/ctv/database/postgres-url`.
- State: `ctv-terraform-state-<env>`, key `lambdas/categories/<env>/terraform.tfstate`. `develop` → dev, `staging` → staging, `main` → prod.
