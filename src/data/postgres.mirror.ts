import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { Pool } from 'pg';
import type { Category } from '../models/category';
import { config } from '../shared/config';

/**
 * TEMPORAL — copia de cada escritura en la tabla `categories` de Postgres.
 *
 * DynamoDB es la fuente de verdad, pero Nest products todavía valida la
 * categoría, arma su cadena de padres y hace JOIN contra Postgres (y hay una
 * FK products.category_id → categories.id). Se elimina cuando products se migre.
 */
export interface CategoriesMirror {
  insert(category: Category): Promise<void>;
  update(category: Category): Promise<void>;
  softDelete(category: Category): Promise<void>;
}

/**
 * El SSL lo define el código: Railway usa un certificado que no valida contra
 * las CA públicas. Se quita sslmode de la URL porque pg lo interpreta como
 * verificación estricta y anularía rejectUnauthorized: false.
 */
const withoutSslMode = (url: string): string => {
  const parsed = new URL(url);
  parsed.searchParams.delete('sslmode');
  return parsed.toString();
};

const expectOneRow = (rowCount: number | null, operation: string, id: string): void => {
  if (rowCount !== 1) {
    throw new Error(`[postgres-mirror] ${operation} affected ${rowCount} rows for category ${id}`);
  }
};

class PostgresCategoriesMirror implements CategoriesMirror {
  private pool: Pool | undefined;

  constructor(private readonly ssm: SSMClient) {}

  async insert(category: Category): Promise<void> {
    const db = await this.getPool();
    // ON CONFLICT: un reintento de la misma alta no falla.
    await db.query(
      `INSERT INTO categories (id, tenant_id, parent_id, type, name, slug, created_at, updated_at, deleted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, NULL)
       ON CONFLICT (id) DO NOTHING`,
      [
        category.categoryId,
        category.tenantId,
        category.parentId,
        category.type,
        category.name,
        category.slug,
        category.createdAt,
      ],
    );
  }

  async update(category: Category): Promise<void> {
    const db = await this.getPool();
    const result = await db.query(
      `UPDATE categories SET name = $1, slug = $2, updated_at = $3
       WHERE id = $4 AND tenant_id = $5`,
      [
        category.name,
        category.slug,
        category.updatedAt ?? null,
        category.categoryId,
        category.tenantId,
      ],
    );
    expectOneRow(result.rowCount, 'update', category.categoryId);
  }

  async softDelete(category: Category): Promise<void> {
    const db = await this.getPool();
    const result = await db.query(
      `UPDATE categories SET deleted_at = $1, updated_at = $2
       WHERE id = $3 AND tenant_id = $4`,
      [category.deletedAt, category.updatedAt, category.categoryId, category.tenantId],
    );
    expectOneRow(result.rowCount, 'soft delete', category.categoryId);
  }

  private async getPool(): Promise<Pool> {
    if (this.pool) return this.pool;

    const name = config.postgresUrlParameter;
    const { Parameter } = await this.ssm.send(
      new GetParameterCommand({ Name: name, WithDecryption: true }),
    );
    if (!Parameter?.Value) {
      throw new Error(`SSM parameter ${name} is empty`);
    }

    // Una conexión por contenedor: cada Lambda atiende una petición a la vez.
    this.pool = new Pool({
      connectionString: withoutSslMode(Parameter.Value),
      ssl: { rejectUnauthorized: false },
      max: 1,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 60000,
    });
    this.pool.on('error', (error) => {
      console.error('[postgres-mirror] idle client error', error.message);
    });
    return this.pool;
  }
}

export const categoriesMirror: CategoriesMirror = new PostgresCategoriesMirror(
  new SSMClient({ region: config.region }),
);
