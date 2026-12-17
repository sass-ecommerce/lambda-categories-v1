const requireEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

/** Se lee al cargar el módulo: si falta una variable, la Lambda falla en el cold start. */
export const categoriesConfig = {
  region: process.env.REGION ?? process.env.AWS_REGION ?? 'us-east-1',
  /** ctv-tbl-categories-write-<env>. */
  tableName: requireEnv('DYNAMODB_TABLE_CATEGORIES_WRITE'),
  /**
   * SecureString con la URL de Postgres (/<env>/ctv/database/postgres-url).
   * TEMPORAL: solo para la copia que necesita Nest products hasta su migración.
   */
  postgresUrlParameter: requireEnv('POSTGRES_URL_PARAMETER'),
};
