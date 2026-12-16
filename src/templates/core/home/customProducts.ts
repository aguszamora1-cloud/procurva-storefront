/**
 * Núcleo · Productos de una sección «productos» del comercio (Diseño › Secciones).
 *
 * La MISMA selección que components/home/CustomProductsSection (Classic): criterio
 * (todos, categoría, marca o segmento), orden (el del catálogo, o por precio con el precio
 * que ve el comprador) y tope de tarjetas. Las plantillas la pintan con sus propias
 * tarjetas; el comercio sigue configurando lo mismo y obtiene los mismos productos.
 *
 * Copia de la función de Classic (no exportada; Classic no se toca). Si cambia una, cambia
 * la otra: lo vigila scripts/custom-products-mirror.test.mjs (npm run test:custom-products).
 */
import { productCategories, retailPrice } from '@/lib/utils';
import type { CustomSectionProductsContent, Product } from '@/lib/types';

function matches(p: Product, source: string, value: string): boolean {
  const v = value.trim().toLowerCase();
  if (!v) return true;
  switch (source) {
    case 'category':
      return productCategories(p).some((c) => c.toLowerCase() === v);
    case 'brand':
      return (p.brand || '').trim().toLowerCase() === v;
    case 'segment':
      return (p.segment || '').trim().toLowerCase() === v;
    default:
      return true;
  }
}

export interface CustomProductsPlan {
  products: Product[];
  heading: string;
  label: string;
  maxItems: number;
  display: 'grid' | 'carousel';
  /** Nombre de la categoría tal como viene en los productos («Ver todo» al listado filtrado). */
  categoryName: string | null;
}

export function customProductsPlan(
  products: Product[],
  c: CustomSectionProductsContent,
  storeType: string,
  storeDisplay: 'grid' | 'carousel',
): CustomProductsPlan {
  const source = c.source || 'all';
  const value = c.value || '';
  const sort = c.sort || 'default';
  const selected = source === 'all' ? products.slice() : products.filter((p) => matches(p, source, value));
  if (sort === 'price_asc' || sort === 'price_desc') {
    const price = (p: Product) => (storeType === 'wholesale' ? Number(p.wholesale_price ?? 0) : retailPrice(p));
    const dir = sort === 'price_asc' ? 1 : -1;
    selected.sort((a, b) => (price(a) - price(b)) * dir);
  }
  const wanted = value.trim().toLowerCase();
  const categoryName =
    source === 'category' && wanted ? (selected.flatMap(productCategories).find((cat) => cat.toLowerCase() === wanted) ?? null) : null;
  return {
    products: selected,
    heading: (c.heading || '').trim() || value || 'Productos',
    label: (c.label || '').trim(),
    maxItems: typeof c.max_items === 'number' && c.max_items > 0 ? Math.min(48, c.max_items) : 12,
    display: c.display_mode === 'grid' || c.display_mode === 'carousel' ? c.display_mode : storeDisplay,
    categoryName,
  };
}
