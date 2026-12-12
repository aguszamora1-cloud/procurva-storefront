import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { useStoreStatus } from '@/context/StoreProvider';
import { useCart } from '@/context/CartContext';
import type { ComboRow } from '@/lib/cartCombos';

/** El motor de combos y la capa del carrito (lib/cartCombos), que se descargan aparte. */
export type CombosEngine = typeof import('@/lib/cartCombos');

/**
 * Combos de productos activos de la tienda (ecommerce_combos). Se cargan UNA vez
 * por empresa, igual que las promociones, y se aplican en el navegador con el
 * mismo motor que el ERP; el servidor vuelve a verificar cada pedido.
 *
 * Si la tabla todavía no existe o la lectura falla, la lista queda vacía y la
 * tienda sigue igual que siempre: sin combos y sin errores a la vista.
 *
 * Rendimiento: la lectura es una sola consulta que no frena nada (los productos
 * se piden y se pintan por su cuenta). El motor NO viaja en la carga inicial: se
 * descarga sólo cuando la consulta devuelve al menos un combo. Una tienda sin
 * combos no baja ni ejecuta una línea del motor.
 */
interface CombosValue {
  /** Combos vigentes para el canal de esta tienda (vacío hasta que llega el motor). */
  combos: ComboRow[];
  /** El motor, ya descargado; null si la tienda no tiene combos o todavía no llegó. */
  engine: CombosEngine | null;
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
const NONE: ComboRow[] = [];

const CombosContext = createContext<CombosValue>({
  combos: NONE,
  engine: null,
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

  // El motor se pide recién cuando hay algún combo cargado. Si la descarga falla,
  // la tienda sigue sin combos (y el servidor igual verifica cada pedido).
  const [engine, setEngine] = useState<CombosEngine | null>(null);
  const [engineFailed, setEngineFailed] = useState(false);
  const needsEngine = rows.length > 0 && !engine && !engineFailed;
  useEffect(() => {
    if (!needsEngine) return;
    let cancelled = false;
    import('@/lib/cartCombos')
      .then((mod) => {
        if (!cancelled) setEngine(() => mod);
      })
      .catch(() => {
        if (!cancelled) setEngineFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [needsEngine]);

  const combos = useMemo(
    () => (engine && rows.length > 0 ? engine.liveCombos(rows, storeType ?? 'retail') : NONE),
    [engine, rows, storeType],
  );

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

  // Lista: terminó la lectura de ESTA empresa y, si trajo combos, ya está el motor.
  const ready = !!companyId && loadedFor === companyId && !needsEngine;
  const value = useMemo<CombosValue>(
    () => ({ combos, engine, loading, ready, refresh: load, categoriesByProduct }),
    [combos, engine, loading, ready, load, categoriesByProduct],
  );
  return <CombosContext.Provider value={value}>{children}</CombosContext.Provider>;
}

export function useCombos(): CombosValue {
  return useContext(CombosContext);
}
