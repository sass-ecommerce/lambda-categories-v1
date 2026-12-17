import type { APIGatewayProxyEvent, APIGatewayProxyEventV2 } from 'aws-lambda';
import { InvalidJsonBodyError, InvalidUuidError } from './errors';

// Formato UUID (8-4-4-4-12 hexadecimal), como isUUID de class-validator.
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** REST API (v1) en AWS; HTTP API (v2) con serverless-offline en local. */
export type HttpEvent = APIGatewayProxyEvent | APIGatewayProxyEventV2;

/** Body JSON de la petición; {} si viene vacío. */
export const getJsonBody = (event: HttpEvent): unknown => {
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

export const getHeader = (event: HttpEvent, name: string): string | undefined =>
  Object.entries(event.headers ?? {}).find(([key]) => key.toLowerCase() === name)?.[1] ?? undefined;

/** Parámetro :id de la ruta; equivale a ParseUUIDPipe de Nest. Está aquí (y no en validation.ts) para no sumar zod al bundle de las funciones que solo leen el id. */
export const getCategoryId = (event: HttpEvent): string => {
  const id = event.pathParameters?.id;
  if (!id || !UUID_PATTERN.test(id)) {
    throw new InvalidUuidError();
  }
  return id;
};
