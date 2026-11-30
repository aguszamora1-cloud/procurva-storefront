// CLARITY · llave de la tienda (CLARITY V1, multiempresa).
//
// La llave es la respuesta del servidor para el host de este documento:
// public.clarity_config_tienda(host) devuelve {"p": "<project id>"} sólo si la
// plataforma está habilitada, la conexión de ESA empresa está activa y verificada
// hace menos de 30 minutos, el host está entre sus dominios verificados y la
// versión del script está autorizada. Si no, NULL.
//
// Cerrada por defecto: sin respuesta todavía, NULL, un ID con otra forma, la RPC
// fallando, en construcción o detrás del código mayorista, no carga. Un error
// sólo puede apagarla, nunca encenderla. La respuesta no se guarda en ningún
// almacenamiento: cada documento pregunta de nuevo.

import { PROJECT_ID } from './config';

export type EstadoLlave = 'sin_respuesta' | 'activa' | 'cerrada';

let estado: EstadoLlave = 'sin_respuesta';
let proyecto: string | null = null;
const oyentes = new Set<(e: EstadoLlave) => void>();

function cambiar(nuevo: EstadoLlave, nuevoProyecto: string | null): void {
  if (nuevo === estado && nuevoProyecto === proyecto) return;
  // Un proyecto distinto con Clarity ya cargado no se "cambia en caliente": se
  // trata como un cierre (corta y recarga) y el documento nuevo carga el nuevo.
  const cambioDeProyecto = estado === 'activa' && nuevo === 'activa' && proyecto !== nuevoProyecto;
  estado = cambioDeProyecto ? 'cerrada' : nuevo;
  proyecto = cambioDeProyecto ? null : nuevoProyecto;
  for (const fn of [...oyentes]) {
    try {
      fn(estado);
    } catch {
      /* un oyente no corta a los demás */
    }
  }
}

/** La respuesta de clarity_config_tienda. Sólo {p: <id válido>} abre. */
export function fijarRespuestaClarity(data: unknown): void {
  let p: string | null = null;
  try {
    const v = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>).p : null;
    p = typeof v === 'string' && PROJECT_ID.test(v) ? v : null;
  } catch {
    p = null;
  }
  cambiar(p ? 'activa' : 'cerrada', p);
}

/** StoreProvider o la consulta: la RPC falló, la tienda no existe, está en construcción o pide código. */
export function cerrarLlaveClarity(): void {
  cambiar('cerrada', null);
}

export function estadoLlaveClarity(): EstadoLlave {
  return estado;
}

export function llaveClarityAbierta(): boolean {
  return estado === 'activa';
}

/** El proyecto autorizado por el servidor para este host (sólo con la llave abierta). */
export function proyectoClarity(): string | null {
  return estado === 'activa' ? proyecto : null;
}

/** Avisa cada cambio de estado. Devuelve la baja. */
export function alCambiarLlaveClarity(fn: (e: EstadoLlave) => void): () => void {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

/** Sólo para pruebas. */
export function _reiniciarLlaveClarity(): void {
  estado = 'sin_respuesta';
  proyecto = null;
  oyentes.clear();
}
