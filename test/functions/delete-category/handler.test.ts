import { categoriesRepo, CategoryConflictError } from '../../../src/data/categories.repository';
import { categoriesMirror } from '../../../src/data/postgres.mirror';
import { handler } from '../../../src/functions/delete-category';
import { category, httpEvent, ID, OTHER_ID, parse, silenceConsole } from '../../support/mocks';

jest.mock('../../../src/data/categories.repository', () =>
  require('../../support/mocks').repositoryModule(),
);
jest.mock('../../../src/data/postgres.mirror', () => require('../../support/mocks').mirrorModule());

const repo = jest.mocked(categoriesRepo);
const mirror = jest.mocked(categoriesMirror);

beforeEach(() => {
  jest.resetAllMocks();
  silenceConsole();
});

const remove = async (id = ID) => parse(await handler(httpEvent({ id })));

it('borrado lógico, copia a Postgres y data null', async () => {
  const current = category();
  repo.listByTenant.mockResolvedValue([
    current,
    // Una subcategoría ya borrada no impide borrar.
    category({
      categoryId: OTHER_ID,
      parentId: ID,
      type: 'CHILDREN',
      slug: 'x',
      deletedAt: '2026-01-02T00:00:00.000Z',
    }),
  ]);

  expect(await remove()).toEqual({
    status: 200,
    body: { code: 200, message: 'Category deleted successfully', data: null },
  });
  const [deleted, deletedAt] = repo.softDelete.mock.calls[0];
  expect(deleted).toEqual(current);
  expect(mirror.softDelete).toHaveBeenCalledWith({ ...current, deletedAt, updatedAt: deletedAt });
});

it('con subcategorías activas → 409 código 23', async () => {
  repo.listByTenant.mockResolvedValue([
    category(),
    category({ categoryId: OTHER_ID, parentId: ID, type: 'CHILDREN', slug: 'polos' }),
  ]);
  const { status, body } = await remove();
  expect(status).toBe(409);
  expect(body.code).toBe(23);
  expect(repo.softDelete).not.toHaveBeenCalled();
});

it('inexistente → 404 código 20', async () => {
  repo.listByTenant.mockResolvedValue([]);
  expect((await remove()).body.code).toBe(20);
});

it('borrada entre la lectura y la escritura → 404', async () => {
  repo.listByTenant.mockResolvedValue([category()]);
  repo.softDelete.mockRejectedValue(new CategoryConflictError(ID));
  expect((await remove()).status).toBe(404);
});

it('id que no es UUID → 400', async () => {
  expect((await remove('abc')).status).toBe(400);
  expect(repo.listByTenant).not.toHaveBeenCalled();
});

it('si falla la copia a Postgres, restaura la categoría y responde 500 código 25', async () => {
  const current = category();
  repo.listByTenant.mockResolvedValue([current]);
  mirror.softDelete.mockRejectedValue(new Error('timeout'));

  const { status, body } = await remove();

  expect(status).toBe(500);
  expect(body.code).toBe(25);
  expect(repo.undoSoftDelete).toHaveBeenCalledWith(current);
});
