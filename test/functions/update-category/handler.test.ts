import {
  categoriesRepo,
  CategoryConflictError,
  SlugTakenError,
} from '../../../src/data/categories.repository';
import { categoriesMirror } from '../../../src/data/postgres.mirror';
import { handler } from '../../../src/functions/update-category';
import { category, httpEvent, ID, parse, silenceConsole, TENANT } from '../../support/mocks';

jest.mock('../../../src/data/categories.repository', () =>
  require('../../support/mocks').repositoryModule(),
);
jest.mock('../../../src/data/postgres.mirror', () => require('../../support/mocks').mirrorModule());

const repo = jest.mocked(categoriesRepo);
const mirror = jest.mocked(categoriesMirror);

beforeEach(() => {
  jest.resetAllMocks();
  silenceConsole();
  repo.findById.mockResolvedValue(category());
});

const update = async (body: unknown, id = ID) => parse(await handler(httpEvent({ id, body })));

it('cambia el nombre, lo copia a Postgres y responde 200', async () => {
  const { status, body } = await update({ name: 'Ropa mujer' });

  expect(status).toBe(200);
  expect(body.message).toBe('Category updated successfully');
  expect(body.data).toMatchObject({
    id: ID,
    name: 'Ropa mujer',
    slug: 'ropa',
    updatedAt: expect.any(String),
  });
  expect(repo.findById).toHaveBeenCalledWith(TENANT, ID);
  const [current, next] = repo.update.mock.calls[0];
  expect(current).toEqual(category());
  expect(next).toMatchObject({ name: 'Ropa mujer', slug: 'ropa' });
  expect(mirror.update).toHaveBeenCalledWith(next);
});

it('body inválido → 400', async () => {
  expect(await update({ name: '', color: 'rojo' })).toEqual({
    status: 400,
    body: {
      code: 400,
      message: 'Validation failed',
      errors: ['property color should not exist', 'name should not be empty'],
    },
  });
  expect(repo.update).not.toHaveBeenCalled();
});

it('primero valida el UUID y luego el body, como Nest', async () => {
  const { body } = await update({ color: 'rojo' }, 'abc');
  expect(body.message).toBe('Validation failed (uuid is expected)');
});

it.each([null, category({ deletedAt: '2026-02-01T00:00:00.000Z' })])(
  'categoría inexistente o borrada → 404 código 20',
  async (found) => {
    repo.findById.mockResolvedValue(found);
    expect(await update({ name: 'X' })).toEqual({
      status: 404,
      body: { code: 20, message: `Category '${ID}' not found`, errors: null },
    });
  },
);

it('slug ya usado → 409 código 21', async () => {
  repo.update.mockRejectedValue(new SlugTakenError('calzado'));
  expect((await update({ slug: 'calzado' })).body.code).toBe(21);
});

it('borrada o cambiada entre la lectura y la escritura → 404', async () => {
  repo.update.mockRejectedValue(new CategoryConflictError(ID));
  expect((await update({ name: 'X' })).status).toBe(404);
});

it('si falla la copia a Postgres, restaura la versión anterior y responde 500 código 25', async () => {
  mirror.update.mockRejectedValue(new Error('timeout'));

  const { status, body } = await update({ slug: 'ropa-mujer' });

  expect(status).toBe(500);
  expect(body.code).toBe(25);
  const [current, next] = repo.update.mock.calls[0];
  expect(repo.update).toHaveBeenLastCalledWith(next, current);
});
