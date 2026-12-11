import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { useStoreStatus } from '@/context/StoreProvider';
import { useCart } from '@/context/CartContext';
import { liveCombos, type ComboRow } from '@/lib/cartCombos';

/**
 * Combos de productos activos de la tienda (ecommerce_combos). Se cargan UNA vez
 * por empresa, igual que las promociones, y se aplican en el navegador con el
 * mismo motor que el ERP; el servidor vuelve a verificar cada pedido.
 *
 * Si la tabla todavía no existe o la lectura falla, la lista queda vacía y la
 * tienda sigue igual que siempre: sin combos y sin errores a la vista.
 */
interface CombosValue {
  /** Combos vigentes para el canal de esta tienda. */
  combos: ComboRow[];
  loading: boolean;
  /** true cuando ya terminó la carga de ESTA empresa (para /combo/:slug). */
  ready: boolean;
  /** Vuelve a leer los combos (el checkout lo usa cuando el servidor rechaza uno). */
  refresh: () => Promise<void>;
  /**
   * Categorías por producto para las líneas del carrito guardadas sin ellas
   * (carritos viejos, mayorista). Sólo se consulta si hay combos por categoría.
   */
  categoriesByProduct: Record<string, string[]>;
}

const EMPTY: Record<string, string[]> = {};

const CombosContext = createContext<CombosValue>({
  combos: [],
  loading: false,
  ready: false,
  refresh: async () => {},
  categoriesByProduct: EMPTY,
});

export function CombosProvider({ children }: { children: ReactNode }) {
  const { companyId, storeType } = useStoreStatus();
  const { items } = useCart();
  const [rows, setRows] = useState<ComboRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [categoriesByProduct, setCategoriesByProduct] = useState<Record<string, string[]>>(EMPTY);
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    if (!companyId) {
      setRows([]);
      return;
    }
    setLoading(true);
    let data: ComboRow[] = [];
    try {
      const res = await supabase
        .from('ecommerce_combos')
        .select('*')
        .eq('company_id', companyId)
        .eq('is_active', true)
        .eq('apply_in_store', true);
      // Tabla sin crear (42P01 / PGRST205) o cualquier otra falla: sin combos.
      if (!res.error && Array.isArray(res.data)) data = res.data as ComboRow[];
    } catch {
      data = [];
    }
    if (mine !== turn.current) return;
    setRows(data);
    setLoading(false);
    setLoadedFor(companyId);
  }, [companyId]);

  useEffect(() => {
    void load();
  }, [load]);

  const combos = useMemo(() => liveCombos(rows, storeType ?? 'retail'), [rows, storeType]);

  // Productos del carrito sin categorías guardadas, sólo si algún combo las usa.
  const missingIds = useMemo(() => {
    if (!combos.some((c) => (c.groups ?? []).some((g) => (g.items ?? []).some((i) => i.type === 'category')))) return '';
    const ids = new Set<string>();
    for (const it of items) {
      if (!Array.isArray(it.categories) && it.product_id && !categoriesByProduct[it.product_id]) ids.add(it.product_id);
    }
    return Array.from(ids).sort().join(',');
  }, [combos, items, categoriesByProduct]);

  useEffect(() => {
    if (!missingIds || !companyId) return;
    const ids = missingIds.split(',');
    let cancelled = false;
    (async () => {
      const found: Record<string, string[]> = {};
      try {
        const { data } = await supabase.from('products').select('id, categories').eq('company_id', companyId).in('id', ids);
        for (const p of (data ?? []) as { id: string; categories: string[] | null }[]) {
          found[p.id] = Array.isArray(p.categories) ? p.categories : [];
        }
      } catch {
        /* sin categorías: esas líneas no entran en combos por categoría */
      }
      if (cancelled) return;
      // Lo que no vino queda anotado vacío para no volver a preguntar.
      for (const id of ids) if (!found[id]) found[id] = [];
      setCategoriesByProduct((prev) => ({ ...prev, ...found }));
    })();
    return () => {
      cancelled = true;
    };
  }, [missingIds, companyId]);

  const ready = !!companyId && loadedFor === companyId;
  const value = useMemo<CombosValue>(
    () => ({ combos, loading, ready, refresh: load, categoriesByProduct }),
    [combos, loading, ready, load, categoriesByProduct],
  );
  return <CombosContext.Provider value={value}>{children}</CombosContext.Provider>;
}

export function useCombos(): CombosValue {
  return useContext(CombosContext);
}
