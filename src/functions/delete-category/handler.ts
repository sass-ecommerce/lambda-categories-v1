import { categoriesRepo, CategoryConflictError } from '../../data/categories.repository';
import { categoriesMirror } from '../../data/postgres.mirror';
import { requireTenantId } from '../../shared/authenticated-user';
import { CategoryHasChildrenError, CategoryNotFoundError } from '../../shared/errors';
import { getCategoryId, HttpEvent } from '../../shared/http-event';
import { HttpResult, ok, toHttpError } from '../../shared/http-response';
import { mirrorOrRollback } from '../../shared/mirror-or-rollback';

/**
 * DELETE /categories/{id}: borrado lógico. Falla si tiene subcategorías
 * activas; con productos sí se puede borrar (decisión de negocio, como Nest).
 */
export const handler = async (event: HttpEvent): Promise<HttpResult> => {
  try {
    const tenantId = await requireTenantId(event);
    const categoryId = getCategoryId(event);

    const categories = await categoriesRepo.listByTenant(tenantId);
    const current = categories.find((category) => category.categoryId === categoryId);
    if (!current || current.deletedAt) throw new CategoryNotFoundError(categoryId);

    const hasChildren = categories.some(
      (category) => !category.deletedAt && category.parentId === categoryId,
    );
    if (hasChildren) throw new CategoryHasChildrenError(categoryId);

    const deletedAt = new Date().toISOString();
    try {
      await categoriesRepo.softDelete(current, deletedAt);
    } catch (error) {
      if (error instanceof CategoryConflictError) throw new CategoryNotFoundError(categoryId);
      throw error;
    }

    await mirrorOrRollback(
      'delete-category',
      categoryId,
      () => categoriesMirror.softDelete({ ...current, deletedAt, updatedAt: deletedAt }),
      () => categoriesRepo.undoSoftDelete(current),
    );

    console.log(`[delete-category] soft-deleted ${categoryId}`);
    return ok('Category deleted successfully', null);
  } catch (error) {
    return toHttpError(error, 'delete-category');
  }
};
