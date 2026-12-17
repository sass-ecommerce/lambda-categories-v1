import type { CategoryType } from './category';

/**
 * Contrato de los eventos category.* que publicaba Nest (categories.service.ts)
 * y que consume event-rule-categories (lambda-users-products-v1).
 * NO cambiar sin actualizar el consumidor.
 */

export interface CategoryCreatedDetail {
  categoryId: string;
  tenantId: string;
  parentId: string | null;
  type: CategoryType;
  name: string;
  slug: string;
  createdAt: string;
}

export interface CategoryUpdatedDetail {
  categoryId: string;
  tenantId: string;
  name: string;
  slug: string;
  updatedAt: string;
}

export interface CategoryDeletedDetail {
  categoryId: string;
  tenantId: string;
}

export type CategoryEvent =
  | { detailType: 'category.created'; detail: CategoryCreatedDetail }
  | { detailType: 'category.updated'; detail: CategoryUpdatedDetail }
  | { detailType: 'category.deleted'; detail: CategoryDeletedDetail };
