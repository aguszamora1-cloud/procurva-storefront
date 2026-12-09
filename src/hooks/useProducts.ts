import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { variantStockCol, isMissingCatalogStock } from '@/lib/variantStock';
import { useStoreStatus } from '@/context/StoreProvider';
import { hasStock } from '@/lib/utils';
import { applyStoreStatusList } from '@/lib/productStatus';
import { applyProductFilter, productFilterKey } from '@/lib/productFilter';
import type { Product } from '@/lib/types';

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
// tenant): servimos el catálogo cacheado para el primer paint instantáneo y
// SIEMPRE revalidamos contra Supabase en segundo plano. v1: payload recortado.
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

/**
 * Productos visibles del tenant con sus variantes. Filtra por company_id,
 * catalog_visible y products.status (ver lib/productStatus). Los productos sin
 * stock NO se descartan: se muestran con cartel "Sin stock" (no comprables) y se
 * ordenan al final de la lista.
 */
export function useProducts(): ProductsState {
  const { companyId, storeType, productFilter, hideOutOfStock } = useStoreStatus();
  // Serializado para poder usarlo como dependencia del efecto sin re-disparar
  // por identidad de objeto en cada render.
  const filterKey = productFilterKey(productFilter);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!companyId || !storeType) return;
    let cancelled = false;
    // El flag va en la clave: si el comercio prende "ocultar sin stock", el
    // visitante que vuelve no pinta los agotados desde el cache viejo.
    const key = cacheKey(companyId, storeType, filterKey + (hideOutOfStock ? '|hide0' : ''));

    // 1) Servir desde cache para el primer paint (stale-while-revalidate).
    const cached = readProductsCache(key);
    if (cached) {
      setProducts(cached);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
    setError(null);

    // 2) Revalidación contra Supabase. SIEMPRE corre.
    (async () => {
      // En mayorista filtramos por wholesale_price>0 (los productos pueden tener
      // retail_price 0/null); en minorista, por retail_price>0 como siempre.
      const priceCol = storeType === 'wholesale' ? 'wholesale_price' : 'retail_price';
      const runQuery = (columns: string) =>
        applyProductFilter(
          supabase
            .from('products')
            .select(columns)
            .eq('company_id', companyId)
            .eq('catalog_visible', true)
            .gt(priceCol, 0),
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

      if (cancelled) return;
      if (error) {
        // Si ya teníamos cache, la mantenemos (no rompemos el grid por un error
        // transitorio de red); solo reportamos el error si no había nada.
        if (!cached) {
          setProducts([]);
          setError(error.message);
        }
        setIsLoading(false);
        return;
      }
      // applyStoreStatusList aplica products.status: saca los Inactivo y pone en
      // stock 0 los marcados Agotado (así caen al final y quedan no comprables).
      // Los sin stock se descartan sólo si la tienda tiene "ocultar sin stock";
      // si no, se ordenan al final (sort estable, así dentro de cada grupo se
      // respeta el orden por created_at de la query).
      const next = applyStoreStatusList((data ?? []) as unknown as Product[], { hideOutOfStock })
        .sort((a, b) => Number(hasStock(b)) - Number(hasStock(a)));
      setProducts(next);
      setError(null);
      setIsLoading(false);
      writeProductsCache(key, next);
    })();

    return () => {
      cancelled = true;
    };
  }, [companyId, storeType, filterKey, reloadKey, hideOutOfStock]);

  return { products, isLoading, error, reload };
}
