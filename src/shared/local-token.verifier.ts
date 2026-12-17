import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { config } from './config';

/**
 * SOLO para desarrollo local (serverless-offline). En AWS el token lo valida
 * la Lambda authorizer (lambda-authorizer-v1) antes de invocar esta Lambda.
 */

const createVerifier = () =>
  CognitoJwtVerifier.create({
    userPoolId: config.cognitoUserPoolId,
    tokenUse: 'access',
    clientId: config.cognitoClientId,
  });

let verifier: ReturnType<typeof createVerifier> | undefined;

const optionalClaim = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

/** Mismos chequeos y mismos datos que entrega lambda-authorizer-v1. Lanza si no es válido. */
export const verifyLocalAccessToken = async (
  token: string,
): Promise<{ sub: string; userId: string | null; tenantId: string | null }> => {
  verifier ??= createVerifier();
  const payload = await verifier.verify(token);
  return {
    sub: payload.sub,
    userId: optionalClaim(payload.id),
    tenantId: optionalClaim(payload.tenantId),
  };
};
