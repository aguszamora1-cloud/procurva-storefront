// CLARITY · llave de la tienda: apagado de emergencia sin deploy (CLARITY-1C.4).
//
// Segunda llave, además de las variables de build: Clarity carga sólo si el
// payload FRESCO de este documento (get_storefront_by_slug / _by_custom_domain,
// no la caché de sessionStorage) trae `settings.clarity === "activo"`.
//
// Cerrada por defecto: sin respuesta todavía, sin el campo, con otro valor, con
// la RPC fallando, en construcción o detrás del código mayorista, no carga. Un
// error sólo puede apagarla, nunca encenderla.
//
// Para apagar: sacar el campo (o cualquier otro valor) en
// companies.storefront_config.<tienda>.settings. Los documentos nuevos dejan de
// cargar Clarity; una pestaña con Clarity presente que recibe la llave cerrada
// corta y recarga.

export const VALOR_LLAVE_ACTIVA = 'activo';

export type EstadoLlave = 'sin_respuesta' | 'activa' | 'cerrada';

let estado: EstadoLlave = 'sin_respuesta';
const oyentes = new Set<(e: EstadoLlave) => void>();

function cambiar(nuevo: EstadoLlave): void {
  if (nuevo === estado) return;
  estado = nuevo;
  for (const fn of [...oyentes]) {
    try {
      fn(nuevo);
    } catch {
      /* un oyente no corta a los demás */
    }
  }
}

/** StoreProvider: payload fresco de una tienda pública (sólo desde la red). */
export function fijarLlaveClarity(settings: unknown): void {
  let activa = false;
  try {
    activa =
      !!settings &&
      typeof settings === 'object' &&
      (settings as Record<string, unknown>).clarity === VALOR_LLAVE_ACTIVA;
  } catch {
    activa = false;
  }
  cambiar(activa ? 'activa' : 'cerrada');
}

/** StoreProvider: la RPC falló, la tienda no existe, está en construcción o pide código. */
export function cerrarLlaveClarity(): void {
  cambiar('cerrada');
}

export function estadoLlaveClarity(): EstadoLlave {
  return estado;
}

export function llaveClarityAbierta(): boolean {
  return estado === 'activa';
}

/** Avisa cada cambio de estado. Devuelve la baja. */
export function alCambiarLlaveClarity(fn: (e: EstadoLlave) => void): () => void {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}
