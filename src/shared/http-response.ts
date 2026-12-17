import type { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { ApiError, ApiErrorDetail } from './api-error';

export type HttpResult = APIGatewayProxyStructuredResultV2;

export interface SuccessResponseBody<T> {
  code: number;
  message: string;
  data: T;
}

export interface ErrorResponseBody {
  code: number;
  message: string;
  errors: string[] | null;
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

const success = <T>(statusCode: number, message: string, data: T): HttpResult => ({
  statusCode,
  headers: JSON_HEADERS,
  body: JSON.stringify({ code: statusCode, message, data } satisfies SuccessResponseBody<T>),
});

/** 200 con la envoltura { code, message, data } del backend Nest. */
export const ok = <T>(message: string, data: T): HttpResult => success(200, message, data);

/** 201 con la envoltura { code, message, data } del backend Nest. */
export const created = <T>(message: string, data: T): HttpResult => success(201, message, data);

const formatErrors = (errors: (ApiErrorDetail | string)[] | null): string[] | null => {
  if (!errors || errors.length === 0) {
    return null;
  }
  return errors.map((error) =>
    typeof error === 'string' ? error : `${error.path.join('.')}: ${error.message}`,
  );
};

/**
 * Convierte cualquier error en la respuesta { code, message, errors } del
 * backend Nest y lo registra. Los errores inesperados no exponen su mensaje.
 */
export const toHttpError = (error: unknown, operation: string): HttpResult => {
  if (error instanceof ApiError) {
    if (error.statusCode >= 500) {
      console.error(`[${operation}] ${error.statusCode}`, error);
    } else {
      console.warn(`[${operation}] ${error.statusCode} ${error.message}`);
    }
    return {
      statusCode: error.statusCode,
      headers: JSON_HEADERS,
      body: JSON.stringify({
        code: error.code,
        message: error.message,
        errors: formatErrors(error.errors),
      } satisfies ErrorResponseBody),
    };
  }

  console.error(`[${operation}] 500`, error);
  return {
    statusCode: 500,
    headers: JSON_HEADERS,
    body: JSON.stringify({
      code: 500,
      message: 'Internal server error',
      errors: null,
    } satisfies ErrorResponseBody),
  };
};
