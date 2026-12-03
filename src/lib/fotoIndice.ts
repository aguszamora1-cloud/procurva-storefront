// Índice PÚBLICO de fotos de la empresa (contrato de imágenes v1, §4.1 y §6), lado Tienda (VIS-02 F2).
//
// La Tienda lee directamente `company-logos/{empresa}/_img/v1.json`, que sólo lista lo que la tienda ya muestra sin
// sesión. Lo escribe únicamente el lote de VIS-02 (F3). Mientras ese archivo no exista, todo esto termina en «sin
// índice» y las fotos se sirven como hoy.
//
// Reglas del contrato que implementa este archivo:
//  - en memoria por empresa; se vuelve a pedir si pasaron más de 5 minutos, sin bloquear la pantalla;
//  - un 404 (o cualquier respuesta que no sirve) se recuerda igual, 5 minutos;
//  - si el pedido falla y ya había un índice, se conserva el anterior;
//  - hasta 800 ms de espera por el primer índice; pasado ese tope, originales.
//
// Sin React: el componente se suscribe con useSyncExternalStore (ver hooks/useFotoResuelta.ts).

import { leerIndice, origenDe, type IndiceDeFotos } from './fotoContrato.ts';

export const VIGENCIA_MS = 5 * 60 * 1000;
export const ESPERA_MAXIMA_MS = 800;

type Estado = {
  /** null = se sabe que no hay índice útil. undefined = todavía no se sabe. */
  indice: IndiceDeFotos | null | undefined;
  /** Cuándo se resolvió el último pedido (para la vigencia). */
  hasta: number;
  /** Venció la espera del primer índice: lo que se pinte desde ahora usa originales si no llegó. */
  vencido: boolean;
  pidiendo: boolean;
};

const estados = new Map<string, Estado>();
const oyentes = new Set<() => void>();
let version = 0;

const avisar = () => {
  version += 1;
  for (const f of oyentes) f();
};

export const suscribirse = (f: () => void) => {
  oyentes.add(f);
  return () => oyentes.delete(f);
};
export const versionActual = () => version;

/** Dirección pública del índice de una empresa (sin parámetros: la caché HTTP es de 5 minutos). */
export const urlDelIndice = (origen: string, empresa: string) =>
  `${origen}/storage/v1/object/public/company-logos/${encodeURIComponent(empresa.toLowerCase())}/_img/v1.json`;

type Pedir = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Pide el índice si no está o venció. Nunca lanza: cualquier problema es «sin índice».
 * `pedir` y `ahora` se pueden reemplazar en las pruebas.
 */
export function asegurarIndice(
  supabaseUrl: string | null | undefined,
  empresa: string | null | undefined,
  pedir: Pedir = (u) => fetch(u, { credentials: 'omit' }),
  ahora: () => number = Date.now,
): void {
  const origen = origenDe(supabaseUrl);
  if (!origen || typeof empresa !== 'string' || empresa.length === 0) return;
  const clave = empresa.toLowerCase();
  const previo = estados.get(clave);
  if (previo && (previo.pidiendo || (previo.indice !== undefined && ahora() - previo.hasta < VIGENCIA_MS))) return;

  const e: Estado = previo ?? { indice: undefined, hasta: 0, vencido: false, pidiendo: false };
  e.pidiendo = true;
  estados.set(clave, e);

  if (e.indice === undefined && !e.vencido) {
    setTimeout(() => {
      if (e.indice === undefined && !e.vencido) {
        e.vencido = true;
        avisar();
      }
    }, ESPERA_MAXIMA_MS);
  }

  pedir(urlDelIndice(origen, clave))
    .then(async (r) => {
      if (!r.ok) return null;
      try {
        return leerIndice(await r.json(), clave);
      } catch {
        return null;
      }
    })
    .catch(() => undefined as IndiceDeFotos | null | undefined)
    .then((nuevo) => {
      e.pidiendo = false;
      e.hasta = ahora();
      // Falla de red: si ya había uno, se conserva; si no, «sin índice».
      if (nuevo === undefined) e.indice = e.indice ?? null;
      else e.indice = nuevo;
      avisar();
    });
}

/** Lo que una imagen necesita saber del índice de su empresa en este momento. */
export function consultarIndice(empresa: string | null | undefined): { indice: IndiceDeFotos | null; esperar: boolean } {
  if (typeof empresa !== 'string' || empresa.length === 0) return { indice: null, esperar: false };
  const e = estados.get(empresa.toLowerCase());
  if (!e) return { indice: null, esperar: true };
  if (e.indice !== undefined) return { indice: e.indice, esperar: false };
  return { indice: null, esperar: !e.vencido };
}

/** Sólo para las pruebas. */
export function _reiniciar() {
  estados.clear();
  version = 0;
}
