import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import type { Category } from '../models/category';
import { config } from '../shared/config';
import {
  CATEGORY_SK_PREFIX,
  CategoryItem,
  categorySk,
  fromItem,
  SlugItem,
  slugSk,
  toCategoryItem,
  toSlugItem,
} from './categories.table';

/** El slug ya está reservado por otra categoría activa del tenant. */
export class SlugTakenError extends Error {
  constructor(public readonly slug: string) {
    super(`Slug '${slug}' is taken`);
    this.name = 'SlugTakenError';
  }
}

/** El padre no existe o está borrado. */
export class ParentNotFoundError extends Error {
  constructor(public readonly parentId: string) {
    super(`Parent '${parentId}' not found`);
    this.name = 'ParentNotFoundError';
  }
}

/** La categoría no existe, está borrada o cambió entre la lectura y la escritura. */
export class CategoryConflictError extends Error {
  constructor(public readonly categoryId: string) {
    super(`Category '${categoryId}' is missing or changed`);
    this.name = 'CategoryConflictError';
  }
}

/** Puerto de salida: lo único que las funciones saben del almacenamiento de categorías. */
export interface CategoriesRepository {
  /** Todas las categorías del tenant, activas y borradas, con lectura consistente. */
  listByTenant(tenantId: string): Promise<Category[]>;
  findById(tenantId: string, categoryId: string): Promise<Category | null>;
  /** Alta con reserva del slug. Lanza SlugTakenError o ParentNotFoundError. */
  create(category: Category): Promise<void>;
  /** Cambia nombre/slug si `current` sigue igual. Lanza SlugTakenError o CategoryConflictError. */
  update(current: Category, next: Category): Promise<void>;
  /** Borrado lógico que libera el slug. Lanza CategoryConflictError. */
  softDelete(current: Category, deletedAt: string): Promise<void>;
  /** Compensación de create (si falla la copia a Postgres). */
  undoCreate(category: Category): Promise<void>;
  /** Compensación de softDelete. */
  undoSoftDelete(previous: Category): Promise<void>;
}

type TransactItems = NonNullable<TransactWriteCommandInput['TransactItems']>;

/** Índices de las condiciones que fallaron en una transacción cancelada. */
const failedIndexes = (error: unknown): number[] =>
  error instanceof TransactionCanceledException
    ? (error.CancellationReasons ?? [])
        .map((reason, index) => (reason.Code === 'ConditionalCheckFailed' ? index : -1))
        .filter((index) => index >= 0)
    : [];

const ACTIVE = 'attribute_exists(sk) AND attribute_not_exists(deletedAt)';

export class DynamoCategoriesRepository implements CategoriesRepository {
  constructor(
    private readonly client: Pick<DynamoDBDocumentClient, 'send'>,
    private readonly table: string,
  ) {}

  async listByTenant(tenantId: string): Promise<Category[]> {
    const categories: Category[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const result = await this.client.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: 'tenantId = :tenantId AND begins_with(sk, :prefix)',
          ExpressionAttributeValues: { ':tenantId': tenantId, ':prefix': CATEGORY_SK_PREFIX },
          ConsistentRead: true,
          ExclusiveStartKey: exclusiveStartKey,
        }),
      );
      for (const item of result.Items ?? []) {
        const category = fromItem(item);
        if (category) categories.push(category);
      }
      exclusiveStartKey = result.LastEvaluatedKey;
    } while (exclusiveStartKey);
    return categories;
  }

  async findById(tenantId: string, categoryId: string): Promise<Category | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.table,
        Key: { tenantId, sk: categorySk(categoryId) },
        ConsistentRead: true,
      }),
    );
    return fromItem(result.Item);
  }

  async create(category: Category): Promise<void> {
    // Índices: 0 categoría, 1 reserva del slug, 2 padre.
    const items: TransactItems = [
      this.putNew(toCategoryItem(category)),
      this.putNew(toSlugItem(category)),
    ];
    if (category.parentId) {
      items.push({
        ConditionCheck: {
          TableName: this.table,
          Key: { tenantId: category.tenantId, sk: categorySk(category.parentId) },
          ConditionExpression: ACTIVE,
        },
      });
    }
    try {
      await this.transact(items);
    } catch (error) {
      const failed = failedIndexes(error);
      // Como Nest: si fallan ambos, se informa primero el slug.
      if (failed.includes(1)) throw new SlugTakenError(category.slug);
      if (failed.includes(2)) throw new ParentNotFoundError(category.parentId!);
      throw error;
    }
  }

  async update(current: Category, next: Category): Promise<void> {
    const update: TransactItems[number] = {
      Update: {
        TableName: this.table,
        Key: { tenantId: current.tenantId, sk: categorySk(current.categoryId) },
        UpdateExpression: next.updatedAt
          ? 'SET #name = :name, slug = :slug, updatedAt = :updatedAt'
          : 'SET #name = :name, slug = :slug REMOVE updatedAt',
        ConditionExpression: `${ACTIVE} AND slug = :currentSlug`,
        ExpressionAttributeNames: { '#name': 'name' },
        ExpressionAttributeValues: {
          ':name': next.name,
          ':slug': next.slug,
          ':currentSlug': current.slug,
          ...(next.updatedAt ? { ':updatedAt': next.updatedAt } : {}),
        },
      },
    };

    // Índices: 0 categoría, 1 reserva anterior, 2 reserva nueva.
    const items: TransactItems =
      next.slug === current.slug
        ? [update]
        : [update, this.releaseSlug(current), this.putNew(toSlugItem(next))];

    try {
      await this.transact(items);
    } catch (error) {
      const failed = failedIndexes(error);
      if (failed.includes(2)) throw new SlugTakenError(next.slug);
      if (failed.includes(0)) throw new CategoryConflictError(current.categoryId);
      throw error;
    }
  }

  async softDelete(current: Category, deletedAt: string): Promise<void> {
    try {
      await this.transact([
        {
          Update: {
            TableName: this.table,
            Key: { tenantId: current.tenantId, sk: categorySk(current.categoryId) },
            UpdateExpression: 'SET deletedAt = :now, updatedAt = :now',
            ConditionExpression: ACTIVE,
            ExpressionAttributeValues: { ':now': deletedAt },
          },
        },
        this.releaseSlug(current),
      ]);
    } catch (error) {
      if (failedIndexes(error).length > 0) throw new CategoryConflictError(current.categoryId);
      throw error;
    }
  }

  async undoCreate(category: Category): Promise<void> {
    await this.transact([
      {
        Delete: {
          TableName: this.table,
          Key: { tenantId: category.tenantId, sk: categorySk(category.categoryId) },
        },
      },
      this.releaseSlug(category),
    ]);
  }

  async undoSoftDelete(previous: Category): Promise<void> {
    await this.transact([
      {
        Update: {
          TableName: this.table,
          Key: { tenantId: previous.tenantId, sk: categorySk(previous.categoryId) },
          UpdateExpression: previous.updatedAt
            ? 'SET updatedAt = :updatedAt REMOVE deletedAt'
            : 'REMOVE deletedAt, updatedAt',
          ExpressionAttributeValues: previous.updatedAt
            ? { ':updatedAt': previous.updatedAt }
            : undefined,
        },
      },
      this.putNew(toSlugItem(previous)),
    ]);
  }

  private putNew(item: CategoryItem | SlugItem): TransactItems[number] {
    return {
      Put: { TableName: this.table, Item: item, ConditionExpression: 'attribute_not_exists(sk)' },
    };
  }

  /** Libera la reserva del slug, solo si sigue siendo de esta categoría. */
  private releaseSlug(category: Category): TransactItems[number] {
    return {
      Delete: {
        TableName: this.table,
        Key: { tenantId: category.tenantId, sk: slugSk(category.slug) },
        ConditionExpression: 'categoryId = :categoryId',
        ExpressionAttributeValues: { ':categoryId': category.categoryId },
      },
    };
  }

  private async transact(items: TransactItems): Promise<void> {
    await this.client.send(new TransactWriteCommand({ TransactItems: items }));
  }
}

// Instancia a nivel de módulo: se reutiliza entre invocaciones (warm start).
export const categoriesRepo: CategoriesRepository = new DynamoCategoriesRepository(
  DynamoDBDocumentClient.from(new DynamoDBClient({ region: config.region }), {
    marshallOptions: { removeUndefinedValues: true },
  }),
  config.categoriesTable,
);
