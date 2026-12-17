import type { Category, CategoryResponse, CategoryTreeResponse } from '../models/category';

/** Categoría → forma de la entidad de Nest (create/update). */
export const toCategoryResponse = (category: Category): CategoryResponse => ({
  id: category.categoryId,
  tenantId: category.tenantId,
  parentId: category.parentId,
  type: category.type,
  name: category.name,
  slug: category.slug,
  createdAt: category.createdAt,
  updatedAt: category.updatedAt ?? null,
  deletedAt: category.deletedAt ?? null,
});

/**
 * Categorías activas cuyo padre es `parentId` (null = las BASE), ordenadas por
 * fecha de creación, con su cantidad de subcategorías activas. Una tienda
 * tiene pocas categorías: se calcula en memoria sobre toda la partición.
 */
export const childrenOf = (
  categories: Category[],
  parentId: string | null,
): CategoryTreeResponse[] => {
  const active = categories.filter((category) => !category.deletedAt);
  const childrenCount = new Map<string, number>();
  for (const category of active) {
    if (category.parentId) {
      childrenCount.set(category.parentId, (childrenCount.get(category.parentId) ?? 0) + 1);
    }
  }
  return active
    .filter((category) =>
      parentId === null ? category.type === 'BASE' : category.parentId === parentId,
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((category) => ({
      id: category.categoryId,
      name: category.name,
      slug: category.slug,
      childrenCount: childrenCount.get(category.categoryId) ?? 0,
    }));
};
