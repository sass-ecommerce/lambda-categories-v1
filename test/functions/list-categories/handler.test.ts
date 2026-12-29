import { categoriesRepo } from '../../../src/data/categories.repository';
import { handler } from '../../../src/functions/list-categories';
import {
  category,
  httpEvent,
  ID,
  NO_TENANT,
  OTHER_ID,
  parse,
  silenceConsole,
  TENANT,
} from '../../support/mocks';

jest.mock('../../../src/data/categories.repository', () =>
  require('../../support/mocks').repositoryModule(),
);

const repo = jest.mocked(categoriesRepo);

beforeEach(() => {
  jest.resetAllMocks();
  silenceConsole();
});

it('devuelve las BASE activas por fecha de creación con childrenCount', async () => {
  repo.listByTenant.mockResolvedValue([
    category({
      categoryId: OTHER_ID,
      name: 'Calzado',
      slug: 'calzado',
      createdAt: '2026-03-01T00:00:00.000Z',
    }),
    category(),
    category({ categoryId: 'c1', parentId: ID, type: 'CHILDREN', slug: 'polos' }),
    category({
      categoryId: 'c2',
      parentId: ID,
      type: 'CHILDREN',
      slug: 'x',
      deletedAt: '2026-02-01T00:00:00.000Z',
    }),
    category({ categoryId: 'old', slug: 'old', deletedAt: '2026-02-01T00:00:00.000Z' }),
  ]);

  await expect(parse(await handler(httpEvent()))).toEqual({
    status: 200,
    body: {
      code: 200,
      message: 'Categories retrieved successfully',
      data: [
        { id: ID, name: 'Ropa', slug: 'ropa', childrenCount: 1 },
        { id: OTHER_ID, name: 'Calzado', slug: 'calzado', childrenCount: 0 },
      ],
    },
  });
  expect(repo.listByTenant).toHaveBeenCalledWith(TENANT);
});

it('con all=true devuelve las activas de todos los niveles con su parentId', async () => {
  repo.listByTenant.mockResolvedValue([
    category({
      categoryId: 'c2',
      parentId: 'c1',
      type: 'CHILDREN',
      name: 'Manga larga',
      slug: 'manga-larga',
      createdAt: '2026-03-01T00:00:00.000Z',
    }),
    category({
      categoryId: 'c1',
      parentId: ID,
      type: 'CHILDREN',
      name: 'Polos',
      slug: 'polos',
      createdAt: '2026-02-01T00:00:00.000Z',
    }),
    category(),
    category({ categoryId: 'old', slug: 'old', deletedAt: '2026-02-01T00:00:00.000Z' }),
  ]);

  const { body } = parse(await handler(httpEvent({ query: { all: 'true' } })));
  expect(body.data).toEqual([
    { id: ID, parentId: null, name: 'Ropa', slug: 'ropa', childrenCount: 1 },
    { id: 'c1', parentId: ID, name: 'Polos', slug: 'polos', childrenCount: 1 },
    { id: 'c2', parentId: 'c1', name: 'Manga larga', slug: 'manga-larga', childrenCount: 0 },
  ]);
});

it('otro valor de all se ignora', async () => {
  repo.listByTenant.mockResolvedValue([category({ parentId: OTHER_ID, type: 'CHILDREN' })]);
  const { body } = parse(await handler(httpEvent({ query: { all: 'false' } })));
  expect(body.data).toEqual([]);
});

it('sin contexto del authorizer → 401', async () => {
  expect(parse(await handler(httpEvent({ authorizer: null })))).toEqual({
    status: 401,
    body: { code: 401, message: 'Invalid or expired token', errors: null },
  });
  expect(repo.listByTenant).not.toHaveBeenCalled();
});

it('usuario sin tienda → 403 código 24', async () => {
  const { status, body } = parse(await handler(httpEvent({ authorizer: NO_TENANT })));
  expect(status).toBe(403);
  expect(body.code).toBe(24);
});

it('error inesperado → 500 sin detalles', async () => {
  repo.listByTenant.mockRejectedValue(new Error('throttled'));
  expect(parse(await handler(httpEvent()))).toEqual({
    status: 500,
    body: { code: 500, message: 'Internal server error', errors: null },
  });
});
