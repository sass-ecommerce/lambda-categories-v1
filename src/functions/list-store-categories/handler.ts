import { storeCategoriesReader } from '../../data/store-categories.reader';
import { ValidationError } from '../../shared/errors';
import { HttpEvent } from '../../shared/http-event';
import { HttpResult, ok, toHttpError } from '../../shared/http-response';

/**
 * GET /store/categories (pública): solo las categorías con productos activos,
 * para que el comprador no elija un filtro vacío. Lista plana por nombre; la
 * tienda arma el árbol con parentId. No lleva token: la tienda llega en tenantId.
 */
export const handler = async (event: HttpEvent): Promise<HttpResult> => {
  try {
    const tenantId = event.queryStringParameters?.tenantId;
    if (!tenantId) {
      throw new ValidationError(['tenantId should not be empty']);
    }

    const categories = await storeCategoriesReader.listByTenant(tenantId);
    const items = categories
      .filter((category) => category.productCount > 0)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    return ok('Categories retrieved successfully', { items });
  } catch (error) {
    return toHttpError(error, 'list-store-categories');
  }
};
