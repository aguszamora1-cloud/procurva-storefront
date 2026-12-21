// CLARITY · navegación segura hacia rutas excluidas (CLARITY-0.1 §4).
//
// En un documento con las defensas activas, la entrada a /checkout, /resena,
// etc. NUNCA es por SPA: es una carga completa, y ese documento nuevo no carga
// Clarity. Capas:
//   L1  clic en enlaces (captura en window, antes que React Router)
//   L2  navegarSeguro() para la navegación por código
//   L3  envoltura de history.pushState/replaceState (última red)
//   L5  detector: si con Clarity presente la URL queda sensible, recarga
// Además marca el documento como "contaminado" si su URL tuvo alguna vez una
// ruta o un parámetro sensible: ese documento ya no carga Clarity.

import { destinoExcluido, urlSensible } from './rutas';
import { clarityPresente } from './cargador';

export interface ContadoresNavegacion {
  l1: number;
  l2: number;
  l3: number;
  l5: number;
}

const contadores: ContadoresNavegacion = { l1: 0, l2: 0, l3: 0, l5: 0 };
let instalada = false;
let contaminado = false;
let activas: () => boolean = () => false;
// Recarga por una URL sensible YA presente en este documento (Atrás/Adelante, página
// restaurada): Clarity manda un último paquete al salir (pagehide) con location.href, que
// ahora es la URL sensible. Mientras dura esa recarga, los eventos de salida no llegan a
// Clarity (estos oyentes se instalan antes que Clarity y corren primero, en captura).
let silenciarSalida = false;
let reemplazarSinMedicion: History['replaceState'] | undefined;
const EVENTOS_SALIDA_VENTANA = ['pagehide', 'beforeunload', 'unload'] as const;
function frenarSalida(e: Event): void {
  if (silenciarSalida) e.stopImmediatePropagation();
}

function aUrl(destino: string | URL | null | undefined): URL | null {
  if (destino == null) return null;
  try {
    return new URL(String(destino), window.location.href);
  } catch {
    return null;
  }
}

function mismoOrigen(u: URL): boolean {
  return u.origin === window.location.origin;
}

export function documentoContaminado(): boolean {
  return contaminado;
}

export function contadoresNavegacion(): ContadoresNavegacion {
  return { ...contadores };
}

/**
 * Revisa la URL actual: si es sensible marca el documento, y si además Clarity
 * ya está presente, recarga (L5: no debería pasar nunca si L1-L3 funcionan).
 */
export function revisarUrlActual(): void {
  try {
    const u = new URL(window.location.href);
    if (!urlSensible(u)) return;
    contaminado = true;
    if (clarityPresente()) {
      contadores.l5 += 1;
      silenciarSalida = true;
      // Silenciar pagehide no alcanza. Durante la descarga del nuevo HTML
      // un envío periódico todavía puede leer location.href (#token, Atrás).
      // Usar el método capturado ANTES de cargar Clarity. Una ruta distinta
      // fuerza cambio de documento incluso cuando sólo cambió el fragmento.
      try {
        if (reemplazarSinMedicion) {
          reemplazarSinMedicion(null, '', u.pathname === '/' ? '/productos' : '/');
          window.location.replace(u.href);
          return;
        }
      } catch {
        // Si el navegador prohíbe reemplazar la entrada, conservar la recarga.
      }
      window.location.reload();
    }
  } catch {
    /* nunca romper la navegación */
  }
}

function alClic(e: MouseEvent): void {
  try {
    if (!activas()) return;
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const objetivo = e.target as Element | null;
    const a = objetivo && typeof objetivo.closest === 'function' ? (objetivo.closest('a[href]') as HTMLAnchorElement | null) : null;
    if (!a || a.hasAttribute('download')) return;
    const target = (a.getAttribute('target') || '').toLowerCase();
    if (target && target !== '_self') return; // pestaña nueva = documento nuevo
    const u = aUrl(a.getAttribute('href'));
    if (!u || !mismoOrigen(u) || !destinoExcluido(u)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    contadores.l1 += 1;
    window.location.assign(u.href);
  } catch {
    /* si algo falla, sigue el camino normal; L3 queda de red */
  }
}

/** L2: para `navigate('/checkout')` y similares. */
export function navegarSeguro(navigate: (to: string) => void, destino: string): void {
  try {
    const u = aUrl(destino);
    if (u && mismoOrigen(u) && destinoExcluido(u) && activas()) {
      contadores.l2 += 1;
      window.location.assign(u.href);
      return;
    }
  } catch {
    /* cae a la navegación normal */
  }
  navigate(destino);
}

function envolver(metodo: 'pushState' | 'replaceState'): void {
  const original = window.history[metodo].bind(window.history);
  window.history[metodo] = function (data: unknown, unused: string, url?: string | URL | null) {
    try {
      const u = aUrl(url ?? null);
      if (u && mismoOrigen(u)) {
        if (activas() && destinoExcluido(u)) {
          contadores.l3 += 1;
          if (metodo === 'pushState') window.location.assign(u.href);
          else window.location.replace(u.href);
          return;
        }
        if (urlSensible(u)) {
          contaminado = true;
          // Con Clarity ya grabando, la URL sensible NO puede entrar a este
          // documento (Clarity registra cada cambio de historial y sólo
          // enmascara los nombres exactos cargados en el panel). Pasa a carga
          // completa: el documento nuevo nace contaminado y Clarity no carga.
          if (clarityPresente()) {
            contadores.l3 += 1;
            if (metodo === 'pushState') window.location.assign(u.href);
            else window.location.replace(u.href);
            return;
          }
        }
      }
    } catch {
      /* ante la duda, se comporta como siempre */
    }
    return original(data, unused, url);
  } as History[typeof metodo];
}

/**
 * Se instala UNA vez, antes del router. `estanActivas` se consulta en cada
 * evento (el consentimiento puede cambiar durante la visita). Si nunca da true,
 * todo se comporta exactamente como sin esta capa.
 */
export function instalarNavegacionSegura(estanActivas: () => boolean): void {
  if (instalada || typeof window === 'undefined') return;
  instalada = true;
  activas = estanActivas;
  try {
    if (urlSensible(new URL(window.location.href))) contaminado = true;
    // Clarity registra el referrer y Microsoft no lo enmascara (sólo enmascara
    // parámetros de la URL de la página). Una pestaña abierta desde una página
    // con ?fbclid= o ?q= nace con ese referrer: ese documento tampoco carga.
    const ref = typeof document !== 'undefined' ? document.referrer : '';
    if (ref && urlSensible(new URL(ref))) contaminado = true;
  } catch {
    contaminado = true;
  }
  window.addEventListener('click', alClic, true);
  reemplazarSinMedicion = window.history.replaceState.bind(window.history);
  envolver('pushState');
  envolver('replaceState');
  // Captura: corre antes que cualquier otro oyente de popstate (Clarity, el router). Si
  // «Atrás»/«Adelante» deja una URL sensible en un documento con Clarity, el evento no
  // sigue (Clarity no llega a registrar esa URL) y se recarga.
  window.addEventListener('popstate', alVolver, true);
  window.addEventListener('hashchange', alVolver, true);
  for (const t of EVENTOS_SALIDA_VENTANA) window.addEventListener(t, frenarSalida, true);
  document.addEventListener('visibilitychange', frenarSalida, true);
}

function alVolver(e: PopStateEvent | HashChangeEvent): void {
  // Un cambio de fragmento puede disparar ambos eventos. El segundo todavía
  // contiene el valor original en newURL aunque ya esté limpia la dirección.
  if (silenciarSalida) {
    e.stopImmediatePropagation();
    return;
  }
  try {
    if (clarityPresente() && urlSensible(new URL(window.location.href))) e.stopImmediatePropagation();
  } catch {
    /* nunca romper la navegación */
  }
  revisarUrlActual();
}

/** Sólo para pruebas. */
export function _reiniciarNavegacionSegura(): void {
  instalada = false;
  contaminado = false;
  silenciarSalida = false;
  reemplazarSinMedicion = undefined;
  activas = () => false;
  contadores.l1 = contadores.l2 = contadores.l3 = contadores.l5 = 0;
}
