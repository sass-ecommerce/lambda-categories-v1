/**
 * Tabla de escritura ctv-tbl-categories-write-<env> (fuente de verdad).
 * Clave: tenantId (partición) + sk (orden). Dos tipos de ítem por tenant:
 *   sk = CATEGORY#<uuid>  la categoría
 *   sk = SLUG#<slug>      reserva del slug (único por tenant entre las activas)
 */

export type CategoryType = 'BASE' | 'CHILDREN';

export const CATEGORY_SK_PREFIX = 'CATEGORY#';
export const SLUG_SK_PREFIX = 'SLUG#';

export const categorySk = (categoryId: string): string => `${CATEGORY_SK_PREFIX}${categoryId}`;
export const slugSk = (slug: string): string => `${SLUG_SK_PREFIX}${slug}`;

export interface CategoryItem {
  tenantId: string;
  sk: string;
  entity: 'CATEGORY';
  categoryId: string;
  parentId: string | null;
  type: CategoryType;
  name: string;
  slug: string;
  /** ISO 8601. */
  createdAt: string;
  /** Solo existe después de la primera modificación. */
  updatedAt?: string;
  /** Borrado lógico: solo existe en las categorías borradas. */
  deletedAt?: string;
}

export interface SlugItem {
  tenantId: string;
  sk: string;
  entity: 'SLUG';
  categoryId: string;
}

export const isCategoryItem = (item: unknown): item is CategoryItem => {
  const sk = (item as { sk?: unknown } | undefined)?.sk;
  return typeof sk === 'string' && sk.startsWith(CATEGORY_SK_PREFIX);
};

export const isActive = (item: CategoryItem): boolean => !item.deletedAt;
