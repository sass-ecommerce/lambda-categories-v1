import { randomUUID } from 'crypto';
import { CategoryItem, categorySk, isActive } from '../shared/category.model';
import {
  CategoryHasChildrenError,
  CategoryNotFoundError,
  CategoryParentNotFoundError,
  CategoryPersistenceError,
  CategorySlugAlreadyExistsError,
} from './categories.errors';
import * as repository from './categories.repository';
import { ConditionFailedError, CREATE_INDEX, UPDATE_INDEX } from './categories.repository';
import { CreateCategoryInput, UpdateCategoryInput } from './categories.validation';
import * as postgres from './postgres.mirror';

// Misma lógica y mismas respuestas que
// backend-chapa-tu-venta/src/categories/categories.service.ts, con DynamoDB
// como fuente de verdad. Los eventos category.* ya no se publican aquí: los
// publica stream-categories a partir del stream de la tabla.

/** Forma de la entidad Category de Nest (TypeORM) en las respuestas. */
export interface CategoryResponse {
  id: string;
  tenantId: string;
  parentId: string | null;
  type: CategoryItem['type'];
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string | null;
  deletedAt: string | null;
}

/** Forma de CategoryTreeDto de Nest. */
export interface CategoryTreeResponse {
  id: string;
  name: string;
  slug: string;
  childrenCount: number;
}

export const toResponse = (item: CategoryItem): CategoryResponse => ({
  id: item.categoryId,
  tenantId: item.tenantId,
  parentId: item.parentId,
  type: item.type,
  name: item.name,
  slug: item.slug,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt ?? null,
  deletedAt: item.deletedAt ?? null,
});

const byCreatedAt = (a: CategoryItem, b: CategoryItem): number =>
  a.createdAt.localeCompare(b.createdAt);

/**
 * Categorías activas cuyo padre es `parentId` (null = las BASE), ordenadas por
 * fecha de creación, con su cantidad de subcategorías activas. Una tienda
 * tiene pocas categorías: se calcula en memoria sobre toda la partición.
 */
const childrenOf = (items: CategoryItem[], parentId: string | null): CategoryTreeResponse[] => {
  const active = items.filter(isActive);
  const childrenCount = new Map<string, number>();
  for (const item of active) {
    if (item.parentId) {
      childrenCount.set(item.parentId, (childrenCount.get(item.parentId) ?? 0) + 1);
    }
  }
  return active
    .filter((item) => (parentId === null ? item.type === 'BASE' : item.parentId === parentId))
    .sort(byCreatedAt)
    .map((item) => ({
      id: item.categoryId,
      name: item.name,
      slug: item.slug,
      childrenCount: childrenCount.get(item.categoryId) ?? 0,
    }));
};

/** GET /categories: las categorías BASE del tenant. */
export const listBaseCategories = async (tenantId: string): Promise<CategoryTreeResponse[]> =>
  childrenOf(await repository.listTenantCategories(tenantId), null);

/** GET /categories/:id: las subcategorías (como Nest: [] si el id no existe). */
export const listChildren = async (
  tenantId: string,
  categoryId: string,
): Promise<CategoryTreeResponse[]> =>
  childrenOf(await repository.listTenantCategories(tenantId), categoryId);

/**
 * Ejecuta la copia a Postgres; si falla, revierte el cambio en DynamoDB para
 * que nunca queden distintas, y responde 500 (código 25).
 */
const mirrorOrRollback = async (
  operation: string,
  categoryId: string,
  mirror: () => Promise<void>,
  rollback: () => Promise<void>,
): Promise<void> => {
  try {
    await mirror();
  } catch (mirrorError) {
    console.error(`[categories] ${operation}: Postgres mirror failed, rolling back`, {
      categoryId,
      error: mirrorError instanceof Error ? mirrorError.message : mirrorError,
    });
    try {
      await rollback();
    } catch (rollbackError) {
      // DynamoDB y Postgres quedaron distintos: hay que reconciliar a mano.
      console.error(`[categories] ${operation}: ROLLBACK FAILED, stores are out of sync`, {
        categoryId,
        error: rollbackError instanceof Error ? rollbackError.message : rollbackError,
      });
    }
    throw new CategoryPersistenceError();
  }
};

/** POST /categories. */
export const createCategory = async (
  tenantId: string,
  input: CreateCategoryInput,
): Promise<CategoryResponse> => {
  const categoryId = randomUUID();
  const category: CategoryItem = {
    tenantId,
    sk: categorySk(categoryId),
    entity: 'CATEGORY',
    categoryId,
    parentId: input.parentId ?? null,
    type: input.parentId ? 'CHILDREN' : 'BASE',
    name: input.name,
    slug: input.slug,
    createdAt: new Date().toISOString(),
  };

  try {
    await repository.insertCategory(category);
  } catch (error) {
    if (error instanceof ConditionFailedError) {
      // Mismo orden de validación que Nest: primero el slug, luego el padre.
      if (error.failedIndexes.includes(CREATE_INDEX.slug)) {
        throw new CategorySlugAlreadyExistsError(input.slug);
      }
      if (error.failedIndexes.includes(CREATE_INDEX.parent)) {
        throw new CategoryParentNotFoundError(input.parentId!);
      }
    }
    throw error;
  }

  await mirrorOrRollback(
    'create',
    categoryId,
    () => postgres.mirrorInsert(category),
    () => repository.removeInsertedCategory(category),
  );

  console.log(`[categories] created ${categoryId}`);
  return toResponse(category);
};

const getActiveCategory = async (tenantId: string, categoryId: string): Promise<CategoryItem> => {
  const category = await repository.getCategory(tenantId, categoryId);
  if (!category || !isActive(category)) throw new CategoryNotFoundError(categoryId);
  return category;
};

/** PATCH /categories/:id (solo nombre y slug, como Nest). */
export const updateCategory = async (
  tenantId: string,
  categoryId: string,
  input: UpdateCategoryInput,
): Promise<CategoryResponse> => {
  const current = await getActiveCategory(tenantId, categoryId);
  const next: CategoryItem = {
    ...current,
    name: input.name ?? current.name,
    slug: input.slug ?? current.slug,
    updatedAt: new Date().toISOString(),
  };

  try {
    await repository.updateCategory(current, next);
  } catch (error) {
    if (error instanceof ConditionFailedError) {
      if (error.failedIndexes.includes(UPDATE_INDEX.newSlug)) {
        throw new CategorySlugAlreadyExistsError(next.slug);
      }
      // La categoría se borró o cambió entre la lectura y la escritura.
      if (error.failedIndexes.includes(UPDATE_INDEX.category)) {
        throw new CategoryNotFoundError(categoryId);
      }
    }
    throw error;
  }

  await mirrorOrRollback(
    'update',
    categoryId,
    () => postgres.mirrorUpdate(next),
    () => repository.updateCategory(next, current),
  );

  console.log(`[categories] updated ${categoryId}`);
  return toResponse(next);
};

/** DELETE /categories/:id: borrado lógico; falla si tiene subcategorías activas. */
export const deleteCategory = async (tenantId: string, categoryId: string): Promise<void> => {
  const categories = await repository.listTenantCategories(tenantId);
  const current = categories.find((item) => item.categoryId === categoryId);
  if (!current || !isActive(current)) throw new CategoryNotFoundError(categoryId);

  const hasChildren = categories.some((item) => isActive(item) && item.parentId === categoryId);
  if (hasChildren) throw new CategoryHasChildrenError(categoryId);

  const deletedAt = new Date().toISOString();
  try {
    await repository.softDeleteCategory(current, deletedAt);
  } catch (error) {
    if (error instanceof ConditionFailedError) throw new CategoryNotFoundError(categoryId);
    throw error;
  }

  await mirrorOrRollback(
    'delete',
    categoryId,
    () => postgres.mirrorSoftDelete({ ...current, deletedAt, updatedAt: deletedAt }),
    () => repository.restoreDeletedCategory(current),
  );

  console.log(`[categories] soft-deleted ${categoryId}`);
};
