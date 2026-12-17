/**
 * Detalle de un error de negocio. Se serializa como "path: message",
 * igual que el HttpExceptionFilter del backend Nest.
 */
export interface ApiErrorDetail {
  code: string;
  path: string[];
  message: string;
}

/**
 * Error de negocio con código propio y status HTTP. Equivale al ApiException
 * del backend Nest, para que los clientes reciban el mismo contrato.
 */
export class ApiError extends Error {
  constructor(
    public readonly code: number,
    message: string,
    public readonly errors: (ApiErrorDetail | string)[] | null = null,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
