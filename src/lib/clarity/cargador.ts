// CLARITY · inyección del script oficial y revocación.
//
// - Una sola inyección por documento (id del <script> + marca en window): resiste
//   StrictMode, remontajes y llamadas repetidas.
// - Cola local: cualquier llamada a window.clarity antes de que cargue queda en
//   cola; si el script nunca llega (bloqueado, caído, colgado) la cola queda
//   inerte y nada espera su respuesta.
// - Carga diferida: después de `load` y en un momento ocioso. Justo antes de
//   inyectar se vuelve a preguntar si corresponde (la persona pudo haber
//   navegado o revocado mientras tanto).
// - ad_Storage SIEMPRE denegado: sin Microsoft Ads ni retargeting.

type ColaClarity = ((...args: unknown[]) => void) & { q?: unknown[][] };

declare global {
  interface Window {
    clarity?: ColaClarity;
    __pcClarityProgramado?: boolean;
  }
}

export const ID_SCRIPT_CLARITY = 'pc-clarity-tag';
const ORIGEN_CLARITY = 'https://www.clarity.ms/tag/';
const COOKIES_CLARITY = ['_clck', '_clsk'];

export type EstadoCarga = 'inactivo' | 'programado' | 'inyectado' | 'fallido';
let estado: EstadoCarga = 'inactivo';

export function estadoCarga(): EstadoCarga {
  return estado;
}

/** ¿Hay un script de Clarity en este documento (cargado o en camino)? */
export function clarityPresente(): boolean {
  try {
    return !!document.getElementById(ID_SCRIPT_CLARITY);
  } catch {
    return false;
  }
}

function enOcio(fn: () => void): void {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(fn, { timeout: 3000 });
  else window.setTimeout(fn, 1500);
}

function cola(): ColaClarity {
  if (typeof window.clarity !== 'function') {
    const c: ColaClarity = function (...args: unknown[]) {
      (c.q = c.q || []).push(args);
    };
    window.clarity = c;
  }
  return window.clarity as ColaClarity;
}

/**
 * Máscara global ANTES de iniciar Clarity (CLARITY-6B §3): en <body>, no en #root,
 * para cubrir también los portales (lightbox, reels, historias, outfits). Le gana al
 * modo del panel (incluso a Relaxed). No cubre título, URL ni referrer: eso lo cubren
 * las rutas excluidas y los parámetros sensibles (rutas.ts). Sin <body>, no se inyecta.
 */
export const ATRIBUTO_MASCARA = 'data-clarity-mask';
function enmascararDocumento(): boolean {
  try {
    if (!document.body) return false;
    document.body.setAttribute(ATRIBUTO_MASCARA, 'true');
    return document.body.getAttribute(ATRIBUTO_MASCARA) === 'true';
  } catch {
    return false;
  }
}

function inyectar(projectId: string): void {
  if (clarityPresente()) return;
  if (!enmascararDocumento()) {
    estado = 'fallido';
    return;
  }
  const clarity = cola();
  clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
  const s = document.createElement('script');
  s.id = ID_SCRIPT_CLARITY;
  s.async = true;
  s.src = ORIGEN_CLARITY + encodeURIComponent(projectId);
  s.onerror = () => {
    estado = 'fallido';
  };
  document.head.appendChild(s);
  estado = 'inyectado';
}

/**
 * Programa la carga (una vez por documento). `debeCargar` se evalúa en el
 * momento exacto de inyectar; si da false no se inyecta y la marca se libera
 * para que un cambio de ruta posterior pueda volver a intentarlo.
 */
export function programarCarga(projectId: string, debeCargar: () => boolean, alInyectar?: () => void): void {
  try {
    if (clarityPresente() || window.__pcClarityProgramado) return;
    window.__pcClarityProgramado = true;
    estado = 'programado';
    const disparar = () =>
      enOcio(() => {
        try {
          if (!clarityPresente() && debeCargar()) {
            inyectar(projectId);
            alInyectar?.();
          }
          else if (!clarityPresente()) estado = 'inactivo';
        } catch {
          estado = 'fallido';
        } finally {
          if (!clarityPresente()) window.__pcClarityProgramado = false;
        }
      });
    if (document.readyState === 'complete') disparar();
    else window.addEventListener('load', disparar, { once: true });
  } catch {
    estado = 'fallido';
  }
}

/** Borra las cookies propias de Clarity en el host y en sus dominios padre. */
export function borrarCookiesClarity(): void {
  try {
    const partes = window.location.hostname.split('.');
    const dominios: (string | null)[] = [null];
    for (let i = 0; i < partes.length - 1; i++) dominios.push('.' + partes.slice(i).join('.'));
    for (const nombre of COOKIES_CLARITY) {
      for (const d of dominios) {
        document.cookie = `${nombre}=; Max-Age=0; path=/${d ? `; domain=${d}` : ''}`;
      }
    }
  } catch {
    /* sin acceso a cookies: nada que borrar */
  }
}

/**
 * Corta Clarity en este documento: le avisa la revocación (borra sus cookies) y
 * recarga. `analytics_Storage: denied` solo NO alcanza: Clarity sigue en modo
 * sin cookies. Lo que garantiza el corte es la recarga: el documento nuevo no
 * inyecta nada.
 */
export function cortarClarityYRecargar(recargar: () => void = () => window.location.reload()): void {
  try {
    if (typeof window.clarity === 'function') {
      window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' });
      window.clarity('consent', false);
    }
  } catch {
    /* seguimos igual: la recarga es la garantía */
  }
  borrarCookiesClarity();
  recargar();
}
