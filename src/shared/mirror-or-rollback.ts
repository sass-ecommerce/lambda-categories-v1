import { CategoryPersistenceError } from './errors';

/**
 * TEMPORAL (mientras exista la copia a Postgres). Ejecuta la copia; si falla,
 * revierte el cambio en DynamoDB para que nunca queden distintas y responde
 * 500 (código 25).
 */
export const mirrorOrRollback = async (
  operation: string,
  categoryId: string,
  mirror: () => Promise<void>,
  rollback: () => Promise<void>,
): Promise<void> => {
  try {
    await mirror();
  } catch (mirrorError) {
    console.error(`[${operation}] Postgres mirror failed, rolling back`, {
      categoryId,
      error: mirrorError instanceof Error ? mirrorError.message : mirrorError,
    });
    try {
      await rollback();
    } catch (rollbackError) {
      // DynamoDB y Postgres quedaron distintos: hay que reconciliar a mano.
      console.error(`[${operation}] ROLLBACK FAILED, stores are out of sync`, {
        categoryId,
        error: rollbackError instanceof Error ? rollbackError.message : rollbackError,
      });
    }
    throw new CategoryPersistenceError();
  }
};
