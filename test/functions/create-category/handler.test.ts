import {
  categoriesRepo,
  ParentNotFoundError,
  SlugTakenError,
} from '../../../src/data/categories.repository';
import { categoriesMirror } from '../../../src/data/postgres.mirror';
import { handler } from '../../../src/functions/create-category';
import { httpEvent, ID, parse, silenceConsole, TENANT } from '../../support/mocks';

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

const create = async (body: unknown) => parse(await handler(httpEvent({ body })));

it('crea una categoría BASE, la copia a Postgres y responde 201', async () => {
  const { status, body } = await create({ name: 'Ropa', slug: 'ropa' });

  expect(status).toBe(201);
  expect(body.message).toBe('Category created successfully');
  expect(body.data).toEqual({
    id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    tenantId: TENANT,
    parentId: null,
    type: 'BASE',
    name: 'Ropa',
    slug: 'ropa',
    createdAt: expect.any(String),
    updatedAt: null,
    deletedAt: null,
  });
  const saved = repo.create.mock.calls[0][0];
  expect(saved.categoryId).toBe(body.data.id);
  expect(mirror.insert).toHaveBeenCalledWith(saved);
});

it('con parentId crea una subcategoría', async () => {
  const { body } = await create({ parentId: ID, name: 'Polos', slug: 'polos' });
  expect(body.data).toMatchObject({ parentId: ID, type: 'CHILDREN' });
});

it.each([
  [
    { name: 'Ropa', slug: 'Ropa X', extra: 1 },
    [
      'property extra should not exist',
      'slug must be lowercase alphanumeric with hyphens (e.g. ropa-deportiva)',
    ],
  ],
  [{}, ['name should not be empty', 'slug should not be empty']],
  [
    { name: 123, slug: '' },
    [
      'name must be a string',
      'slug should not be empty',
      'slug must be lowercase alphanumeric with hyphens (e.g. ropa-deportiva)',
    ],
  ],
  [
    { name: 'x'.repeat(256), slug: 'ropa', parentId: 'abc' },
    ['parentId must be a UUID', 'name must be shorter than or equal to 255 characters'],
  ],
])('body inválido %j → 400 con los mensajes de class-validator', async (input, errors) => {
  expect(await create(input)).toEqual({
    status: 400,
    body: { code: 400, message: 'Validation failed', errors },
  });
  expect(repo.create).not.toHaveBeenCalled();
});

it('JSON inválido → 400', async () => {
  const { status, body } = parse(await handler(httpEvent({ rawBody: '{nope' })));
  expect(status).toBe(400);
  expect(body.message).toBe('Invalid JSON body');
});

it('slug ya usado → 409 código 21', async () => {
  repo.create.mockRejectedValue(new SlugTakenError('ropa'));
  expect(await create({ name: 'Ropa', slug: 'ropa' })).toEqual({
    status: 409,
    body: { code: 21, message: "Slug 'ropa' already exists in this tenant", errors: null },
  });
  expect(mirror.insert).not.toHaveBeenCalled();
});

it('padre inexistente → 422 código 22', async () => {
  repo.create.mockRejectedValue(new ParentNotFoundError(ID));
  const { status, body } = await create({ parentId: ID, name: 'Polos', slug: 'polos' });
  expect(status).toBe(422);
  expect(body.code).toBe(22);
});

it('si falla la copia a Postgres, deshace el alta y responde 500 código 25', async () => {
  mirror.insert.mockRejectedValue(new Error('connection refused'));

  const { status, body } = await create({ name: 'Ropa', slug: 'ropa' });

  expect(status).toBe(500);
  expect(body.code).toBe(25);
  expect(repo.undoCreate).toHaveBeenCalledWith(repo.create.mock.calls[0][0]);
});
