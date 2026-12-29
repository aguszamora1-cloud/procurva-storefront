import type { ResolvedStorefront } from '@/lib/types';

// Comprobar solamente si hay campos nuevos o un mensaje de comparación autenticado.
// Caché acotada al objeto recibido, nunca se valida un documento con el permiso de otro.
const checks = new WeakMap<ResolvedStorefront, Promise<boolean>>();
export function hasVisualSettings(store: ResolvedStorefront) {
  const footer=Reflect.get(store.settings??{},'footer_v2');
  if(footer?.version===2&&footer.active===true)return true;
  return [
    'typography_preference',
    'galeria_palette',
    'galeria_category_focus',
    'design_banner_focus',
    'design_banners',
    'design_category_order',
  ].some((name) => Object.hasOwn(store.settings ?? {}, name));
}
export function checkApproval(store: ResolvedStorefront, verify: (company: string, key: string) => Promise<boolean>) {
  const previous = checks.get(store);
  if (previous) return previous;
  const result = verify(store.company_id, store.store_key ?? store.store_type).then(
    (value) => value === true,
    () => false,
  );
  checks.set(store, result);
  return result;
}
