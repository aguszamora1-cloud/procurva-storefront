// LEG B1 · Los enlaces con token que llegan por correo o por mensaje:
//
//   /solicitudes/verificar?t=<64 hex>   confirma una solicitud (contrato A3)
//   /baja?t=<96 hex>                    baja de comunicaciones (contrato LEG-4)
//
// El token no tiene que quedar en la URL: main.tsx llama a
// capturarTokenVerificacion() ANTES de instalar nada (Clarity, píxeles,
// analítica, router), lo guarda en memoria y limpia la barra de direcciones.
// Así ninguna medición, propia o de terceros, ve el token ni lo recibe como
// página de origen. Fuera de esas rutas, o con el build apagado, no hace nada.

import { LEGAL_TIENDA_ENABLED } from './bandera';
import { RUTA_BAJA, RUTA_VERIFICAR_SOLICITUD } from './datos';

export type EnlaceConToken = 'verificar' | 'baja';

const ENLACES: Record<EnlaceConToken, { ruta: string; forma: RegExp }> = {
  verificar: { ruta: RUTA_VERIFICAR_SOLICITUD, forma: /^[0-9a-f]{64}$/i },
  baja: { ruta: RUTA_BAJA, forma: /^[0-9a-f]{96}$/i },
};

const tokens: Record<EnlaceConToken, string | null> = { verificar: null, baja: null };
const entregados: Record<EnlaceConToken, boolean> = { verificar: false, baja: false };

/**
 * `null` si la dirección no es la de ese enlace; `''` si lo es pero el token no
 * tiene la forma esperada; el token en minúsculas si está bien.
 */
export function extraerToken(pathname: string, search: string, enlace: EnlaceConToken = 'verificar'): string | null {
  const { ruta, forma } = ENLACES[enlace];
  if (pathname.replace(/\/+$/, '').toLowerCase() !== ruta) return null;
  try {
    // LEG B2: el servidor pasa de `t` a `token`; se aceptan los dos (gana `token`).
    const q = new URLSearchParams(search);
    const t = q.get('token') ?? q.get('t') ?? '';
    return forma.test(t) ? t.toLowerCase() : '';
  } catch {
    return '';
  }
}

export function capturarTokenVerificacion(): void {
  if (!LEGAL_TIENDA_ENABLED || typeof window === 'undefined') return;
  try {
    for (const enlace of ['verificar', 'baja'] as const) {
      const t = extraerToken(window.location.pathname, window.location.search, enlace);
      if (t === null) continue;
      tokens[enlace] = t || null;
      if (window.location.search || window.location.hash) {
        window.history.replaceState(window.history.state, '', ENLACES[enlace].ruta);
      }
      return;
    }
  } catch {
    /* nunca romper el arranque */
  }
}

function tomar(enlace: EnlaceConToken): string | null {
  if (entregados[enlace]) return null;
  entregados[enlace] = true;
  const t = tokens[enlace];
  tokens[enlace] = null;
  return t;
}

/**
 * Entrega el token UNA sola vez (el efecto doble de StrictMode no lo consume dos
 * veces: la segunda llamada devuelve null y la página conserva su primera promesa).
 */
export function tomarTokenVerificacion(): string | null {
  return tomar('verificar');
}

/** Igual, para el enlace de baja. La página lo conserva en memoria mientras está abierta. */
export function tomarTokenBaja(): string | null {
  return tomar('baja');
}

/** Sólo para pruebas. */
export function _reiniciarTokenVerificacion(): void {
  for (const enlace of ['verificar', 'baja'] as const) {
    tokens[enlace] = null;
    entregados[enlace] = false;
  }
}
