import { randomUUID } from 'node:crypto';
import {
  categoriesRepo,
  ParentNotFoundError,
  SlugTakenError,
} from '../../data/categories.repository';
import { categoriesMirror } from '../../data/postgres.mirror';
import type { Category } from '../../models/category';
import { requireTenantId } from '../../shared/authenticated-user';
import { toCategoryResponse } from '../../shared/category-response';
import { CategoryParentNotFoundError, CategorySlugAlreadyExistsError } from '../../shared/errors';
import { getJsonBody, HttpEvent } from '../../shared/http-event';
import { created, HttpResult, toHttpError } from '../../shared/http-response';
import { mirrorOrRollback } from '../../shared/mirror-or-rollback';
import { parseBody } from '../../shared/validation';
import { createCategorySchema } from './schema';

/** POST /categories. Los eventos category.* los publica stream-categories. */
export const handler = async (event: HttpEvent): Promise<HttpResult> => {
  try {
    const tenantId = await requireTenantId(event);
    const input = parseBody(createCategorySchema, getJsonBody(event));

    const category: Category = {
      tenantId,
      categoryId: randomUUID(),
      parentId: input.parentId ?? null,
      type: input.parentId ? 'CHILDREN' : 'BASE',
      name: input.name,
      slug: input.slug,
      createdAt: new Date().toISOString(),
    };

    try {
      await categoriesRepo.create(category);
    } catch (error) {
      if (error instanceof SlugTakenError) throw new CategorySlugAlreadyExistsError(error.slug);
      if (error instanceof ParentNotFoundError) {
        throw new CategoryParentNotFoundError(error.parentId);
      }
      throw error;
    }

    await mirrorOrRollback(
      'create-category',
      category.categoryId,
      () => categoriesMirror.insert(category),
      () => categoriesRepo.undoCreate(category),
    );

    console.log(`[create-category] created ${category.categoryId}`);
    return created('Category created successfully', toCategoryResponse(category));
  } catch (error) {
    return toHttpError(error, 'create-category');
  }
};
