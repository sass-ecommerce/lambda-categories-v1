import {
  APIGatewayProxyEvent,
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';
import { errorResponse, successResponse } from '../common';
import { getAuthenticatedUser } from './authenticated-user';
import { InvalidJsonBodyError, RouteNotFoundError, TenantRequiredError } from './categories.errors';
import * as categoriesService from './categories.service';
import { parseCategoryId, parseCreateCategory, parseUpdateCategory } from './categories.validation';

/** REST API (v1) en AWS; HTTP API (v2) con serverless-offline en local. */
export type CategoriesEvent = APIGatewayProxyEvent | APIGatewayProxyEventV2;
type CategoriesResult = APIGatewayProxyStructuredResultV2;
type RouteHandler = (event: CategoriesEvent, tenantId: string) => Promise<CategoriesResult>;

const getRoute = (event: CategoriesEvent): { method: string; path: string } => {
  if ('httpMethod' in event) {
    return { method: event.httpMethod, path: event.resource };
  }
  const [method, path] = event.routeKey.split(' ');
  return { method, path };
};

const getBody = (event: CategoriesEvent): unknown => {
  if (!event.body) {
    return {};
  }
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;
  try {
    return JSON.parse(raw);
  } catch {
    throw new InvalidJsonBodyError();
  }
};

const getId = (event: CategoriesEvent): string => parseCategoryId(event.pathParameters?.id);

// Mismas rutas y respuestas que backend-chapa-tu-venta/src/categories/categories.controller.ts.
// Todas requieren usuario autenticado con tienda.
const routes: Record<string, RouteHandler> = {
  'GET /categories': async (_event, tenantId) =>
    successResponse(
      200,
      'Categories retrieved successfully',
      await categoriesService.listBaseCategories(tenantId),
    ),

  'POST /categories': async (event, tenantId) => {
    const input = parseCreateCategory(getBody(event));
    const category = await categoriesService.createCategory(tenantId, input);
    return successResponse(201, 'Category created successfully', category);
  },

  'GET /categories/{id}': async (event, tenantId) =>
    successResponse(
      200,
      'Category retrieved successfully',
      await categoriesService.listChildren(tenantId, getId(event)),
    ),

  'PATCH /categories/{id}': async (event, tenantId) => {
    // Como Nest: primero ParseUUIDPipe y luego el body.
    const id = getId(event);
    const input = parseUpdateCategory(getBody(event));
    const category = await categoriesService.updateCategory(tenantId, id, input);
    return successResponse(200, 'Category updated successfully', category);
  },

  'DELETE /categories/{id}': async (event, tenantId) => {
    await categoriesService.deleteCategory(tenantId, getId(event));
    return successResponse(200, 'Category deleted successfully', null);
  },
};

export const httpCategories = async (event: CategoriesEvent): Promise<CategoriesResult> => {
  const { method, path } = getRoute(event);

  try {
    const handler = routes[`${method} ${path}`];
    if (!handler) {
      throw new RouteNotFoundError(method, path);
    }
    const user = await getAuthenticatedUser(event);
    if (!user.tenantId) {
      throw new TenantRequiredError();
    }
    return await handler(event, user.tenantId);
  } catch (error) {
    const response = errorResponse(error);
    const logMessage = `${method} ${path} - Status: ${response.statusCode}`;
    if ((response.statusCode ?? 500) >= 500) {
      console.error(logMessage, error);
    } else {
      console.warn(logMessage);
    }
    return response;
  }
};
