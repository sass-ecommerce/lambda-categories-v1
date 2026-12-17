import { InvalidUuidError, ValidationError } from './categories.errors';

/**
 * Réplica de CreateCategoryDto/UpdateCategoryDto de Nest con los mensajes de
 * class-validator y el ValidationPipe { whitelist, forbidNonWhitelisted }:
 * - las propiedades desconocidas dan "property X should not exist";
 * - cada propiedad reporta todas las reglas que no cumple;
 * - @IsOptional omite la propiedad si es null o undefined.
 * El orden de las reglas es el de class-validator (decoradores de abajo hacia arriba).
 */

interface Rule {
  isValid: (value: unknown) => boolean;
  message: (property: string) => string;
}

interface PropertySpec {
  optional: boolean;
  rules: Rule[];
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Formato UUID (8-4-4-4-12 hexadecimal), como isUUID de class-validator.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isString: Rule = {
  isValid: (v) => typeof v === 'string',
  message: (p) => `${p} must be a string`,
};
const isNotEmpty: Rule = {
  isValid: (v) => v !== '' && v !== null && v !== undefined,
  message: (p) => `${p} should not be empty`,
};
const maxLength255: Rule = {
  isValid: (v) => typeof v === 'string' && v.length <= 255,
  message: (p) => `${p} must be shorter than or equal to 255 characters`,
};
const isUuid: Rule = {
  isValid: (v) => typeof v === 'string' && UUID_PATTERN.test(v),
  message: (p) => `${p} must be a UUID`,
};
const slugPattern: Rule = {
  isValid: (v) => typeof v === 'string' && SLUG_PATTERN.test(v),
  message: () => 'slug must be lowercase alphanumeric with hyphens (e.g. ropa-deportiva)',
};

// @IsString() @IsNotEmpty() @MaxLength(255)
const nameRules = [maxLength255, isNotEmpty, isString];
// @IsString() @IsNotEmpty() @MaxLength(255) @Matches(...)
const slugRules = [slugPattern, maxLength255, isNotEmpty, isString];

const CREATE_SPEC: Record<string, PropertySpec> = {
  parentId: { optional: true, rules: [isUuid] },
  name: { optional: false, rules: nameRules },
  slug: { optional: false, rules: slugRules },
};

const UPDATE_SPEC: Record<string, PropertySpec> = {
  name: { optional: true, rules: nameRules },
  slug: { optional: true, rules: slugRules },
};

export interface CreateCategoryInput {
  parentId?: string;
  name: string;
  slug: string;
}

export interface UpdateCategoryInput {
  name?: string;
  slug?: string;
}

const validate = (spec: Record<string, PropertySpec>, body: unknown): Record<string, unknown> => {
  const input =
    typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};

  const messages: string[] = Object.keys(input)
    .filter((key) => !(key in spec))
    .map((key) => `property ${key} should not exist`);

  for (const [property, { optional, rules }] of Object.entries(spec)) {
    const value = input[property];
    if (optional && (value === undefined || value === null)) continue;
    for (const rule of rules) {
      if (!rule.isValid(value)) messages.push(rule.message(property));
    }
  }

  if (messages.length > 0) {
    throw new ValidationError(messages);
  }
  return input;
};

export const parseCreateCategory = (body: unknown): CreateCategoryInput => {
  const input = validate(CREATE_SPEC, body);
  return {
    parentId: (input.parentId as string | null | undefined) ?? undefined,
    name: input.name as string,
    slug: input.slug as string,
  };
};

export const parseUpdateCategory = (body: unknown): UpdateCategoryInput => {
  const input = validate(UPDATE_SPEC, body);
  return {
    name: (input.name as string | null | undefined) ?? undefined,
    slug: (input.slug as string | null | undefined) ?? undefined,
  };
};

/** Equivale a ParseUUIDPipe en el parámetro :id. */
export const parseCategoryId = (id: string | undefined): string => {
  if (!id || !UUID_PATTERN.test(id)) {
    throw new InvalidUuidError();
  }
  return id;
};
