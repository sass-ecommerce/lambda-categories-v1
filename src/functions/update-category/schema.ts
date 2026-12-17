import { z } from 'zod';
import { nameField, slugField } from '../../shared/validation';

/** UpdateCategoryDto de Nest: solo nombre y slug, ambos opcionales. */
export const updateCategorySchema = z.strictObject({
  name: nameField.nullish(),
  slug: slugField.nullish(),
});

export type UpdateCategoryInput = z.output<typeof updateCategorySchema>;
