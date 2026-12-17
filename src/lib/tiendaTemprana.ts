// STOREFRONT-PERF-01 · Pedido temprano de la tienda.
//
// Antes, la RPC que resuelve la tienda (get_storefront_by_slug / _by_custom_domain) salía
// recién cuando terminaba de bajar y ejecutarse todo el JavaScript (~210 KB comprimidos): en
// un celular con 4G eso es más de un segundo en el que la red queda ociosa, y recién después
// se abría la conexión con Supabase. Ahora un script mínimo, metido en línea en el <head> del
// HTML (ver `arranque.ts` y el plugin de vite.config.ts), dispara la misma RPC apenas llega el
// HTML, y StoreProvider usa esa respuesta en vez de pedirla otra vez.
//
// Es la MISMA lectura (misma función, mismos parámetros, misma llave pública): no cambia qué
// tienda se resuelve ni cómo. Ante cualquier duda (no hay pedido temprano, otra función u otros
// parámetros, la red falló, la respuesta no es JSON) StoreProvider cae al camino de siempre.
import { resolveTenant } from './tenant';

const CLAVE = '__pcTiendaTemprana';

interface RespuestaCruda {
  ok: boolean;
  status: number;
  texto: string;
}

interface PedidoTemprano {
  fn: string;
  params: string;
  promesa: Promise<RespuestaCruda | null>;
}

type ConPedido = { [CLAVE]?: PedidoTemprano };

/** La RPC que resuelve la tienda para este host, o null si el host no es una tienda. */
export function rpcDeLaTienda(hostname?: string): { fn: string; params: Record<string, string> } | null {
  const tenant = resolveTenant(hostname);
  if (tenant.kind === 'generic') return null;
  return tenant.kind === 'slug'
    ? { fn: 'get_storefront_by_slug', params: { p_slug: tenant.slug.toLowerCase() } }
    : { fn: 'get_storefront_by_custom_domain', params: { p_domain: tenant.domain.toLowerCase() } };
}

/** Lo corre el script en línea del <head>. No lanza nunca: si algo falla, no deja pedido. */
export function iniciarTiendaTemprana(supabaseUrl: string, llavePublica: string): void {
  try {
    if (!supabaseUrl || !llavePublica || typeof fetch !== 'function') return;
    const rpc = rpcDeLaTienda();
    if (!rpc) return;
    const params = JSON.stringify(rpc.params);
    const init: RequestInit & { priority?: 'high' } = {
      method: 'POST',
      headers: {
        apikey: llavePublica,
        Authorization: `Bearer ${llavePublica}`,
        'Content-Type': 'application/json',
      },
      body: params,
      priority: 'high',
    };
    const promesa = fetch(`${supabaseUrl}/rest/v1/rpc/${rpc.fn}`, init)
      .then((r) => r.text().then((texto) => ({ ok: r.ok, status: r.status, texto })))
      .catch(() => null);
    (window as unknown as ConPedido)[CLAVE] = { fn: rpc.fn, params, promesa };
  } catch {
    /* sin pedido temprano: StoreProvider pide como siempre */
  }
}

export interface ResultadoRpc {
  data: unknown;
  error: { message: string; code: string; details: string | null; hint: string | null } | null;
}

/**
 * Respuesta del pedido temprano si coincide EXACTAMENTE con la RPC que se iba a hacer
 * (misma función y mismos parámetros). Resuelve null si no sirve: el que llama pide de nuevo.
 */
export function tomarTiendaTemprana(fn: string, params: Record<string, string>): Promise<ResultadoRpc | null> | null {
  const pedido = typeof window !== 'undefined' ? (window as unknown as ConPedido)[CLAVE] : undefined;
  if (!pedido || pedido.fn !== fn || pedido.params !== JSON.stringify(params)) return null;
  return pedido.promesa.then((res) => {
    if (!res) return null;
    let cuerpo: unknown = null;
    try {
      cuerpo = res.texto ? JSON.parse(res.texto) : null;
    } catch {
      return null;
    }
    if (!res.ok) {
      const e = (cuerpo ?? {}) as { message?: string; code?: string; details?: string; hint?: string };
      // Un error de red/servidor transitorio (5xx) se reintenta por el camino normal.
      if (res.status >= 500) return null;
      return {
        data: null,
        error: { message: e.message ?? `HTTP ${res.status}`, code: e.code ?? String(res.status), details: e.details ?? null, hint: e.hint ?? null },
      };
    }
    return { data: cuerpo, error: null };
  });
}
