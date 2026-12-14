/**
 * Almacén en memoria del catálogo de la tienda (COSTO-INFRA S1/I4).
 *
 * Antes, cada `useProducts()` montado pedía el catálogo ENTERO por su cuenta: una
 * ficha armaba 3 a 5 pedidos idénticos (relacionados, recomendados,
 * complementarios en la ficha y en el carrito, reels, combos) y el inicio uno por
 * sección. Esto es el punto único por el que pasan todas las instancias:
 *
 *  - Un solo pedido en vuelo por clave (empresa:tipo:filtro|hide0): si ya hay uno
 *    saliendo, todos esperan esa misma promesa.
 *  - Frescura por TTL (CATALOG_TTL_MS): dentro de la ventana, montar otra sección
 *    o navegar a otra página de la misma tienda reutiliza el resultado sin pedir.
 *  - Revalidación al volver a la pestaña o reenfocar la ventana, solo de las
 *    claves que tienen a alguien suscripto y solo si ya vencieron.
 *  - Lectura fresca en los puntos críticos (agregar al carrito y abrirlo):
 *    `revalidarActivos({ maxAgeMs })` con una ventana mínima muy corta.
 *
 * No sabe nada de Supabase ni de React: recibe la función que trae los datos.
 * Así se prueba sola (scripts/catalog-store.test.mjs).
 */

/**
 * TTL del catálogo en memoria: 30 s.
 *
 * - Los pedidos duplicados salen todos en el mismo instante (al montar la
 *   página); compartir solo el pedido en vuelo ya se lleva la mayor parte.
 * - Una navegación típica inicio → categoría → ficha → carrito pasa en 5 a 30 s:
 *   con 30 s esa navegación no vuelve a bajar el catálogo.
 * - Antes la grilla tampoco se refrescaba mientras uno se quedaba en la página:
 *   el dato en pantalla ya podía tener minutos. La autoridad de stock y precio es
 *   el servidor al registrar el pedido (catalog_cart_stock_shortfalls al entrar
 *   al checkout, trigger trg_catalog_orders_assert_stock y
 *   create_catalog_order_dedup con catalog_price_expected_lines), que esto no
 *   toca.
 * - Es la ventana que propuso D6 §4.1. Más larga no ahorra casi nada (la
 *   navegación ya entra) y deja más tiempo un producto recién ocultado.
 */
export const CATALOG_TTL_MS = 30_000;

/**
 * Ventana mínima de los puntos críticos (agregar al carrito, abrir el carrito):
 * si el catálogo se leyó hace menos de esto (o hay un pedido saliendo), ya es la
 * lectura fresca y no se repite. Evita que agregar tres talles seguidos dispare
 * tres catálogos enteros.
 */
export const CRITICAL_MAX_AGE_MS = 5_000;

export interface CatalogSnapshot<T> {
  /** Último resultado bueno (o el de sessionStorage para el primer pintado). */
  data: T | null;
  /** Error del último intento, solo si no hay datos que mostrar. */
  error: string | null;
  /** Hora (ms) de la última lectura buena contra el servidor; 0 = nunca / vencida. */
  fetchedAt: number;
  /** Hay un pedido en vuelo para esta clave. */
  pending: boolean;
}

export type CatalogFetchResult<T> = { data: T; error?: undefined } | { data?: undefined; error: string };
export type CatalogFetcher<T> = () => Promise<CatalogFetchResult<T>>;

interface Entry<T> {
  snap: CatalogSnapshot<T>;
  inflight: Promise<void> | null;
  fetcher: CatalogFetcher<T> | null;
  listeners: Set<() => void>;
}

export interface CatalogStoreOptions {
  ttlMs?: number;
  now?: () => number;
}

export interface EnsureOptions {
  /** Ignora el TTL (reload, puntos críticos). Igual comparte el pedido en vuelo. */
  force?: boolean;
  /** Con force: si la última lectura tiene menos de esto, no repite. */
  maxAgeMs?: number;
}

const EMPTY: CatalogSnapshot<never> = Object.freeze({ data: null, error: null, fetchedAt: 0, pending: false });

export function createCatalogStore<T>({ ttlMs = CATALOG_TTL_MS, now = () => Date.now() }: CatalogStoreOptions = {}) {
  const entries = new Map<string, Entry<T>>();

  const entryOf = (key: string): Entry<T> => {
    let e = entries.get(key);
    if (!e) {
      e = { snap: EMPTY as CatalogSnapshot<T>, inflight: null, fetcher: null, listeners: new Set() };
      entries.set(key, e);
    }
    return e;
  };

  // El snapshot se reemplaza entero (identidad nueva) en cada cambio: es lo que
  // necesita useSyncExternalStore para saber que tiene que volver a pintar.
  const update = (e: Entry<T>, patch: Partial<CatalogSnapshot<T>>) => {
    e.snap = { ...e.snap, ...patch };
    e.listeners.forEach((l) => l());
  };

  const isFresh = (e: Entry<T>, maxAge: number) => e.snap.fetchedAt > 0 && now() - e.snap.fetchedAt < maxAge;

  function run(key: string, e: Entry<T>): Promise<void> {
    const fetcher = e.fetcher;
    if (!fetcher) return Promise.resolve();
    // Al empezar un intento se limpia el error (el "Reintentar" vuelve a cargar).
    update(e, { pending: true, error: null });
    const p = (async () => {
      let res: CatalogFetchResult<T>;
      try {
        res = await fetcher();
      } catch (err) {
        res = { error: err instanceof Error ? err.message : String(err) };
      }
      if (res.error !== undefined) {
        // Con datos (memoria o sessionStorage) se conservan: un error transitorio
        // de red no vacía la grilla. Sin datos, se informa. fetchedAt no avanza:
        // el próximo montaje vuelve a intentar.
        update(e, { pending: false, error: e.snap.data == null ? res.error : null });
      } else {
        update(e, { pending: false, data: res.data, error: null, fetchedAt: now() });
      }
    })().finally(() => {
      if (entries.get(key) === e && e.inflight === p) e.inflight = null;
    });
    e.inflight = p;
    return p;
  }

  const store = {
    getSnapshot(key: string): CatalogSnapshot<T> {
      return entries.get(key)?.snap ?? (EMPTY as CatalogSnapshot<T>);
    },

    subscribe(key: string, listener: () => void): () => void {
      const e = entryOf(key);
      e.listeners.add(listener);
      return () => {
        e.listeners.delete(listener);
      };
    },

    /**
     * Datos del primer pintado (sessionStorage) cuando todavía no hay nada en
     * memoria. Quedan VENCIDOS (fetchedAt 0): se pintan y se revalidan igual.
     */
    seed(key: string, data: T): void {
      const e = entryOf(key);
      if (e.snap.data != null) return;
      update(e, { data });
    },

    /**
     * Registra cómo se trae la clave y la revalida si hace falta: comparte el
     * pedido en vuelo; sin force, no pide si está dentro del TTL.
     */
    ensure(key: string, fetcher: CatalogFetcher<T>, { force = false, maxAgeMs = 0 }: EnsureOptions = {}): Promise<void> {
      const e = entryOf(key);
      e.fetcher = fetcher;
      if (e.inflight) return e.inflight;
      if (force ? maxAgeMs > 0 && isFresh(e, maxAgeMs) : isFresh(e, ttlMs)) return Promise.resolve();
      return run(key, e);
    },

    /**
     * Revalida las claves que alguien está mirando (con suscriptores).
     *  - `{ onlyStale: true }`: solo las vencidas por TTL (volver a la pestaña).
     *  - `{ maxAgeMs }`: puntos críticos; repite salvo que sea más nueva que eso.
     */
    revalidarActivos({ onlyStale = false, maxAgeMs = 0 }: { onlyStale?: boolean; maxAgeMs?: number } = {}): Promise<void> {
      const ps: Promise<void>[] = [];
      for (const [key, e] of entries) {
        if (e.listeners.size === 0 || !e.fetcher) continue;
        if (e.inflight) {
          ps.push(e.inflight);
          continue;
        }
        if (onlyStale ? isFresh(e, ttlMs) : maxAgeMs > 0 && isFresh(e, maxAgeMs)) continue;
        ps.push(run(key, e));
      }
      return Promise.all(ps).then(() => undefined);
    },

    /**
     * Marca todo como vencido: el próximo montaje vuelve a pedir y lo que está a
     * la vista se revalida ya (compartiendo el pedido si hay uno saliendo).
     */
    invalidar(): Promise<void> {
      for (const e of entries.values()) if (!e.inflight) e.snap = { ...e.snap, fetchedAt: 0 };
      return store.revalidarActivos({ onlyStale: true });
    },

    /** Solo para pruebas. */
    _reset(): void {
      entries.clear();
    },
  };
  return store;
}

export type CatalogStore<T> = ReturnType<typeof createCatalogStore<T>>;

/**
 * Engancha la revalidación al volver a la pestaña o reenfocar la ventana. Solo
 * revalida lo vencido, así que `focus` y `visibilitychange` juntos (pasa al
 * cambiar de pestaña) no duplican pedidos: el segundo encuentra el pedido en
 * vuelo o el dato recién leído.
 */
export function engancharRevalidacionPorFoco(
  store: Pick<CatalogStore<unknown>, 'revalidarActivos'>,
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'> | undefined = typeof document !== 'undefined' ? document : undefined,
  win: Pick<Window, 'addEventListener' | 'removeEventListener'> | undefined = typeof window !== 'undefined' ? window : undefined,
): () => void {
  if (!doc || !win) return () => {};
  const alVolver = () => {
    if (doc.visibilityState === 'hidden') return;
    void store.revalidarActivos({ onlyStale: true });
  };
  doc.addEventListener('visibilitychange', alVolver);
  win.addEventListener('focus', alVolver);
  return () => {
    doc.removeEventListener('visibilitychange', alVolver);
    win.removeEventListener('focus', alVolver);
  };
}
