/** Categoría como la ve un comprador en la tienda pública (/store). */
export interface StoreCategory {
  categoryId: string;
  parentId: string | null;
  type: 'BASE' | 'CHILDREN';
  name: string;
  slug: string;
  productCount: number;
}
