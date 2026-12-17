import { TenantRequiredError, UnauthorizedError } from './errors';
import { getHeader, HttpEvent } from './http-event';
import { verifyLocalAccessToken } from './local-token.verifier';

/** Usuario autenticado, como el CognitoUser que arma CognitoJwtStrategy en Nest. */
export interface AuthenticatedUser {
  sub: string;
  /** Id del usuario en la base de datos; null si el token no trae el claim. */
  userId: string | null;
  /** null si el usuario aún no creó su tienda. */
  tenantId: string | null;
}

/** El authorizer manda los opcionales como '' (el contexto no admite null). */
const optional = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

/**
 * En AWS (REST API), lambda-authorizer-v1 ya validó el token y dejó
 * { sub, userId, tenantId } en event.requestContext.authorizer: aquí no se
 * vuelve a validar.
 *
 * En local (serverless-offline, IS_OFFLINE=true) no hay authorizer, así que
 * el token se valida aquí con las mismas reglas. Fuera de local, una petición
 * sin contexto del authorizer responde 401: nunca cae a esa validación.
 */
export const getAuthenticatedUser = async (event: HttpEvent): Promise<AuthenticatedUser> => {
  const context = 'httpMethod' in event ? event.requestContext?.authorizer : undefined;
  const sub = optional(context?.sub);
  if (sub) {
    return { sub, userId: optional(context?.userId), tenantId: optional(context?.tenantId) };
  }

  if (process.env.IS_OFFLINE === 'true') {
    const token = getHeader(event, 'authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (token) {
      try {
        return await verifyLocalAccessToken(token);
      } catch (error) {
        console.warn(
          `[local auth] Cognito JWT validation failed: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
  }

  throw new UnauthorizedError();
};

/** Tenant del usuario: todas las rutas de categorías lo requieren (403, código 24, si no tiene tienda). */
export const requireTenantId = async (event: HttpEvent): Promise<string> => {
  const { tenantId } = await getAuthenticatedUser(event);
  if (!tenantId) {
    throw new TenantRequiredError();
  }
  return tenantId;
};
