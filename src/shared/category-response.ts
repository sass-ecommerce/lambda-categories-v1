import type {
  Category,
  CategoryResponse,
  CategoryTreeResponse,
  CategoryNodeResponse,
} from '../models/category';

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

/** Categorías activas por fecha de creación, con su cantidad de subcategorías activas. */
const withChildrenCount = (categories: Category[]) => {
  const active = categories.filter((category) => !category.deletedAt);
  const childrenCount = new Map<string, number>();
  for (const { parentId } of active) {
    if (parentId) childrenCount.set(parentId, (childrenCount.get(parentId) ?? 0) + 1);
  }
  return active
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((category) => ({
      category,
      response: {
        id: category.categoryId,
        name: category.name,
        slug: category.slug,
        childrenCount: childrenCount.get(category.categoryId) ?? 0,
      } satisfies CategoryTreeResponse,
    }));
};

/**
 * Categorías activas cuyo padre es `parentId` (null = las BASE). Una tienda
 * tiene pocas categorías: se calcula en memoria sobre toda la partición.
 */
export const childrenOf = (
  categories: Category[],
  parentId: string | null,
): CategoryTreeResponse[] =>
  withChildrenCount(categories)
    .filter(({ category }) =>
      parentId === null ? category.type === 'BASE' : category.parentId === parentId,
    )
    .map(({ response }) => response);

/** Categorías activas de todos los niveles, cada una con su `parentId`. */
export const allLevels = (categories: Category[]): CategoryNodeResponse[] =>
  withChildrenCount(categories).map(({ category, response }) => ({
    ...response,
    parentId: category.parentId,
  }));
