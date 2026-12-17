import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import {
  CATEGORY_SK_PREFIX,
  CategoryItem,
  SlugItem,
  categorySk,
  isCategoryItem,
  slugSk,
} from '../shared/category.model';
import { categoriesConfig } from './categories.config';

const TABLE = categoriesConfig.tableName;

export const dynamo = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: categoriesConfig.region }),
  { marshallOptions: { removeUndefinedValues: true } },
);

type TransactItems = NonNullable<TransactWriteCommandInput['TransactItems']>;

/** La transacción falló porque no se cumplió la condición del ítem en esa posición. */
export class ConditionFailedError extends Error {
  constructor(public readonly failedIndexes: number[]) {
    super(`Transaction condition failed at index ${failedIndexes.join(', ')}`);
    this.name = 'ConditionFailedError';
  }
}

const transact = async (items: TransactItems): Promise<void> => {
  try {
    await dynamo.send(new TransactWriteCommand({ TransactItems: items }));
  } catch (error) {
    if (error instanceof TransactionCanceledException) {
      const failed = (error.CancellationReasons ?? [])
        .map((reason, index) => (reason.Code === 'ConditionalCheckFailed' ? index : -1))
        .filter((index) => index >= 0);
      if (failed.length > 0) throw new ConditionFailedError(failed);
    }
    throw error;
  }
};

const ACTIVE = 'attribute_exists(sk) AND attribute_not_exists(deletedAt)';

/** Todas las categorías del tenant (activas y borradas), con lectura consistente. */
export const listTenantCategories = async (tenantId: string): Promise<CategoryItem[]> => {
  const items: CategoryItem[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const result = await dynamo.send(
      new QueryCommand({
        TableName: TABLE,
        KeyConditionExpression: 'tenantId = :tenantId AND begins_with(sk, :prefix)',
        ExpressionAttributeValues: { ':tenantId': tenantId, ':prefix': CATEGORY_SK_PREFIX },
        ConsistentRead: true,
        ExclusiveStartKey: exclusiveStartKey,
      }),
    );
    items.push(...(result.Items ?? []).filter(isCategoryItem));
    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);
  return items;
};

export const getCategory = async (
  tenantId: string,
  categoryId: string,
): Promise<CategoryItem | undefined> => {
  const result = await dynamo.send(
    new GetCommand({
      TableName: TABLE,
      Key: { tenantId, sk: categorySk(categoryId) },
      ConsistentRead: true,
    }),
  );
  return isCategoryItem(result.Item) ? result.Item : undefined;
};

const slugItem = (category: CategoryItem): SlugItem => ({
  tenantId: category.tenantId,
  sk: slugSk(category.slug),
  entity: 'SLUG',
  categoryId: category.categoryId,
});

/** Índices de la transacción de alta, para saber qué condición falló. */
export const CREATE_INDEX = { category: 0, slug: 1, parent: 2 } as const;

/**
 * Alta atómica: la categoría, la reserva de su slug y (si es subcategoría)
 * la comprobación de que el padre existe y no está borrado.
 */
export const insertCategory = async (category: CategoryItem): Promise<void> => {
  const items: TransactItems = [
    {
      Put: {
        TableName: TABLE,
        Item: category,
        ConditionExpression: 'attribute_not_exists(sk)',
      },
    },
    {
      Put: {
        TableName: TABLE,
        Item: slugItem(category),
        ConditionExpression: 'attribute_not_exists(sk)',
      },
    },
  ];
  if (category.parentId) {
    items.push({
      ConditionCheck: {
        TableName: TABLE,
        Key: { tenantId: category.tenantId, sk: categorySk(category.parentId) },
        ConditionExpression: ACTIVE,
      },
    });
  }
  await transact(items);
};

/** Índices de la transacción de modificación. */
export const UPDATE_INDEX = { category: 0, newSlug: 2 } as const;

/**
 * Cambia nombre y/o slug. Si cambia el slug, libera la reserva del anterior y
 * reserva el nuevo en la misma transacción. `current` es la versión leída: si
 * otro proceso la cambió entretanto, la condición falla.
 */
export const updateCategory = async (current: CategoryItem, next: CategoryItem): Promise<void> => {
  const update: TransactItems[number] = {
    Update: {
      TableName: TABLE,
      Key: { tenantId: current.tenantId, sk: current.sk },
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

  if (next.slug === current.slug) {
    await transact([update]);
    return;
  }

  await transact([
    update,
    {
      Delete: {
        TableName: TABLE,
        Key: { tenantId: current.tenantId, sk: slugSk(current.slug) },
        ConditionExpression: 'categoryId = :categoryId',
        ExpressionAttributeValues: { ':categoryId': current.categoryId },
      },
    },
    {
      Put: {
        TableName: TABLE,
        Item: slugItem(next),
        ConditionExpression: 'attribute_not_exists(sk)',
      },
    },
  ]);
};

/** Borrado lógico: marca deletedAt y libera el slug para poder reutilizarlo. */
export const softDeleteCategory = async (
  current: CategoryItem,
  deletedAt: string,
): Promise<void> => {
  await transact([
    {
      Update: {
        TableName: TABLE,
        Key: { tenantId: current.tenantId, sk: current.sk },
        UpdateExpression: 'SET deletedAt = :now, updatedAt = :now',
        ConditionExpression: ACTIVE,
        ExpressionAttributeValues: { ':now': deletedAt },
      },
    },
    {
      Delete: {
        TableName: TABLE,
        Key: { tenantId: current.tenantId, sk: slugSk(current.slug) },
        ConditionExpression: 'categoryId = :categoryId',
        ExpressionAttributeValues: { ':categoryId': current.categoryId },
      },
    },
  ]);
};

// ---- Compensaciones (si falla la copia a Postgres) ----

/** Deshace insertCategory. */
export const removeInsertedCategory = async (category: CategoryItem): Promise<void> => {
  await transact([
    { Delete: { TableName: TABLE, Key: { tenantId: category.tenantId, sk: category.sk } } },
    {
      Delete: {
        TableName: TABLE,
        Key: { tenantId: category.tenantId, sk: slugSk(category.slug) },
        ConditionExpression: 'categoryId = :categoryId',
        ExpressionAttributeValues: { ':categoryId': category.categoryId },
      },
    },
  ]);
};

/** Deshace softDeleteCategory: quita deletedAt, restaura updatedAt y reserva el slug. */
export const restoreDeletedCategory = async (previous: CategoryItem): Promise<void> => {
  await transact([
    {
      Update: {
        TableName: TABLE,
        Key: { tenantId: previous.tenantId, sk: previous.sk },
        UpdateExpression: previous.updatedAt
          ? 'SET updatedAt = :updatedAt REMOVE deletedAt'
          : 'REMOVE deletedAt, updatedAt',
        ExpressionAttributeValues: previous.updatedAt
          ? { ':updatedAt': previous.updatedAt }
          : undefined,
      },
    },
    {
      Put: {
        TableName: TABLE,
        Item: slugItem(previous),
        ConditionExpression: 'attribute_not_exists(sk)',
      },
    },
  ]);
};
