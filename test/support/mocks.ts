import type { APIGatewayProxyEvent, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import type { Category } from '../../src/models/category';

export const TENANT = 'tenant-1';
export const ID = '3f1e2d4c-5b6a-4789-8abc-def012345678';
export const OTHER_ID = '7a2b3c4d-1e2f-4a5b-9c8d-0e1f2a3b4c5d';

/** Módulos de data/ para jest.mock: el repositorio y la copia a Postgres sin AWS ni red. */
export const repositoryModule = () => ({
  ...jest.requireActual('../../src/data/categories.repository'),
  categoriesRepo: {
    listByTenant: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    softDelete: jest.fn(),
    undoCreate: jest.fn(),
    undoSoftDelete: jest.fn(),
  },
});

export const mirrorModule = () => ({
  categoriesMirror: { insert: jest.fn(), update: jest.fn(), softDelete: jest.fn() },
});

export const category = (overrides: Partial<Category> = {}): Category => ({
  tenantId: TENANT,
  categoryId: ID,
  parentId: null,
  type: 'BASE',
  name: 'Ropa',
  slug: 'ropa',
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

interface EventOptions {
  id?: string;
  body?: unknown;
  rawBody?: string;
  /** null = sin contexto del authorizer. */
  authorizer?: Record<string, string> | null;
}

/** Evento de API Gateway REST (v1) como lo entrega AWS después del authorizer. */
export const httpEvent = ({ id, body, rawBody, authorizer }: EventOptions = {}) =>
  ({
    httpMethod: 'GET',
    resource: '/categories',
    path: '/categories',
    headers: {},
    pathParameters: id === undefined ? null : { id },
    body: rawBody ?? (body === undefined ? null : JSON.stringify(body)),
    isBase64Encoded: false,
    requestContext:
      authorizer === null
        ? {}
        : {
            authorizer: authorizer ?? {
              principalId: 'sub-1',
              sub: 'sub-1',
              userId: 'user-1',
              tenantId: TENANT,
            },
          },
  }) as unknown as APIGatewayProxyEvent;

export const NO_TENANT = { sub: 'sub-1', userId: 'user-1', tenantId: '' };

export const parse = (result: APIGatewayProxyStructuredResultV2) => ({
  status: result.statusCode,
  body: JSON.parse(result.body as string),
});

export const silenceConsole = () => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
};
