import * as repository from '../../src/http-categories/categories.repository';
import { ConditionFailedError } from '../../src/http-categories/categories.repository';
import * as postgres from '../../src/http-categories/postgres.mirror';
import * as service from '../../src/http-categories/categories.service';
import { CategoryItem, categorySk } from '../../src/shared/category.model';

jest.mock('../../src/http-categories/categories.repository', () => {
  const actual = jest.requireActual('../../src/http-categories/categories.repository');
  return {
    ConditionFailedError: actual.ConditionFailedError,
    CREATE_INDEX: actual.CREATE_INDEX,
    UPDATE_INDEX: actual.UPDATE_INDEX,
    listTenantCategories: jest.fn(),
    getCategory: jest.fn(),
    insertCategory: jest.fn(),
    updateCategory: jest.fn(),
    softDeleteCategory: jest.fn(),
    removeInsertedCategory: jest.fn(),
    restoreDeletedCategory: jest.fn(),
  };
});
jest.mock('../../src/http-categories/postgres.mirror', () => ({
  mirrorInsert: jest.fn(),
  mirrorUpdate: jest.fn(),
  mirrorSoftDelete: jest.fn(),
}));

const repo = jest.mocked(repository);
const pg = jest.mocked(postgres);

const TENANT = 'tenant-1';

const item = (id: string, overrides: Partial<CategoryItem> = {}): CategoryItem => ({
  tenantId: TENANT,
  sk: categorySk(id),
  entity: 'CATEGORY',
  categoryId: id,
  parentId: null,
  type: 'BASE',
  name: id,
  slug: id,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('listados', () => {
  const categories = [
    item('ropa', { createdAt: '2026-01-02T00:00:00.000Z' }),
    item('calzado', { createdAt: '2026-01-01T00:00:00.000Z' }),
    item('polos', { parentId: 'ropa', type: 'CHILDREN' }),
    item('casacas', { parentId: 'ropa', type: 'CHILDREN' }),
    item('borrada', { parentId: 'ropa', type: 'CHILDREN', deletedAt: '2026-02-01T00:00:00.000Z' }),
    item('vieja', { deletedAt: '2026-02-01T00:00:00.000Z' }),
  ];

  it('GET /categories: BASE activas por fecha de creación con childrenCount activos', async () => {
    repo.listTenantCategories.mockResolvedValue(categories);

    await expect(service.listBaseCategories(TENANT)).resolves.toEqual([
      { id: 'calzado', name: 'calzado', slug: 'calzado', childrenCount: 0 },
      { id: 'ropa', name: 'ropa', slug: 'ropa', childrenCount: 2 },
    ]);
  });

  it('GET /categories/:id: subcategorías activas; [] si no existe (como Nest)', async () => {
    repo.listTenantCategories.mockResolvedValue(categories);

    const children = await service.listChildren(TENANT, 'ropa');
    expect(children.map((c) => c.id).sort()).toEqual(['casacas', 'polos']);
    await expect(service.listChildren(TENANT, 'no-existe')).resolves.toEqual([]);
  });
});

describe('createCategory', () => {
  it('escribe en DynamoDB, copia a Postgres y responde con la forma de la entidad de Nest', async () => {
    const result = await service.createCategory(TENANT, {
      name: 'Polos',
      slug: 'polos',
      parentId: 'ropa',
    });

    const written = repo.insertCategory.mock.calls[0][0];
    expect(written).toMatchObject({
      tenantId: TENANT,
      entity: 'CATEGORY',
      parentId: 'ropa',
      type: 'CHILDREN',
      name: 'Polos',
      slug: 'polos',
    });
    expect(written.sk).toBe(categorySk(written.categoryId));
    expect(pg.mirrorInsert).toHaveBeenCalledWith(written);
    expect(result).toEqual({
      id: written.categoryId,
      tenantId: TENANT,
      parentId: 'ropa',
      type: 'CHILDREN',
      name: 'Polos',
      slug: 'polos',
      createdAt: written.createdAt,
      updatedAt: null,
      deletedAt: null,
    });
  });

  it('sin padre es BASE', async () => {
    const result = await service.createCategory(TENANT, { name: 'Ropa', slug: 'ropa' });
    expect(result).toMatchObject({ type: 'BASE', parentId: null });
  });

  it('slug repetido → 409 código 21; padre inexistente → 422 código 22', async () => {
    repo.insertCategory.mockRejectedValueOnce(new ConditionFailedError([1]));
    await expect(service.createCategory(TENANT, { name: 'R', slug: 'ropa' })).rejects.toMatchObject(
      { code: 21, statusCode: 409 },
    );

    repo.insertCategory.mockRejectedValueOnce(new ConditionFailedError([2]));
    await expect(
      service.createCategory(TENANT, { name: 'P', slug: 'p', parentId: 'x' }),
    ).rejects.toMatchObject({ code: 22, statusCode: 422 });
    expect(pg.mirrorInsert).not.toHaveBeenCalled();
  });

  it('si falla Postgres, revierte el alta en DynamoDB y responde 500 código 25', async () => {
    pg.mirrorInsert.mockRejectedValue(new Error('connection refused'));

    await expect(service.createCategory(TENANT, { name: 'R', slug: 'ropa' })).rejects.toMatchObject(
      { code: 25, statusCode: 500 },
    );
    expect(repo.removeInsertedCategory).toHaveBeenCalledWith(repo.insertCategory.mock.calls[0][0]);
  });
});

describe('updateCategory', () => {
  it('cambia nombre y slug, marca updatedAt y copia a Postgres', async () => {
    repo.getCategory.mockResolvedValue(item('ropa'));

    const result = await service.updateCategory(TENANT, 'ropa', { slug: 'ropa-mujer' });

    const [current, next] = repo.updateCategory.mock.calls[0];
    expect(current.slug).toBe('ropa');
    expect(next).toMatchObject({ name: 'ropa', slug: 'ropa-mujer' });
    expect(next.updatedAt).toEqual(expect.any(String));
    expect(pg.mirrorUpdate).toHaveBeenCalledWith(next);
    expect(result).toMatchObject({ id: 'ropa', slug: 'ropa-mujer', updatedAt: next.updatedAt });
  });

  it('inexistente o borrada → 404 código 20', async () => {
    repo.getCategory.mockResolvedValueOnce(undefined);
    await expect(service.updateCategory(TENANT, 'x', { name: 'X' })).rejects.toMatchObject({
      code: 20,
      statusCode: 404,
    });
    repo.getCategory.mockResolvedValueOnce(item('x', { deletedAt: '2026-02-01T00:00:00.000Z' }));
    await expect(service.updateCategory(TENANT, 'x', { name: 'X' })).rejects.toMatchObject({
      code: 20,
    });
  });

  it('slug nuevo ya reservado → 409 código 21', async () => {
    repo.getCategory.mockResolvedValue(item('ropa'));
    repo.updateCategory.mockRejectedValue(new ConditionFailedError([2]));

    await expect(service.updateCategory(TENANT, 'ropa', { slug: 'calzado' })).rejects.toMatchObject(
      { code: 21 },
    );
  });

  it('si falla Postgres, vuelve a la versión anterior en DynamoDB', async () => {
    const current = item('ropa');
    repo.getCategory.mockResolvedValue(current);
    pg.mirrorUpdate.mockRejectedValue(new Error('timeout'));

    await expect(service.updateCategory(TENANT, 'ropa', { name: 'Ropa' })).rejects.toMatchObject({
      code: 25,
    });
    const [, next] = repo.updateCategory.mock.calls[0];
    expect(repo.updateCategory).toHaveBeenLastCalledWith(next, current);
  });
});

describe('deleteCategory', () => {
  it('borrado lógico y copia a Postgres', async () => {
    const ropa = item('ropa');
    repo.listTenantCategories.mockResolvedValue([ropa]);

    await service.deleteCategory(TENANT, 'ropa');

    const [current, deletedAt] = repo.softDeleteCategory.mock.calls[0];
    expect(current).toBe(ropa);
    expect(pg.mirrorSoftDelete).toHaveBeenCalledWith({
      ...ropa,
      deletedAt,
      updatedAt: deletedAt,
    });
  });

  it('con subcategorías activas → 409 código 23; las borradas no cuentan', async () => {
    repo.listTenantCategories.mockResolvedValue([
      item('ropa'),
      item('polos', { parentId: 'ropa', type: 'CHILDREN' }),
    ]);
    await expect(service.deleteCategory(TENANT, 'ropa')).rejects.toMatchObject({
      code: 23,
      statusCode: 409,
    });

    repo.listTenantCategories.mockResolvedValue([
      item('ropa'),
      item('polos', { parentId: 'ropa', type: 'CHILDREN', deletedAt: '2026-02-01T00:00:00.000Z' }),
    ]);
    await expect(service.deleteCategory(TENANT, 'ropa')).resolves.toBeUndefined();
  });

  it('inexistente → 404 código 20', async () => {
    repo.listTenantCategories.mockResolvedValue([]);
    await expect(service.deleteCategory(TENANT, 'x')).rejects.toMatchObject({ code: 20 });
  });

  it('si falla Postgres, restaura la categoría en DynamoDB', async () => {
    const ropa = item('ropa');
    repo.listTenantCategories.mockResolvedValue([ropa]);
    pg.mirrorSoftDelete.mockRejectedValue(new Error('timeout'));

    await expect(service.deleteCategory(TENANT, 'ropa')).rejects.toMatchObject({ code: 25 });
    expect(repo.restoreDeletedCategory).toHaveBeenCalledWith(ropa);
  });
});
