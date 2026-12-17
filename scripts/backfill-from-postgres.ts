/**
 * Carga inicial: copia la tabla `categories` de Postgres a
 * ctv-tbl-categories-write-<stage>, con los mismos UUID.
 *
 *   npm run backfill -- --stage dev            # simulación: solo muestra qué haría
 *   npm run backfill -- --stage dev --apply    # escribe y verifica
 *
 * - Lee la URL de Postgres del SecureString /<stage>/ctv/database/postgres-url
 *   (o de POSTGRES_URL si está definida). Nunca la imprime.
 * - Copia también las categorías borradas (con deletedAt) y reserva el slug de
 *   las activas.
 * - Se puede repetir: sobrescribe con los mismos datos, y una re-escritura
 *   idéntica no genera eventos en el stream.
 * - OJO: cada categoría activa nueva genera category.created vía el stream,
 *   que el consumidor usa para poblar la tabla de lectura. Correrlo cuando el
 *   consumidor ya apunte a ctv-tbl-categories-read-<stage>.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { Client } from 'pg';
import { CategoryItem, CategoryType, categorySk, slugSk } from '../src/shared/category.model';

const REGION = process.env.AWS_REGION ?? 'us-east-1';

interface Row {
  id: string;
  tenant_id: string;
  parent_id: string | null;
  type: CategoryType;
  name: string;
  slug: string;
  created_at: Date;
  updated_at: Date | null;
  deleted_at: Date | null;
}

const parseArgs = () => {
  const args = process.argv.slice(2);
  const stageIndex = args.indexOf('--stage');
  const stage = stageIndex >= 0 ? args[stageIndex + 1] : 'dev';
  if (!['dev', 'staging', 'prod'].includes(stage)) throw new Error(`Invalid --stage ${stage}`);
  return { stage, apply: args.includes('--apply') };
};

const getPostgresUrl = async (stage: string): Promise<string> => {
  if (process.env.POSTGRES_URL) return process.env.POSTGRES_URL;
  const { Parameter } = await new SSMClient({ region: REGION }).send(
    new GetParameterCommand({ Name: `/${stage}/ctv/database/postgres-url`, WithDecryption: true }),
  );
  if (!Parameter?.Value) throw new Error('Postgres URL parameter is empty');
  const url = new URL(Parameter.Value);
  url.searchParams.delete('sslmode');
  return url.toString();
};

const toItem = (row: Row): CategoryItem => ({
  tenantId: row.tenant_id,
  sk: categorySk(row.id),
  entity: 'CATEGORY',
  categoryId: row.id,
  parentId: row.parent_id,
  type: row.type,
  name: row.name,
  slug: row.slug,
  createdAt: row.created_at.toISOString(),
  ...(row.updated_at ? { updatedAt: row.updated_at.toISOString() } : {}),
  ...(row.deleted_at ? { deletedAt: row.deleted_at.toISOString() } : {}),
});

const main = async () => {
  const { stage, apply } = parseArgs();
  const table = `ctv-tbl-categories-write-${stage}`;
  console.log(`${apply ? 'APLICANDO' : 'SIMULACIÓN'} — Postgres → ${table}`);

  const pg = new Client({
    connectionString: await getPostgresUrl(stage),
    ssl: { rejectUnauthorized: false },
  });
  await pg.connect();
  const { rows } = await pg.query<Row>(
    'SELECT id, tenant_id, parent_id, type, name, slug, created_at, updated_at, deleted_at FROM categories ORDER BY created_at',
  );
  await pg.end();

  const items = rows.map(toItem);
  const active = items.filter((item) => !item.deletedAt);

  // Un slug activo repetido no se puede reservar dos veces: hay que corregirlo antes.
  const seen = new Set<string>();
  for (const item of active) {
    const key = `${item.tenantId}/${item.slug}`;
    if (seen.has(key)) throw new Error(`Slug activo duplicado: ${key}. Corregir en Postgres.`);
    seen.add(key);
  }

  const tenants = [...new Set(items.map((item) => item.tenantId))];
  console.log(
    `Postgres: ${items.length} categorías (${active.length} activas, ${items.length - active.length} borradas) en ${tenants.length} tenants`,
  );
  if (!apply) {
    console.log('Nada escrito. Repetir con --apply para cargar.');
    return;
  }

  const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));
  for (const item of items) {
    await dynamo.send(new PutCommand({ TableName: table, Item: item }));
    if (!item.deletedAt) {
      await dynamo.send(
        new PutCommand({
          TableName: table,
          Item: {
            tenantId: item.tenantId,
            sk: slugSk(item.slug),
            entity: 'SLUG',
            categoryId: item.categoryId,
          },
        }),
      );
    }
  }

  // Verificación: cada categoría de Postgres está igual en DynamoDB.
  let mismatches = 0;
  for (const tenantId of tenants) {
    const { Items = [] } = await dynamo.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: 'tenantId = :t AND begins_with(sk, :p)',
        ExpressionAttributeValues: { ':t': tenantId, ':p': 'CATEGORY#' },
        ConsistentRead: true,
      }),
    );
    const stored = new Map(Items.map((stored) => [stored.categoryId as string, stored]));
    for (const expected of items.filter((item) => item.tenantId === tenantId)) {
      const actual = stored.get(expected.categoryId);
      const equal =
        actual !== undefined &&
        Object.entries(expected).every(([key, value]) => actual[key] === value) &&
        Object.keys(actual).length === Object.keys(expected).length;
      if (!equal) {
        mismatches++;
        console.error(`Distinta o faltante: ${expected.categoryId}`);
      }
    }
  }
  console.log(
    mismatches === 0
      ? `OK: ${items.length} categorías y ${active.length} reservas de slug cargadas y verificadas.`
      : `ERROR: ${mismatches} categorías no coinciden.`,
  );
  if (mismatches > 0) process.exitCode = 1;
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
