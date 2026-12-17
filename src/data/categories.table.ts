import type { AttributeValue } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import type { Category } from '../models/category';

/**
 * Formato de ctv-tbl-categories-write-<env>. Clave: tenantId (partición) + sk.
 * Dos tipos de ítem por tenant:
 *   sk = CATEGORY#<uuid>  la categoría
 *   sk = SLUG#<slug>      reserva del slug (único por tenant entre las activas)
 */

export const CATEGORY_SK_PREFIX = 'CATEGORY#';
export const SLUG_SK_PREFIX = 'SLUG#';

export const categorySk = (categoryId: string): string => `${CATEGORY_SK_PREFIX}${categoryId}`;
export const slugSk = (slug: string): string => `${SLUG_SK_PREFIX}${slug}`;

export interface CategoryItem extends Category {
  sk: string;
  entity: 'CATEGORY';
}

export interface SlugItem {
  tenantId: string;
  sk: string;
  entity: 'SLUG';
  categoryId: string;
}

export const toCategoryItem = (category: Category): CategoryItem => ({
  ...category,
  sk: categorySk(category.categoryId),
  entity: 'CATEGORY',
});

export const toSlugItem = (category: Category): SlugItem => ({
  tenantId: category.tenantId,
  sk: slugSk(category.slug),
  entity: 'SLUG',
  categoryId: category.categoryId,
});

/** Ítem leído de la tabla → categoría. null si no es una categoría (p. ej. una reserva de slug). */
export const fromItem = (item: Record<string, unknown> | undefined): Category | null => {
  if (!item || typeof item.sk !== 'string' || !item.sk.startsWith(CATEGORY_SK_PREFIX)) {
    return null;
  }
  const stored = item as unknown as CategoryItem;
  return {
    tenantId: stored.tenantId,
    categoryId: stored.categoryId,
    parentId: stored.parentId ?? null,
    type: stored.type,
    name: stored.name,
    slug: stored.slug,
    createdAt: stored.createdAt,
    ...(stored.updatedAt ? { updatedAt: stored.updatedAt } : {}),
    ...(stored.deletedAt ? { deletedAt: stored.deletedAt } : {}),
  };
};

/** Imagen de un registro del stream (formato DynamoDB JSON) → categoría. */
export const fromStreamImage = (image: unknown): Category | null =>
  image ? fromItem(unmarshall(image as Record<string, AttributeValue>)) : null;
