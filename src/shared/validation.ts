import { z } from 'zod';
import { ValidationError } from './errors';
import { UUID_PATTERN } from './http-event';

/**
 * Validación con los mismos textos de class-validator que usaba Nest
 * (CreateCategoryDto / UpdateCategoryDto con ValidationPipe { whitelist,
 * forbidNonWhitelisted }): `errors` lista "property X should not exist" para
 * cada campo desconocido y luego un mensaje por cada regla que no se cumple.
 */

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** @IsString() @IsNotEmpty() @MaxLength(255). */
const textField = (property: string) =>
  z
    .string({
      error: (issue) =>
        issue.input === undefined || issue.input === null
          ? `${property} should not be empty`
          : `${property} must be a string`,
    })
    .min(1, { error: `${property} should not be empty` })
    .max(255, { error: `${property} must be shorter than or equal to 255 characters` });

export const nameField = textField('name');

export const slugField = textField('slug').regex(SLUG_PATTERN, {
  error: 'slug must be lowercase alphanumeric with hyphens (e.g. ropa-deportiva)',
});

/** @IsUUID(). */
export const uuidField = (property: string) =>
  z
    .string({ error: `${property} must be a UUID` })
    .regex(UUID_PATTERN, { error: `${property} must be a UUID` });

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Valida el body con el esquema; lanza ValidationError (400) con los mensajes de Nest. */
export const parseBody = <T extends z.ZodType>(schema: T, body: unknown): z.output<T> => {
  const result = schema.safeParse(isPlainObject(body) ? body : {});
  if (result.success) {
    return result.data;
  }
  const unknownKeys = result.error.issues.flatMap((issue) =>
    issue.code === 'unrecognized_keys'
      ? issue.keys.map((key) => `property ${key} should not exist`)
      : [],
  );
  const rules = result.error.issues
    .filter((issue) => issue.code !== 'unrecognized_keys')
    .map((issue) => issue.message);
  throw new ValidationError([...unknownKeys, ...rules]);
};
