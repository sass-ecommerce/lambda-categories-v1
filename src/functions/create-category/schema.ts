import { z } from 'zod';
import { nameField, slugField, uuidField } from '../../shared/validation';

/** CreateCategoryDto de Nest. Con parentId crea una subcategoría (CHILDREN). */
export const createCategorySchema = z.strictObject({
  parentId: uuidField('parentId').nullish(),
  name: nameField,
  slug: slugField,
});

export type CreateCategoryInput = z.output<typeof createCategorySchema>;
