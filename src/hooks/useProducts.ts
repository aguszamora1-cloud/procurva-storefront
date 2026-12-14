import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';
import { variantStockCol, isMissingCatalogStock } from '@/lib/variantStock';
import { useStoreStatus } from '@/context/StoreProvider';
import { hasStock } from '@/lib/utils';
import { applyStoreStatusList } from '@/lib/productStatus';
import { applyListablePrice, applyProductFilter, productFilterKey } from '@/lib/productFilter';
import type { Product } from '@/lib/types';
import { catalogoTienda } from '@/lib/catalogoTienda';
import type { CatalogFetcher, CatalogSnapshot } from '@/lib/catalogStore';

interface ProductsState {
  products: Product[];
  isLoading: boolean;
  error: string | null;
  reload: () => void;
}

// Columnas mínimas para las CARDS del catálogo (home + listados + relacionados).
// NO traemos `description` (texto largo, solo se usa en el detalle vía useProduct)
// y de las variantes solo pedimos lo que la card necesita: size/color/stock para
// disponibilidad y stock, e image_url para el modo "card por color"
// (display_variants_separately). Omitir id/price/sku por variante achica mucho el
// payload en catálogos grandes (las variantes multiplican por producto).
//
// is_featured y display_variants_separately van aparte: si alguna de esas
// migraciones todavía no se aplicó, la query falla y caemos a COLS_BASE (sin
// romper el grid; el modo "card por color" simplemente no se activa hasta migrar).
// El stock de las variantes se pide con alias: en la tienda, `stock` es el stock
// VENDIBLE POR LA WEB (la sucursal que la empresa le asignó a la tienda), no el
// total del ERP. Ver lib/variantStock.
const colsBase = (stockCol: string) => `
  id, company_id, name, status,
  retail_price, retail_price_transfer, retail_price_card, compare_at_price, wholesale_price,
  image_url, images, categories,
  catalog_visible, catalog_badge_text, catalog_badge_color, catalog_badge_visible,
  pack_only_sale, created_at,
  product_variants ( size, color, ${stockCol}, image_url )
`;
// brand y segment alimentan los filtros de Marca / Segmento del listado. Van
// en el grupo OPCIONAL a propósito: segment nace con la migración 20260761 y,
// si todavía no se aplicó, un SELECT explícito tira 42703 y se lleva puesto el
// catálogo entero (ver el fallback de abajo).
// track_stock (stock infinito) también va en el grupo OPCIONAL: nace con la
// migración 20260819 y, si no está aplicada, un SELECT explícito tira 42703 y
// se lleva puesto el catálogo entero. Sin la columna, todos los productos
// controlan stock como siempre.
// size_price_adjustments (precio por talle, migración 20260907) va también en el
// grupo OPCIONAL: nace con esa migración y, sin aplicar, un SELECT explícito
// tira 42703 y se lleva puesto el catálogo entero. Sin la columna, todos los
// talles salen al precio de la ficha, como siempre.
const productColumns = (stockCol: string) =>
  `${colsBase(stockCol)}, is_featured, is_new_arrival, display_variants_separately, curva_surtida_enabled, free_shipping, brand, segment, track_stock, size_price_adjustments`;

const OPTIONAL_COLS_RE = /is_featured|is_new_arrival|display_variants_separately|curva_surtida_enabled|free_shipping|brand|segment|track_stock|size_price_adjustments/i;

// Una vez que detectamos en esta sesión que las columnas opcionales NO existen
// (migración sin aplicar), recordamos ir directo a COLS_BASE para no pagar el
// doble-query (intento extendido que falla + reintento base) en cada navegación.
let preferBaseColumns = false;

// Cache stale-while-revalidate de productos (mismo patrón que la config del
// tenant): servimos el catálogo cacheado para el primer paint instantáneo y lo
// revalidamos contra Supabase en segundo plano (el cuándo lo decide el almacén
// en memoria, lib/catalogoTienda: este cache solo cubre la primera carga de la
// pestaña). v1: payload recortado.
// v2: + brand y segment (filtros de Marca/Segmento). v3: + status (los Inactivo
// se descartan y los Agotado vienen con stock 0). Hay que subir la versión cuando
// cambian las columnas: si no, el visitante que vuelve pinta desde un cache viejo
// y los filtros nuevos aparecen vacíos hasta que revalide.
// v4: la clave incluye el filtro de catálogo de la tienda. DOS tiendas de la
// misma empresa con el mismo modo (dos marcas minoristas) compartían clave: el
// visitante que saltaba de una marca a la otra veía el catálogo de la anterior.
// v5: + size_price_adjustments (precio por talle). Es OBLIGATORIO subir la
// versión acá: sin el campo, la card de un producto con talles con recargo
// mostraría el precio de la ficha en vez del "Desde", y el visitante que vuelve
// lo seguiría viendo mal hasta que se le venza el cache.
const CACHE_VERSION = 'v5';
const cacheKey = (companyId: string, storeType: string, filterKey: string) =>
  `procurva_products_${CACHE_VERSION}:${companyId}:${storeType}:${filterKey}`;

function readProductsCache(key: string): Product[] | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Product[]) : null;
  } catch {
    return null;
  }
}

function writeProductsCache(key: string, products: Product[]): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(products));
  } catch {
    /* quota excedida o sessionStorage no disponible: ignorar (es solo cache) */
  }
}

type StoreTypeValue = NonNullable<ReturnType<typeof useStoreStatus>['storeType']>;
type ProductFilterValue = ReturnType<typeof useStoreStatus>['productFilter'];

/**
 * Lectura del catálogo para UNA clave (empresa, tipo de tienda, filtro, ocultar
 * sin stock). Es la misma consulta de siempre (mismas columnas, filtros, orden y
 * reintentos); lo único nuevo es que la corre el almacén compartido
 * (lib/catalogoTienda) en lugar de cada instancia del hook.
 */
function crearLectorCatalogo(
  key: string,
  companyId: string,
  storeType: StoreTypeValue,
  productFilter: ProductFilterValue,
  hideOutOfStock: boolean,
): CatalogFetcher<Product[]> {
  return async () => {
    // Precio: en mayorista wholesale_price>0 o solo-pack; en minorista
    // retail_price>0 (ver applyListablePrice).
    const runQuery = (columns: string) =>
      applyProductFilter(
        applyListablePrice(
          supabase
            .from('products')
            .select(columns)
            .eq('company_id', companyId)
            .eq('catalog_visible', true),
          storeType,
        ),
        productFilter,
      )
        // Más nuevos primero. Desempate por id: productos con la MISMA fecha de
        // creación (p. ej. una importación masiva) salen siempre en el mismo
        // orden; si no, Postgres los devuelve en cualquier orden y la grilla, los
        // rieles y el corte de 1000 filas de la API cambian entre cargas.
        .order('created_at', { ascending: false })
        .order('id', { ascending: true });

    let data: unknown;
    let error: { message: string } | null;
    let stockCol = variantStockCol();
    const cols = () => (preferBaseColumns ? colsBase(stockCol) : productColumns(stockCol));

    ({ data, error } = await runQuery(cols()));

    // catalog_stock todavía no existe (migración sin aplicar): se reintenta con
    // el stock total y se recuerda para el resto de la sesión.
    if (error && isMissingCatalogStock(error)) {
      stockCol = 'stock';
      ({ data, error } = await runQuery(cols()));
    }

    // Si alguna columna opcional todavía no existe (migración sin aplicar),
    // reintentamos con las básicas y recordamos la preferencia para la sesión.
    if (error && !preferBaseColumns && OPTIONAL_COLS_RE.test(error.message)) {
      preferBaseColumns = true;
      ({ data, error } = await runQuery(cols()));
    }

    // Con datos ya en pantalla (memoria o sessionStorage) el almacén los
    // conserva ante un error transitorio de red; sin datos, se informa.
    if (error) return { error: error.message };

    // applyStoreStatusList aplica products.status: saca los Inactivo y pone en
    // stock 0 los marcados Agotado (así caen al final y quedan no comprables).
    // Los sin stock se descartan sólo si la tienda tiene "ocultar sin stock";
    // si no, se ordenan al final (sort estable, así dentro de cada grupo se
    // respeta el orden por created_at de la query).
    const next = applyStoreStatusList((data ?? []) as unknown as Product[], { hideOutOfStock })
      .sort((a, b) => Number(hasStock(b)) - Number(hasStock(a)));
    writeProductsCache(key, next);
    return { data: next };
  };
}

// Identidades estables: los consumidores usan `products` en dependencias de memo.
const SIN_PRODUCTOS: Product[] = [];
const SIN_TIENDA: CatalogSnapshot<Product[]> = Object.freeze({ data: null, error: null, fetchedAt: 0, pending: false });
const noSuscribir = () => () => {};

/**
 * Productos visibles del tenant con sus variantes. Filtra por company_id,
 * catalog_visible y products.status (ver lib/productStatus). Los productos sin
 * stock NO se descartan: se muestran con cartel "Sin stock" (no comprables) y se
 * ordenan al final de la lista.
 *
 * Todas las instancias montadas comparten UN pedido por clave (lib/catalogoTienda):
 * relacionados, recomendados, complementarios, reels, combos y las secciones del
 * inicio ya no bajan el catálogo cada una por su cuenta.
 */
export function useProducts(): ProductsState {
  const { companyId, storeType, productFilter, hideOutOfStock } = useStoreStatus();
  // Serializado: la clave no cambia por identidad de objeto en cada render.
  const filterKey = productFilterKey(productFilter);
  // El flag va en la clave: si el comercio prende "ocultar sin stock", el
  // visitante que vuelve no pinta los agotados desde el cache viejo.
  const key = companyId && storeType ? cacheKey(companyId, storeType, filterKey + (hideOutOfStock ? '|hide0' : '')) : '';

  // El lector depende solo de la clave (que ya codifica empresa, tipo, filtro y
  // hide0); productFilter entra por closure con el mismo contenido que filterKey.
  const fetcher = useMemo(
    () => (key && companyId && storeType ? crearLectorCatalogo(key, companyId, storeType, productFilter, hideOutOfStock) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  const subscribe = useCallback((l: () => void) => (key ? catalogoTienda.subscribe(key, l) : noSuscribir()), [key]);
  const getSnapshot = useCallback(() => (key ? catalogoTienda.getSnapshot(key) : SIN_TIENDA), [key]);
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    if (!key || !fetcher) return;
    // 1) Primer pintado desde sessionStorage, solo si en memoria no hay nada
    //    (stale-while-revalidate: queda vencido y se revalida igual).
    if (catalogoTienda.getSnapshot(key).data == null) {
      const cached = readProductsCache(key);
      if (cached) catalogoTienda.seed(key, cached);
    }
    // 2) Revalidación: comparte el pedido en vuelo de otras instancias.
    void catalogoTienda.ensure(key, fetcher);
  }, [key, fetcher]);

  const reload = useCallback(() => {
    if (key && fetcher) void catalogoTienda.ensure(key, fetcher, { force: true });
  }, [key, fetcher]);

  return {
    products: snap.data ?? SIN_PRODUCTOS,
    isLoading: snap.data == null && snap.error == null,
    error: snap.error,
    reload,
  };
}
