import type { APIGatewayProxyEvent } from 'aws-lambda';
import { storeCategoriesReader } from '../../../src/data/store-categories.reader';
import { handler } from '../../../src/functions/list-store-categories';
import type { StoreCategory } from '../../../src/models/store-category';
import { parse, silenceConsole } from '../../support/mocks';

jest.mock('../../../src/data/store-categories.reader', () => ({
  storeCategoriesReader: { listByTenant: jest.fn() },
}));

const reader = jest.mocked(storeCategoriesReader);

const category = (name: string, productCount: number): StoreCategory => ({
  categoryId: name,
  parentId: null,
  type: 'BASE',
  name,
  slug: name,
  productCount,
});

/** Sin contexto de authorizer: la ruta es pública. */
const list = async (query: Record<string, string> | null) =>
  parse(
    await handler({
      httpMethod: 'GET',
      queryStringParameters: query,
      requestContext: {},
    } as unknown as APIGatewayProxyEvent),
  );

beforeEach(() => {
  jest.resetAllMocks();
  silenceConsole();
});

it('solo las que tienen productos, ordenadas por nombre en español', async () => {
  reader.listByTenant.mockResolvedValue([
    category('Zapatos', 2),
    category('Vacía', 0),
    category('Árboles', 1),
  ]);

  expect(await list({ tenantId: 't1' })).toEqual({
    status: 200,
    body: {
      code: 200,
      message: 'Categories retrieved successfully',
      data: { items: [category('Árboles', 1), category('Zapatos', 2)] },
    },
  });
  expect(reader.listByTenant).toHaveBeenCalledWith('t1');
});

it('sin tenantId → 400 sin consultar la tabla', async () => {
  const { status, body } = await list(null);
  expect(status).toBe(400);
  expect(body.errors).toEqual(['tenantId should not be empty']);
  expect(reader.listByTenant).not.toHaveBeenCalled();
});
