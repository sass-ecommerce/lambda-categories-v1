import type { AttributeValue } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import type { DynamoDBRecord } from 'aws-lambda';
import { CategoryItem, isCategoryItem } from '../shared/category.model';

// Contrato de los eventos que publica hoy Nest (categories.service.ts) y que
// consume event-rule-categories (lambda-users-products-v1). NO cambiar sin
// actualizar el consumidor.

export const CATEGORY_EVENT_SOURCE = 'ctv.categories';

export interface CategoryCreatedDetail {
  categoryId: string;
  tenantId: string;
  parentId: string | null;
  type: CategoryItem['type'];
  name: string;
  slug: string;
  createdAt: string;
}

export interface CategoryUpdatedDetail {
  categoryId: string;
  tenantId: string;
  name: string;
  slug: string;
  updatedAt: string;
}

export interface CategoryDeletedDetail {
  categoryId: string;
  tenantId: string;
}

export type CategoryEvent =
  | { detailType: 'category.created'; detail: CategoryCreatedDetail }
  | { detailType: 'category.updated'; detail: CategoryUpdatedDetail }
  | { detailType: 'category.deleted'; detail: CategoryDeletedDetail };

const toItem = (image: Record<string, AttributeValue> | undefined): CategoryItem | undefined => {
  if (!image) return undefined;
  const item = unmarshall(image);
  return isCategoryItem(item) ? item : undefined;
};

const created = (item: CategoryItem): CategoryEvent => ({
  detailType: 'category.created',
  detail: {
    categoryId: item.categoryId,
    tenantId: item.tenantId,
    parentId: item.parentId ?? null,
    type: item.type,
    name: item.name,
    slug: item.slug,
    createdAt: item.createdAt,
  },
});

const deleted = (item: CategoryItem): CategoryEvent => ({
  detailType: 'category.deleted',
  detail: { categoryId: item.categoryId, tenantId: item.tenantId },
});

/**
 * Traduce un cambio de la tabla de escritura al evento de dominio:
 *   alta de una categoría activa              → category.created
 *   cambio de name/slug en una activa         → category.updated
 *   se marca deletedAt                        → category.deleted
 *   se quita deletedAt (compensación)         → category.created
 *   se elimina el ítem activo (compensación)  → category.deleted
 * Devuelve null si no hay nada que publicar: reservas de slug, altas de
 * categorías ya borradas (carga inicial) o escrituras sin cambios.
 */
export const toCategoryEvent = (record: DynamoDBRecord): CategoryEvent | null => {
  const oldItem = toItem(record.dynamodb?.OldImage as Record<string, AttributeValue> | undefined);
  const newItem = toItem(record.dynamodb?.NewImage as Record<string, AttributeValue> | undefined);

  switch (record.eventName) {
    case 'INSERT':
      return newItem && !newItem.deletedAt ? created(newItem) : null;

    case 'MODIFY': {
      if (!oldItem || !newItem) return null;
      if (!oldItem.deletedAt && newItem.deletedAt) return deleted(newItem);
      if (oldItem.deletedAt && !newItem.deletedAt) return created(newItem);
      if (newItem.deletedAt) return null;
      if (oldItem.name === newItem.name && oldItem.slug === newItem.slug) {
        // Nest publica category.updated aunque solo cambie updatedAt (PATCH
        // con body vacío); se mantiene para no cambiar el comportamiento.
        if (oldItem.updatedAt === newItem.updatedAt || !newItem.updatedAt) return null;
      }
      return {
        detailType: 'category.updated',
        detail: {
          categoryId: newItem.categoryId,
          tenantId: newItem.tenantId,
          name: newItem.name,
          slug: newItem.slug,
          updatedAt: newItem.updatedAt ?? newItem.createdAt,
        },
      };
    }

    case 'REMOVE':
      return oldItem && !oldItem.deletedAt ? deleted(oldItem) : null;

    default:
      return null;
  }
};
