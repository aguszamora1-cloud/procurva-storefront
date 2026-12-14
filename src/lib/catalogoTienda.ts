import { createCatalogStore, engancharRevalidacionPorFoco, CATALOG_TTL_MS, CRITICAL_MAX_AGE_MS } from '@/lib/catalogStore';
import type { Product } from '@/lib/types';

/**
 * Catálogo de la pestaña: UNA instancia compartida por todos los useProducts()
 * (ver lib/catalogStore). Vive a nivel módulo, así que sobrevive a los cambios
 * de ruta dentro de la misma tienda.
 *
 * Frescura:
 *  - TTL de CATALOG_TTL_MS (30 s, justificado en lib/catalogStore): montar otra
 *    sección o navegar a otra página de la tienda dentro de la ventana no pide.
 *  - Al volver a la pestaña o reenfocar la ventana se revalida lo vencido que
 *    está a la vista.
 *  - Puntos críticos (agregar al carrito, abrir el carrito): revalidarCatalogoCritico.
 */
export const catalogoTienda = createCatalogStore<Product[]>({ ttlMs: CATALOG_TTL_MS });

engancharRevalidacionPorFoco(catalogoTienda);

/**
 * Punto crítico (agregar al carrito, abrir el carrito): relee el catálogo que
 * está a la vista salvo que se haya leído hace menos de CRITICAL_MAX_AGE_MS.
 * Comparte el pedido si ya hay uno saliendo. No bloquea nada: la autoridad de
 * stock y precio sigue siendo el servidor al registrar el pedido (ver
 * pages/Checkout: checkCartStock al entrar y create_catalog_order_dedup).
 */
export function revalidarCatalogoCritico(): void {
  void catalogoTienda.revalidarActivos({ maxAgeMs: CRITICAL_MAX_AGE_MS });
}
