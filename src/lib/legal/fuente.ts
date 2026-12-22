// LEG B1 · Una sola consulta por documento de la información legal de la tienda.
//
// Se pide DESPUÉS del primer pintado y en un momento ocioso: nunca compite con
// el contenido de la página ni con el LCP. Tres lecturas en paralelo (datos del
// vendedor, documentos publicados, si recibe solicitudes); cada una falla
// cerrada por separado. Sin el techo de build no se consulta nada.
//
// La leen todos los pies (Classic y cada plantilla) y el checkout con el mismo
// hook: ninguna plantilla consulta por su cuenta.

import { useEffect, useSyncExternalStore } from 'react';
import { hostDeLaTienda } from '../hostTienda';
import { LEGAL_TIENDA_ENABLED } from './bandera';
import type { DatosVendedor, DocumentoResumen, SolicitudesTienda } from './datos';

export interface InfoLegal {
  /** false hasta que respondieron (o fallaron) las tres lecturas. */
  lista: boolean;
  vendedor: DatosVendedor | null;
  documentos: DocumentoResumen[];
  solicitudes: SolicitudesTienda;
}

const VACIA: InfoLegal = { lista: false, vendedor: null, documentos: [], solicitudes: { habilitado: false, sinPedido: false } };

let estado: InfoLegal = VACIA;
let pedida = false;
let lanzada = false;
const oyentes = new Set<() => void>();

function publicar(nuevo: InfoLegal): void {
  estado = nuevo;
  for (const fn of [...oyentes]) fn();
}

/** Host tal como lo resuelve el servidor: una sola definición para toda la capa legal. */
export { hostDeLaTienda };

/** Las lecturas y sus validaciones viven en ./consulta: bajan recién cuando se consulta. */
async function consultar(): Promise<void> {
  try {
    const { consultarInfoLegal } = await import('./consulta');
    publicar(await consultarInfoLegal(hostDeLaTienda()));
  } catch {
    publicar({ ...VACIA, lista: true });
  }
}

/**
 * Programa la consulta: tras el pintado y, si el navegador lo permite, en ocio.
 * `ahora`: la piden las páginas legales, donde esta información ES el contenido.
 */
export function pedirInfoLegal(ahora = false): void {
  if (lanzada || !LEGAL_TIENDA_ENABLED || typeof window === 'undefined') return;
  const lanzar = () => {
    if (lanzada) return;
    lanzada = true;
    void consultar();
  };
  if (ahora) return lanzar();
  if (pedida) return;
  pedida = true;
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  const trasPintar = () => {
    if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(lanzar, { timeout: 4000 });
    else window.setTimeout(lanzar, 1200);
  };
  if (document.readyState === 'complete') trasPintar();
  else window.addEventListener('load', trasPintar, { once: true });
}

function suscribir(fn: () => void): () => void {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

/**
 * Información legal de la tienda. Antes de la respuesta (y siempre que el build
 * la tenga apagada) devuelve «nada»: quien la usa no pinta nada.
 */
export function useInfoLegal(ahora = false): InfoLegal {
  useEffect(() => pedirInfoLegal(ahora), [ahora]);
  return useSyncExternalStore(suscribir, () => estado, () => VACIA);
}

/**
 * El pie conserva la entrada comercial mientras no haya un documento publicado.
 * La ficha de producto no se filtra. Se comparte la lectura del pie, sin otra RPC.
 */
export function usePoliticasDelPie<T extends { key: string }>(politicas: T[]): T[] {
  const { documentos } = useInfoLegal();
  if (!documentos.length) return politicas;
  return politicas.filter(p => !documentos.some(d => d.tipo === p.key));
}

/** Sólo para pruebas. */
export function _reiniciarInfoLegal(): void {
  estado = VACIA;
  pedida = false;
  lanzada = false;
}
/** Sólo para pruebas: consulta ya, sin esperar el pintado. */
export function _consultarInfoLegalAhora(): Promise<void> {
  pedida = true;
  lanzada = true;
  return consultar();
}
/** Sólo para pruebas. */
export function _estadoInfoLegal(): InfoLegal {
  return estado;
}
