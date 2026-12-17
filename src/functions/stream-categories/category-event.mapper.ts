import type { DynamoDBRecord } from 'aws-lambda';
import { fromStreamImage } from '../../data/categories.table';
import type { Category } from '../../models/category';
import type { CategoryEvent } from '../../models/category-event';

const created = (category: Category): CategoryEvent => ({
  detailType: 'category.created',
  detail: {
    categoryId: category.categoryId,
    tenantId: category.tenantId,
    parentId: category.parentId,
    type: category.type,
    name: category.name,
    slug: category.slug,
    createdAt: category.createdAt,
  },
});

const deleted = (category: Category): CategoryEvent => ({
  detailType: 'category.deleted',
  detail: { categoryId: category.categoryId, tenantId: category.tenantId },
});

/**
 * Traduce un cambio de la tabla de escritura al evento de dominio:
 *   alta de una categoría activa              → category.created
 *   cambio de name/slug en una activa         → category.updated
 *   se marca deletedAt                        → category.deleted
 *   se quita deletedAt (compensación)         → category.created
 *   se elimina el ítem activo (compensación)  → category.deleted
 * Devuelve null si no hay nada que publicar: reservas de slug, altas de
 * categorías ya borradas (carga inicial) o escrituras sin cambios.
 */
export const toCategoryEvent = (record: DynamoDBRecord): CategoryEvent | null => {
  const before = fromStreamImage(record.dynamodb?.OldImage);
  const after = fromStreamImage(record.dynamodb?.NewImage);

  switch (record.eventName) {
    case 'INSERT':
      return after && !after.deletedAt ? created(after) : null;

    case 'MODIFY': {
      if (!before || !after) return null;
      if (!before.deletedAt && after.deletedAt) return deleted(after);
      if (before.deletedAt && !after.deletedAt) return created(after);
      if (after.deletedAt) return null;
      if (before.name === after.name && before.slug === after.slug) {
        // Nest publica category.updated aunque solo cambie updatedAt (PATCH
        // con body vacío); se mantiene para no cambiar el comportamiento.
        if (before.updatedAt === after.updatedAt || !after.updatedAt) return null;
      }
      return {
        detailType: 'category.updated',
        detail: {
          categoryId: after.categoryId,
          tenantId: after.tenantId,
          name: after.name,
          slug: after.slug,
          updatedAt: after.updatedAt ?? after.createdAt,
        },
      };
    }

    case 'REMOVE':
      return before && !before.deletedAt ? deleted(before) : null;

    default:
      return null;
  }
};
