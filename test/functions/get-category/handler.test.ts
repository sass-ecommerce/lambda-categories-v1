import { categoriesRepo } from '../../../src/data/categories.repository';
import { handler } from '../../../src/functions/get-category';
import { category, httpEvent, ID, OTHER_ID, parse, silenceConsole } from '../../support/mocks';

jest.mock('../../../src/data/categories.repository', () =>
  require('../../support/mocks').repositoryModule(),
);

const repo = jest.mocked(categoriesRepo);

beforeEach(() => {
  jest.resetAllMocks();
  silenceConsole();
});

it('devuelve las subcategorías activas de la categoría', async () => {
  repo.listByTenant.mockResolvedValue([
    category(),
    category({
      categoryId: 'b',
      parentId: ID,
      type: 'CHILDREN',
      slug: 'b',
      createdAt: '2026-02-02T00:00:00.000Z',
    }),
    category({
      categoryId: 'a',
      parentId: ID,
      type: 'CHILDREN',
      slug: 'a',
      createdAt: '2026-02-01T00:00:00.000Z',
    }),
    category({ categoryId: 'a1', parentId: 'a', type: 'CHILDREN', slug: 'a1' }),
  ]);

  const { status, body } = parse(await handler(httpEvent({ id: ID })));

  expect(status).toBe(200);
  expect(body.message).toBe('Category retrieved successfully');
  expect(body.data.map((c: { id: string }) => c.id)).toEqual(['a', 'b']);
  expect(body.data[0].childrenCount).toBe(1);
});

it('id inexistente → lista vacía, como Nest', async () => {
  repo.listByTenant.mockResolvedValue([category()]);
  expect(parse(await handler(httpEvent({ id: OTHER_ID }))).body.data).toEqual([]);
});

it('id que no es UUID → 400 como ParseUUIDPipe', async () => {
  expect(parse(await handler(httpEvent({ id: 'abc' })))).toEqual({
    status: 400,
    body: { code: 400, message: 'Validation failed (uuid is expected)', errors: null },
  });
  expect(repo.listByTenant).not.toHaveBeenCalled();
});
