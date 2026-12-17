import { APIGatewayProxyEvent } from 'aws-lambda';
import { httpCategories } from '../../src/http-categories';
import * as service from '../../src/http-categories/categories.service';

jest.mock('../../src/http-categories/categories.service');
jest.mock('../../src/http-categories/local-token.verifier', () => ({
  verifyLocalAccessToken: jest.fn(),
}));

const svc = jest.mocked(service);
const ID = '3f1e2d4c-5b6a-4789-8abc-def012345678';
const AUTHORIZED = { sub: 'sub-1', userId: 'user-1', tenantId: 'tenant-1' };

const call = async (
  method: string,
  resource: string,
  options: { id?: string; body?: unknown; authorizer?: Record<string, string> | null } = {},
) => {
  const authorizer = options.authorizer === undefined ? AUTHORIZED : options.authorizer;
  const result = await httpCategories({
    httpMethod: method,
    resource,
    path: resource.replace('{id}', options.id ?? ''),
    headers: {},
    pathParameters: options.id ? { id: options.id } : null,
    body: options.body === undefined ? null : JSON.stringify(options.body),
    isBase64Encoded: false,
    requestContext: authorizer
      ? { authorizer: { principalId: authorizer.sub, ...authorizer } }
      : {},
  } as unknown as APIGatewayProxyEvent);
  return { status: result.statusCode, body: JSON.parse(result.body as string) };
};

beforeEach(() => {
  jest.resetAllMocks();
  delete process.env.IS_OFFLINE;
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

it('GET /categories', async () => {
  svc.listBaseCategories.mockResolvedValue([
    { id: ID, name: 'Ropa', slug: 'ropa', childrenCount: 1 },
  ]);

  await expect(call('GET', '/categories')).resolves.toEqual({
    status: 200,
    body: {
      code: 200,
      message: 'Categories retrieved successfully',
      data: [{ id: ID, name: 'Ropa', slug: 'ropa', childrenCount: 1 }],
    },
  });
  expect(svc.listBaseCategories).toHaveBeenCalledWith('tenant-1');
});

it('POST /categories responde 201', async () => {
  svc.createCategory.mockResolvedValue({ id: ID } as service.CategoryResponse);

  const { status, body } = await call('POST', '/categories', {
    body: { name: 'Ropa', slug: 'ropa' },
  });

  expect(status).toBe(201);
  expect(body).toEqual({ code: 201, message: 'Category created successfully', data: { id: ID } });
  expect(svc.createCategory).toHaveBeenCalledWith('tenant-1', {
    name: 'Ropa',
    slug: 'ropa',
    parentId: undefined,
  });
});

it('POST /categories con body inválido → 400 Validation failed', async () => {
  const { status, body } = await call('POST', '/categories', { body: { name: 'Ropa' } });

  expect(status).toBe(400);
  expect(body.message).toBe('Validation failed');
  expect(svc.createCategory).not.toHaveBeenCalled();
});

it('GET /categories/{id} lista las hijas', async () => {
  svc.listChildren.mockResolvedValue([]);
  const { status, body } = await call('GET', '/categories/{id}', { id: ID });
  expect(status).toBe(200);
  expect(body.message).toBe('Category retrieved successfully');
  expect(svc.listChildren).toHaveBeenCalledWith('tenant-1', ID);
});

it('PATCH /categories/{id}', async () => {
  svc.updateCategory.mockResolvedValue({ id: ID, name: 'Ropa' } as service.CategoryResponse);
  const { status, body } = await call('PATCH', '/categories/{id}', {
    id: ID,
    body: { name: 'Ropa' },
  });
  expect(status).toBe(200);
  expect(body.message).toBe('Category updated successfully');
});

it('DELETE /categories/{id} responde data null', async () => {
  const { status, body } = await call('DELETE', '/categories/{id}', { id: ID });
  expect(status).toBe(200);
  expect(body).toEqual({ code: 200, message: 'Category deleted successfully', data: null });
});

it(':id inválido → 400 como ParseUUIDPipe', async () => {
  const { status, body } = await call('DELETE', '/categories/{id}', { id: 'abc' });
  expect(status).toBe(400);
  expect(body).toEqual({
    code: 400,
    message: 'Validation failed (uuid is expected)',
    errors: null,
  });
});

it('sin contexto del authorizer → 401', async () => {
  const { status, body } = await call('GET', '/categories', { authorizer: null });
  expect(status).toBe(401);
  expect(body).toEqual({ code: 401, message: 'Invalid or expired token', errors: null });
});

it('usuario sin tienda → 403 código 24', async () => {
  const { status, body } = await call('GET', '/categories', {
    authorizer: { sub: 'sub-1', userId: 'user-1', tenantId: '' },
  });
  expect(status).toBe(403);
  expect(body.code).toBe(24);
  expect(svc.listBaseCategories).not.toHaveBeenCalled();
});

it('ruta desconocida → 404', async () => {
  const { status, body } = await call('PUT', '/categories');
  expect(status).toBe(404);
  expect(body.message).toBe('Cannot PUT /categories');
});
