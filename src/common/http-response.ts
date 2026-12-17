import { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { ApiError, ApiErrorDetail } from './api-error';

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

export const successResponse = <T>(
  statusCode: number,
  message: string,
  data: T,
): APIGatewayProxyStructuredResultV2 => ({
  statusCode,
  headers: JSON_HEADERS,
  body: JSON.stringify({ code: statusCode, message, data } satisfies SuccessResponseBody<T>),
});

const formatErrors = (errors: (ApiErrorDetail | string)[] | null): string[] | null => {
  if (!errors || errors.length === 0) {
    return null;
  }

  return errors.map((error) =>
    typeof error === 'string' ? error : `${error.path.join('.')}: ${error.message}`,
  );
};

/**
 * Convierte cualquier error en la respuesta { code, message, errors } que
 * devuelve el backend Nest. Los errores inesperados no exponen su mensaje.
 */
export const errorResponse = (error: unknown): APIGatewayProxyStructuredResultV2 => {
  if (error instanceof ApiError) {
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
