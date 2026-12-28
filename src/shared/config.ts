const requireEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

/**
 * Variables de entorno. Cada función recibe solo las que usa (Terraform), por
 * eso se leen al acceder y no al importar el módulo.
 */
export const config = {
  region: process.env.REGION ?? process.env.AWS_REGION ?? 'us-east-1',
  /** ctv-tbl-categories-write-<env>. */
  get categoriesTable(): string {
    return requireEnv('DYNAMODB_TABLE_CATEGORIES_WRITE');
  },
  /** ctv-tbl-categories-read-<env> (la llena lambda-event-rule-v1; solo lectura, para /store). */
  get categoriesReadTable(): string {
    return requireEnv('DYNAMODB_TABLE_CATEGORIES_READ');
  },
  get eventBusArn(): string {
    return requireEnv('EVENT_BUS_ARN');
  },
  /** Solo en local (serverless-offline): en AWS el token lo valida lambda-authorizer-v1. */
  get cognitoUserPoolId(): string {
    return requireEnv('COGNITO_USER_POOL_ID');
  },
  get cognitoClientId(): string {
    return requireEnv('COGNITO_CLIENT_ID');
  },
};
