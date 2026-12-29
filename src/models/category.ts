/** Tipos del dominio, sin lógica. El formato de almacenamiento vive en data/. */

export type CategoryType = 'BASE' | 'CHILDREN';

/** Categoría de una tienda. Fuente de verdad: ctv-tbl-categories-write-<env>. */
export interface Category {
  tenantId: string;
  categoryId: string;
  /** null en las categorías BASE. */
  parentId: string | null;
  type: CategoryType;
  name: string;
  slug: string;
  /** ISO 8601. */
  createdAt: string;
  /** Solo existe después de la primera modificación. */
  updatedAt?: string;
  /** Borrado lógico: solo existe en las categorías borradas. */
  deletedAt?: string;
}

/** Forma de la entidad Category de Nest (TypeORM) en las respuestas. */
export interface CategoryResponse {
  id: string;
  tenantId: string;
  parentId: string | null;
  type: CategoryType;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string | null;
  deletedAt: string | null;
}

/** Forma de CategoryTreeDto de Nest (listados). */
export interface CategoryTreeResponse {
  id: string;
  name: string;
  slug: string;
  childrenCount: number;
}

/** Fila del listado de todos los niveles (GET /categories?all=true). */
export interface CategoryNodeResponse extends CategoryTreeResponse {
  /** null en las categorías BASE. */
  parentId: string | null;
}
