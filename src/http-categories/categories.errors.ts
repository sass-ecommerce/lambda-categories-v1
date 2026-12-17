import { ApiError } from '../common';

// Códigos 20-23: los mismos que
// backend-chapa-tu-venta/src/categories/exceptions/category.exceptions.ts

export class CategoryNotFoundError extends ApiError {
  constructor(id: string) {
    super(20, `Category '${id}' not found`, null, 404);
  }
}

export class CategorySlugAlreadyExistsError extends ApiError {
  constructor(slug: string) {
    super(21, `Slug '${slug}' already exists in this tenant`, null, 409);
  }
}

export class CategoryParentNotFoundError extends ApiError {
  constructor(parentId: string) {
    super(22, `Parent category '${parentId}' not found in this tenant`, null, 422);
  }
}

export class CategoryHasChildrenError extends ApiError {
  constructor(id: string) {
    super(23, `Category '${id}' cannot be deleted because it has subcategories`, null, 409);
  }
}

/**
 * Nuevo (no existe en Nest): un usuario sin tienda no tiene categorías.
 * En Nest el mismo caso terminaba en un 500 por tenant_id NOT NULL.
 */
export class TenantRequiredError extends ApiError {
  constructor() {
    super(24, 'You need to create a store before managing categories', null, 403);
  }
}

/** Nuevo: falló la escritura y se revirtió (p. ej. no se pudo copiar a Postgres). */
export class CategoryPersistenceError extends ApiError {
  constructor() {
    super(25, 'Failed to save category', null, 500);
  }
}

/** Equivale al UnauthorizedException del CognitoJwtGuard de Nest. */
export class UnauthorizedError extends ApiError {
  constructor() {
    super(401, 'Invalid or expired token', null, 401);
  }
}

/** Equivale a la respuesta del ValidationPipe de Nest. */
export class ValidationError extends ApiError {
  constructor(messages: string[]) {
    super(400, 'Validation failed', messages, 400);
  }
}

/** Equivale al error de ParseUUIDPipe de Nest. */
export class InvalidUuidError extends ApiError {
  constructor() {
    super(400, 'Validation failed (uuid is expected)', null, 400);
  }
}

export class InvalidJsonBodyError extends ApiError {
  constructor() {
    super(400, 'Invalid JSON body', null, 400);
  }
}

export class RouteNotFoundError extends ApiError {
  constructor(method: string, path: string) {
    super(404, `Cannot ${method} ${path}`, null, 404);
  }
}
