import { createCatalogStore } from '@/lib/catalogStore';
import type { Product } from '@/lib/types';

/**
 * Catálogo de la pestaña: UNA instancia compartida por todos los useProducts()
 * (ver lib/catalogStore). Vive a nivel módulo, así que sobrevive a los cambios
 * de ruta dentro de la misma tienda.
 *
 * Paso 1: solo se comparte el pedido en vuelo (TTL 0). Cada montaje nuevo
 * revalida como antes, pero las instancias montadas a la vez hacen UN pedido.
 */
export const catalogoTienda = createCatalogStore<Product[]>({ ttlMs: 0 });
