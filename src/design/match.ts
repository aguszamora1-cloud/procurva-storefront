import type { StoreConfig } from '@/lib/types';
export function matchesSurface(request: unknown, config: StoreConfig, mounted: string | null) {
  if (request === null) return !config.template && !config.templateRef && mounted === null;
  if (!request || typeof request !== 'object' || !config.templateRef || config.template) return false;
  const expected = request as { id?: unknown; version?: unknown };
  return (
    mounted !== null &&
    mounted === expected.id &&
    config.templateRef.id === mounted &&
    config.templateRef.version === expected.version
  );
}

// El mensaje nunca forma parte de la configuración serializable de la tienda.
export const pendingScreens = new WeakMap<StoreConfig, MessageEvent>();
