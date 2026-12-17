import { categoriesRepo } from '../../data/categories.repository';
import { requireTenantId } from '../../shared/authenticated-user';
import { childrenOf } from '../../shared/category-response';
import { getCategoryId, HttpEvent } from '../../shared/http-event';
import { HttpResult, ok, toHttpError } from '../../shared/http-response';

/** GET /categories/{id}: subcategorías activas (como Nest: [] si el id no existe). */
export const handler = async (event: HttpEvent): Promise<HttpResult> => {
  try {
    const tenantId = await requireTenantId(event);
    const categoryId = getCategoryId(event);
    const categories = await categoriesRepo.listByTenant(tenantId);
    return ok('Category retrieved successfully', childrenOf(categories, categoryId));
  } catch (error) {
    return toHttpError(error, 'get-category');
  }
};
