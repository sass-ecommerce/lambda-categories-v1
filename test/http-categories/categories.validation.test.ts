import {
  parseCategoryId,
  parseCreateCategory,
  parseUpdateCategory,
} from '../../src/http-categories/categories.validation';
import { ApiError } from '../../src/common';

const errorsOf = (fn: () => unknown): string[] => {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).statusCode).toBe(400);
    return (error as ApiError).errors as string[];
  }
  throw new Error('expected validation error');
};

const PARENT = '3f1e2d4c-5b6a-4789-8abc-def012345678';

describe('parseCreateCategory', () => {
  it('acepta una categoría BASE y una subcategoría', () => {
    expect(parseCreateCategory({ name: 'Ropa', slug: 'ropa' })).toEqual({
      name: 'Ropa',
      slug: 'ropa',
      parentId: undefined,
    });
    expect(parseCreateCategory({ name: 'Polos', slug: 'polos', parentId: PARENT }).parentId).toBe(
      PARENT,
    );
  });

  it('parentId null equivale a omitirlo (@IsOptional)', () => {
    expect(parseCreateCategory({ name: 'Ropa', slug: 'ropa', parentId: null }).parentId).toBe(
      undefined,
    );
  });

  it('reporta todas las reglas que fallan, como class-validator', () => {
    expect(errorsOf(() => parseCreateCategory({}))).toEqual([
      'name must be shorter than or equal to 255 characters',
      'name should not be empty',
      'name must be a string',
      'slug must be lowercase alphanumeric with hyphens (e.g. ropa-deportiva)',
      'slug must be shorter than or equal to 255 characters',
      'slug should not be empty',
      'slug must be a string',
    ]);
  });

  it('valida formato de slug, largo, UUID del padre y propiedades extra', () => {
    expect(
      errorsOf(() =>
        parseCreateCategory({
          name: 'x'.repeat(256),
          slug: 'Ropa Deportiva',
          parentId: 'no-uuid',
          extra: 1,
        }),
      ),
    ).toEqual([
      'property extra should not exist',
      'parentId must be a UUID',
      'name must be shorter than or equal to 255 characters',
      'slug must be lowercase alphanumeric with hyphens (e.g. ropa-deportiva)',
    ]);
  });
});

describe('parseUpdateCategory', () => {
  it('todo es opcional; no permite parentId', () => {
    expect(parseUpdateCategory({})).toEqual({ name: undefined, slug: undefined });
    expect(errorsOf(() => parseUpdateCategory({ parentId: PARENT }))).toEqual([
      'property parentId should not exist',
    ]);
  });

  it('valida el slug si viene', () => {
    expect(errorsOf(() => parseUpdateCategory({ slug: '' }))).toEqual([
      'slug must be lowercase alphanumeric with hyphens (e.g. ropa-deportiva)',
      'slug should not be empty',
    ]);
  });
});

describe('parseCategoryId', () => {
  it('equivale a ParseUUIDPipe', () => {
    expect(parseCategoryId(PARENT)).toBe(PARENT);
    expect(() => parseCategoryId('abc')).toThrow('Validation failed (uuid is expected)');
    expect(() => parseCategoryId(undefined)).toThrow('Validation failed (uuid is expected)');
  });
});
