import {
  categoriesRepo,
  CategoryConflictError,
  SlugTakenError,
} from '../../data/categories.repository';
import { categoriesMirror } from '../../data/postgres.mirror';
import type { Category } from '../../models/category';
import { requireTenantId } from '../../shared/authenticated-user';
import { toCategoryResponse } from '../../shared/category-response';
import { CategoryNotFoundError, CategorySlugAlreadyExistsError } from '../../shared/errors';
import { getCategoryId, getJsonBody, HttpEvent } from '../../shared/http-event';
import { HttpResult, ok, toHttpError } from '../../shared/http-response';
import { mirrorOrRollback } from '../../shared/mirror-or-rollback';
import { parseBody } from '../../shared/validation';
import { updateCategorySchema } from './schema';

/** PATCH /categories/{id}: cambia nombre y/o slug. */
export const handler = async (event: HttpEvent): Promise<HttpResult> => {
  try {
    const tenantId = await requireTenantId(event);
    // Como Nest: primero ParseUUIDPipe y luego el body.
    const categoryId = getCategoryId(event);
    const input = parseBody(updateCategorySchema, getJsonBody(event));

    const current = await categoriesRepo.findById(tenantId, categoryId);
    if (!current || current.deletedAt) throw new CategoryNotFoundError(categoryId);

    const next: Category = {
      ...current,
      name: input.name ?? current.name,
      slug: input.slug ?? current.slug,
      updatedAt: new Date().toISOString(),
    };

    try {
      await categoriesRepo.update(current, next);
    } catch (error) {
      if (error instanceof SlugTakenError) throw new CategorySlugAlreadyExistsError(error.slug);
      // Se borró o cambió entre la lectura y la escritura.
      if (error instanceof CategoryConflictError) throw new CategoryNotFoundError(categoryId);
      throw error;
    }

    await mirrorOrRollback(
      'update-category',
      categoryId,
      () => categoriesMirror.update(next),
      () => categoriesRepo.update(next, current),
    );

    console.log(`[update-category] updated ${categoryId}`);
    return ok('Category updated successfully', toCategoryResponse(next));
  } catch (error) {
    return toHttpError(error, 'update-category');
  }
};
