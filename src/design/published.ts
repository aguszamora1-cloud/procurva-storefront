import type { ResolvedStorefront } from '@/lib/types';
import type { Draft } from './visual';

// Sólo filas visuales, siempre después de la resolución normal del canal.
// Ausencia o esquema inválido conserva las filas históricas. [] es una decisión explícita.
export function publishedVisual(store: ResolvedStorefront | null): Draft | undefined {
  if (!store?.settings) return;
  const data = store.settings as Record<string, unknown>;
  const validOwner = (row: Record<string, unknown>) =>
    row &&
    (!row.company_id || row.company_id === store.company_id) &&
    (!row.store_key || row.store_key === (store.store_key ?? store.store_type));
  const b = data.design_banners,
    c = data.design_category_order;
  const banners =
    Array.isArray(b) &&
    b.every(
      (item) =>
        validOwner(item) &&
        (typeof item.image_url === 'string' || typeof item.image_url_mobile === 'string') &&
        typeof item.id === 'string',
    )
      ? b.filter((item) => item.active !== false && (item.image_url || item.image_url_mobile))
      : undefined;
  const categories =
    Array.isArray(c) && c.every((item) => validOwner(item) && typeof item.category_name === 'string') ? c : undefined;
  if (categories || banners) return { settings: {}, categories, banners };
}
