// CLARITY · orquestación del piloto (CLARITY-1A, todo apagado por defecto).
//
// main.tsx llama a iniciarClarity() antes del router. ClarityLoader (dentro del
// router) llama a intentarCargaClarity() cuando la tienda está resuelta y en cada
// cambio de ruta; también se intenta cuando llega la llave de la tienda
// (llave.ts, apagado de emergencia). El aviso de privacidad
// (components/AvisoPrivacidad) usa avisoCorresponde(), aceptarClarity() y
// rechazarClarity().
//
// En cualquier tienda o host que no esté en la lista, iniciarClarity() no instala
// nada: ni listeners ni envolturas del historial.

import { isPreviewMode } from '@/lib/previewMode';
import { leerConfigClarity, type ConfigClarity } from './config';
import { escucharConsentimientoExterno, guardarConsentimiento, leerConsentimiento } from './consentimiento';
import { defensasActivas, evaluarElegibilidad, type ContextoClarity, type MotivoNoElegible } from './elegibilidad';
import { clarityPresente, cortarClarityYRecargar, estadoCarga, programarCarga } from './cargador';
import { contadoresNavegacion, documentoContaminado, instalarNavegacionSegura, revisarUrlActual } from './navegacionSegura';
import { rutaExcluida, tieneParametroSensible } from './rutas';
import { calcularEtiquetas, leerCanal, type DatosEtiquetas, type EtiquetasClarity } from './etiquetas';
import { alCambiarLlaveClarity, estadoLlaveClarity, llaveClarityAbierta } from './llave';

let config: ConfigClarity | null = null;
let ultimaEmpresa: string | null = null;
let ultimoMotivo: MotivoNoElegible | 'llave_cerrada' | 'contaminado' | 'ruta_o_parametro' | 'ok' | null = null;
let datosEtiquetas: DatosEtiquetas | null = null;
let enviadas: Partial<EtiquetasClarity> = {};

/** Manda a Clarity sólo las etiquetas que cambiaron (D11: valores de listas cerradas). */
function enviarEtiquetas(): void {
  try {
    if (!datosEtiquetas || !clarityPresente() || typeof window.clarity !== 'function') return;
    const actuales = calcularEtiquetas(datosEtiquetas, leerCanal());
    for (const [k, v] of Object.entries(actuales) as [keyof EtiquetasClarity, string][]) {
      if (enviadas[k] === v) continue;
      window.clarity('set', k, v);
      enviadas = { ...enviadas, [k]: v };
    }
  } catch {
    /* una etiqueta nunca rompe la tienda */
  }
}

function cfg(): ConfigClarity {
  if (!config) config = leerConfigClarity(import.meta.env as Record<string, string | undefined>);
  return config;
}

function enmarcada(): boolean {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
}

function contexto(companyId: string | null): ContextoClarity {
  return {
    config: cfg(),
    host: window.location.hostname,
    companyId,
    consentimiento: leerConsentimiento('comportamiento'),
    vistaPrevia: isPreviewMode(),
    enmarcada: enmarcada(),
    automatizado: navigator.webdriver === true,
  };
}

function hostEnLista(): boolean {
  const c = cfg();
  if (!c.habilitado || !c.projectId) return false;
  const host = window.location.hostname.toLowerCase();
  return c.permitidos.some((p) => p.host === host);
}

/** ¿Corresponde inyectar AHORA, en este documento y en esta URL? */
function debeCargar(): boolean {
  const r = evaluarElegibilidad(contexto(ultimaEmpresa));
  if (!r.ok) {
    ultimoMotivo = r.motivo;
    return false;
  }
  // Apagado de emergencia (llave.ts): sin "activo" en el payload fresco, no carga.
  if (!llaveClarityAbierta()) {
    ultimoMotivo = 'llave_cerrada';
    return false;
  }
  if (documentoContaminado()) {
    ultimoMotivo = 'contaminado';
    return false;
  }
  if (rutaExcluida(window.location.pathname) || tieneParametroSensible(window.location.search, window.location.hash)) {
    ultimoMotivo = 'ruta_o_parametro';
    return false;
  }
  ultimoMotivo = 'ok';
  return true;
}

/** Si Clarity está presente y ya no corresponde (revocó, venció), se corta. */
function revalidar(): void {
  if (clarityPresente() && (!llaveClarityAbierta() || !evaluarElegibilidad(contexto(ultimaEmpresa)).ok)) cortarClarityYRecargar();
}

export function iniciarClarity(): void {
  try {
    if (typeof window === 'undefined' || !hostEnLista()) return;
    instalarNavegacionSegura(() => defensasActivas(contexto(null)));
    escucharConsentimientoExterno(revalidar); // otra pestaña revocó
    // Llave de la tienda: al abrirse con el payload fresco, se intenta cargar; si
    // se cierra con Clarity presente, se corta y recarga.
    alCambiarLlaveClarity(() => {
      if (llaveClarityAbierta()) intentarCargaClarity(ultimaEmpresa);
      else revalidar();
    });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) {
        revisarUrlActual();
        revalidar(); // página restaurada desde la caché del navegador
      }
    });
    // Diagnóstico sin datos personales (sólo contadores y motivo), para las pruebas.
    Object.defineProperty(window, '__pcClarityDiag', {
      configurable: true,
      get: () => ({ estado: estadoCarga(), motivo: ultimoMotivo, llave: estadoLlaveClarity(), contaminado: documentoContaminado(), ...contadoresNavegacion() }),
    });
  } catch {
    /* Clarity jamás puede romper la tienda */
  }
}

export function intentarCargaClarity(companyId: string | null, etiquetas?: DatosEtiquetas): void {
  try {
    if (typeof window === 'undefined' || !hostEnLista()) return;
    ultimaEmpresa = companyId;
    if (etiquetas) datosEtiquetas = etiquetas;
    revisarUrlActual();
    if (clarityPresente()) {
      enviarEtiquetas();
      return;
    }
    if (!debeCargar()) return;
    programarCarga(cfg().projectId as string, debeCargar, enviarEtiquetas);
  } catch {
    /* idem */
  }
}

/** Para el aviso de privacidad: acepta y, si corresponde, carga. */
export function aceptarClarity(): void {
  guardarConsentimiento('comportamiento', 'granted');
  intentarCargaClarity(ultimaEmpresa);
}

/** Para el aviso de privacidad: rechaza; si Clarity estaba presente, corta y recarga. */
export function rechazarClarity(): void {
  guardarConsentimiento('comportamiento', 'denied');
  if (clarityPresente()) cortarClarityYRecargar();
}

/**
 * ¿Están activas las defensas en este documento? (host en la lista + consentimiento).
 * Con defensas activas, la entrada al checkout es por carga completa.
 */
export function defensasActivasAhora(): boolean {
  try {
    return typeof window !== 'undefined' && hostEnLista() && defensasActivas(contexto(null));
  } catch {
    return false;
  }
}

/** ¿Este host está habilitado para el piloto? (para mostrar el aviso y el enlace del pie). */
export function clarityDisponibleEnEsteHost(): boolean {
  try {
    return hostEnLista() && cfg().busquedaResuelta;
  } catch {
    return false;
  }
}

/**
 * ¿Corresponde mostrar el aviso por sí solo en esta ruta? Host del piloto, sin
 * vista previa ni iframe, fuera de checkout y reseñas (ahí Clarity nunca carga y
 * el aviso no debe tapar el pago). Reabrirlo desde el pie no pasa por acá.
 */
export function avisoCorresponde(pathname: string): boolean {
  try {
    return clarityDisponibleEnEsteHost() && !isPreviewMode() && !enmarcada() && !rutaExcluida(pathname);
  } catch {
    return false;
  }
}
