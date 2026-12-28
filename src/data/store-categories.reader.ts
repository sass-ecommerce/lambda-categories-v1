import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { StoreCategory } from '../models/store-category';
import { config } from '../shared/config';

/**
 * Lectura de ctv-tbl-categories-read-<env> para la tienda pública. La llena
 * event-rule-categories (lambda-event-rule-v1); aquí nunca se escribe. Clave:
 * tenantId (partición) + categoryId.
 */
export interface StoreCategoriesReader {
  /** Todas las categorías de la tienda, también las que no tienen productos. */
  listByTenant(tenantId: string): Promise<StoreCategory[]>;
}

interface DocumentClient {
  send(command: unknown): Promise<unknown>;
}

type Item = Record<string, unknown>;

const toStoreCategory = (item: Item): StoreCategory => ({
  categoryId: item.categoryId as string,
  parentId: (item.parentId as string | null | undefined) ?? null,
  type: item.type as StoreCategory['type'],
  name: item.name as string,
  slug: item.slug as string,
  productCount: (item.productCount as number | undefined) ?? 0,
});

export class DynamoStoreCategoriesReader implements StoreCategoriesReader {
  constructor(
    private readonly client: DocumentClient,
    private readonly table: () => string,
  ) {}

  async listByTenant(tenantId: string): Promise<StoreCategory[]> {
    const categories: StoreCategory[] = [];
    let startKey: Item | undefined;
    do {
      const page = (await this.client.send(
        new QueryCommand({
          TableName: this.table(),
          KeyConditionExpression: 'tenantId = :tenantId',
          ExpressionAttributeValues: { ':tenantId': tenantId },
          ExclusiveStartKey: startKey,
        }),
      )) as { Items?: Item[]; LastEvaluatedKey?: Item };
      categories.push(...(page.Items ?? []).map(toStoreCategory));
      startKey = page.LastEvaluatedKey;
    } while (startKey);
    return categories;
  }
}

let instance: StoreCategoriesReader | undefined;
const getInstance = (): StoreCategoriesReader =>
  (instance ??= new DynamoStoreCategoriesReader(
    DynamoDBDocumentClient.from(new DynamoDBClient({ region: config.region })),
    () => config.categoriesReadTable,
  ));

/** Lector de la tabla; el cliente se crea al primer uso. */
export const storeCategoriesReader: StoreCategoriesReader = {
  listByTenant: (...args) => getInstance().listByTenant(...args),
};
