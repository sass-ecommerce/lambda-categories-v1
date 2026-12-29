import { categoriesRepo } from '../../data/categories.repository';
import { requireTenantId } from '../../shared/authenticated-user';
import { allLevels, childrenOf } from '../../shared/category-response';
import type { HttpEvent } from '../../shared/http-event';
import { HttpResult, ok, toHttpError } from '../../shared/http-response';

/**
 * GET /categories: categorías BASE activas del tenant, con childrenCount. Con
 * `?all=true` devuelve las de todos los niveles, con su parentId (panel web).
 */
export const handler = async (event: HttpEvent): Promise<HttpResult> => {
  try {
    const tenantId = await requireTenantId(event);
    const categories = await categoriesRepo.listByTenant(tenantId);
    const all = event.queryStringParameters?.all === 'true';
    return ok(
      'Categories retrieved successfully',
      all ? allLevels(categories) : childrenOf(categories, null),
    );
  } catch (error) {
    return toHttpError(error, 'list-categories');
  }
};
