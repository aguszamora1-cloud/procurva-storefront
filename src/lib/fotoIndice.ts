// Índice PÚBLICO de fotos de la empresa (contrato de imágenes v1, §4.1 y §6), lado Tienda (VIS-02 F2).
//
// La Tienda lee directamente `company-logos/{empresa}/_img/v1.json`, que sólo lista lo que la tienda ya muestra sin
// sesión. Lo escribe únicamente el lote de VIS-02 (F3). Mientras ese archivo no exista, todo esto termina en «sin
// índice» y las fotos se sirven como hoy.
//
// Reglas del contrato que implementa este archivo:
//  - en memoria por empresa; se vuelve a pedir si pasaron más de 5 minutos, sin bloquear la pantalla;
//  - «sin índice» se recuerda igual, 5 minutos. Storage responde a un archivo inexistente con HTTP 400 y cuerpo
//    {"statusCode":"404","code":"NoSuchKey"} (verificado el 04/12/2026); eso, o un 404, es «sin índice» y no se avisa;
//  - cualquier otra respuesta es un ERROR real (permisos, bucket inexistente, servidor, JSON roto, índice de otra
//    empresa, red): se conserva el índice anterior si había, se reintenta en 60 s y se avisa una vez en la consola;
//  - hasta 800 ms de espera por el primer índice; pasado ese tope, originales.
//
// Sin React: el componente se suscribe con useSyncExternalStore (ver hooks/useFotoResuelta.ts).

import { leerIndice, origenDe, type IndiceDeFotos } from './fotoContrato.ts';

export const VIGENCIA_MS = 5 * 60 * 1000;
export const ESPERA_MAXIMA_MS = 800;
/** Tras un error real (no «sin índice») se vuelve a intentar antes que la vigencia normal. */
export const REINTENTO_ERROR_MS = 60 * 1000;

/** Qué pasó con el último pedido de una empresa (para avisos y pruebas). */
export type Resultado =
  | { tipo: 'indice' }
  | { tipo: 'sin-indice' }
  | { tipo: 'error'; motivo: 'estado' | 'json' | 'contenido' | 'red'; estado?: number; codigo?: string };

type Estado = {
  /** null = se sabe que no hay índice útil. undefined = todavía no se sabe. */
  indice: IndiceDeFotos | null | undefined;
  /** Cuándo se resolvió el último pedido (para la vigencia). */
  hasta: number;
  /** Venció la espera del primer índice: lo que se pinte desde ahora usa originales si no llegó. */
  vencido: boolean;
  pidiendo: boolean;
  /** Resultado del último pedido resuelto. */
  resultado?: Resultado;
  /** Avisos ya dados para esta empresa (uno por clase de error). */
  avisados?: Set<string>;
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

/** Lee el código del cuerpo de error de Storage, sin lanzar. */
async function codigoDeError(r: { json: () => Promise<unknown> }): Promise<string | undefined> {
  try {
    const j = (await r.json()) as Record<string, unknown> | null;
    const c = j && typeof j === 'object' ? (j.code ?? j.error) : undefined;
    return typeof c === 'string' ? c.slice(0, 40) : undefined;
  } catch {
    return undefined;
  }
}

/** «Sin índice»: 404, o el 400 de Storage para un objeto que no existe. Nada más cuenta como tal. */
const esInexistente = (estado: number, codigo: string | undefined) =>
  estado === 404 || (estado === 400 && codigo === 'NoSuchKey');

type Desenlace = { indice: IndiceDeFotos | null; resultado: Resultado };

/**
 * Pide el índice si no está o venció. Nunca lanza: ante cualquier problema las fotos quedan en el original.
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
  const vigencia = previo?.resultado?.tipo === 'error' ? REINTENTO_ERROR_MS : VIGENCIA_MS;
  if (previo && (previo.pidiendo || (previo.indice !== undefined && ahora() - previo.hasta < vigencia))) return;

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
    .then(async (r): Promise<Desenlace> => {
      if (!r.ok) {
        const codigo = await codigoDeError(r);
        if (esInexistente(r.status, codigo)) return { indice: null, resultado: { tipo: 'sin-indice' } };
        return { indice: null, resultado: { tipo: 'error', motivo: 'estado', estado: r.status, codigo } };
      }
      let json: unknown;
      try {
        json = await r.json();
      } catch {
        return { indice: null, resultado: { tipo: 'error', motivo: 'json', estado: r.status } };
      }
      const indice = leerIndice(json, clave);
      return indice
        ? { indice, resultado: { tipo: 'indice' } }
        : { indice: null, resultado: { tipo: 'error', motivo: 'contenido', estado: r.status } };
    })
    .catch((): Desenlace => ({ indice: null, resultado: { tipo: 'error', motivo: 'red' } }))
    .then(({ indice, resultado }) => {
      e.pidiendo = false;
      e.hasta = ahora();
      e.resultado = resultado;
      if (resultado.tipo === 'error') {
        // Error real: se conserva el índice anterior si había; si no, originales. Un aviso por clase de error.
        e.indice = e.indice ?? null;
        const clase = `${resultado.motivo}:${resultado.estado ?? ''}:${resultado.codigo ?? ''}`;
        e.avisados ??= new Set();
        if (!e.avisados.has(clase)) {
          e.avisados.add(clase);
          console.warn('[fotos] No se pudo leer el índice de fotos; se muestran los originales.', {
            motivo: resultado.motivo,
            estado: resultado.estado,
            codigo: resultado.codigo,
          });
        }
      } else {
        e.indice = indice;
      }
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

/** Resultado del último pedido de una empresa (diagnóstico y pruebas). */
export const resultadoDe = (empresa: string): Resultado | undefined => estados.get(empresa.toLowerCase())?.resultado;

/** Sólo para las pruebas. */
export function _reiniciar() {
  estados.clear();
  version = 0;
}
