import type { CustomSectionProductsContent, Product } from '@/lib/types';
export type Collection = Omit<CustomSectionProductsContent, 'source'> & {
  source?: CustomSectionProductsContent['source'] | 'manual' | 'offers';
  product_ids?: string[];
};

// Las filas ya vienen filtradas por empresa, canal, disponibilidad y publicación.
// No consultar un SKU directamente: la sección sólo intersecta el catálogo visible.
export function collectionRows(
  products: Product[],
  content: Collection,
  promoForProduct: (product: Product) => unknown,
) {
  if (content.source === 'offers') return products.filter((p) => promoForProduct(p) != null);
  if (content.source !== 'manual') return products;
  const ids = Array.isArray(content.product_ids) ? content.product_ids.slice(0, 48) : [];
  const order = new Map([...new Set(ids)].map((id, i) => [id, i]));
  const selected = products.filter((p) => order.has(p.id));
  if (!content.sort || content.sort === 'default') {
    selected.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  }
  return selected;
}
