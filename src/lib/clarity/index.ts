// CLARITY · orquestación (CLARITY V1, multiempresa; todo apagado por defecto).
//
// main.tsx llama a iniciarClarity() antes del router. StoreProvider avisa con
// tiendaListaParaClarity() cuando la tienda quedó resuelta desde la red, y ahí se
// le pregunta al servidor si ESTE host tiene Clarity (clarity_config_tienda: la
// única fuente de activación). ClarityLoader (dentro del router) llama a
// intentarCargaClarity() en cada cambio de ruta. El aviso de privacidad usa
// avisoCorresponde(), aceptarClarity() y rechazarClarity().
//
// Pestañas abiertas: con Clarity presente, se vuelve a preguntar al navegar (como
// mucho una vez por minuto), al volver a la pestaña y cada 5 minutos. Si el servidor
// dice que no (apagado global, pausa, desconexión, verificación vencida), se corta y
// se recarga: el documento nuevo no carga Clarity.
//
// Sin el techo de build (VITE_CLARITY_ENABLED) no se instala nada: ni listeners, ni
// envolturas del historial, ni consultas.

import { alResolverConsentimiento, avisoClarityCompatible, consentimientoActivo, consentimientoResuelto, eleccionVigente, gestorDisponible, vigenciaGestorMs } from '@/lib/consent/estado';
import { isPreviewMode } from '@/lib/previewMode';
import { leerConfigClarity, type ConfigClarity } from './config';
import { escucharConsentimientoExterno, guardarConsentimiento, leerConsentimiento, leerEleccion, leerRegistroConsentimiento, VIGENCIA_MS } from './consentimiento';
import { defensasActivas, evaluarElegibilidad, type ContextoClarity, type MotivoNoElegible } from './elegibilidad';
import { clarityPresente, cortarClarityYRecargar, estadoCarga, programarCarga } from './cargador';
import { contadoresNavegacion, documentoContaminado, instalarNavegacionSegura, revisarUrlActual } from './navegacionSegura';
import { rutaExcluida, tieneParametroSensible } from './rutas';
import { calcularEtiquetas, leerCanal, type DatosEtiquetas, type EtiquetasClarity } from './etiquetas';
import {
  alCambiarLlaveClarity, cerrarLlaveClarity, estadoLlaveClarity, fijarRespuestaClarity, llaveClarityAbierta, proyectoClarity,
} from './llave';

let config: ConfigClarity | null = null;
let ultimaEmpresa: string | null = null;
let ultimoMotivo: MotivoNoElegible | 'contaminado' | 'ruta_o_parametro' | 'ok' | null = null;
let datosEtiquetas: DatosEtiquetas | null = null;
let enviadas: Partial<EtiquetasClarity> = {};

// Consulta al servidor
const REVISION_MIN_MS = 60_000;
const REVISION_PERIODICA_MS = 5 * 60_000;
let tiendaLista = false;
let ultimaConsulta = 0;
let consultas = 0;
let erroresSeguidos = 0;
let enCurso: Promise<void> | null = null;

/** La consulta al servidor (se reemplaza sólo en las pruebas). */
type Consulta = (host: string) => Promise<{ data: unknown; error: unknown }>;
let consulta: Consulta = async (host) => {
  // Import diferido: el cliente ya está en el bundle principal (StoreProvider); así este
  // módulo no lo crea al cargarse.
  const { supabase } = await import('@/lib/supabase');
  return supabase.rpc('clarity_config_tienda', { p_host: host });
};
/** Sólo para pruebas. */
export function _usarConsultaClarity(fn: Consulta): void {
  consulta = fn;
}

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

/** Techo de build: sin esto, nada de Clarity se instala ni se consulta. */
function techo(): boolean {
  return cfg().habilitado;
}

function enmarcada(): boolean {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
}

// Un permiso anterior nunca debe adelantar la carga a la respuesta de B2.
// Si el gestor está activo rigen ambas vigencias, incluso tras recargar.
function consentimientoComportamiento() {
  if (!consentimientoResuelto() || !avisoClarityCompatible()) return null;
  if (consentimientoActivo() && (!gestorDisponible() || !eleccionVigente('comportamiento'))) return null;
  return leerConsentimiento('comportamiento');
}

function contexto(companyId: string | null): ContextoClarity {
  return {
    config: cfg(),
    llaveAbierta: llaveClarityAbierta(),
    companyId,
    consentimiento: consentimientoComportamiento(),
    vistaPrevia: isPreviewMode(),
    enmarcada: enmarcada(),
    automatizado: navigator.webdriver === true,
  };
}

/**
 * Pregunta al servidor si este host tiene Clarity. Una a la vez, como mucho una por
 * minuto salvo `forzar`. Un "no" cierra. Un error cierra si Clarity todavía no está;
 * con Clarity ya grabando, recién el segundo error seguido cierra (un corte de red
 * pasajero no recarga la página del visitante; la vigencia de 30 min la cubre el servidor).
 */
function consultarLlave(forzar = false): Promise<void> {
  if (!techo() || !tiendaLista || typeof window === 'undefined') return Promise.resolve();
  if (enCurso) return enCurso;
  const ahora = Date.now();
  if (!forzar && ahora - ultimaConsulta < REVISION_MIN_MS) return Promise.resolve();
  ultimaConsulta = ahora;
  consultas += 1;
  enCurso = (async () => {
    try {
      const { data, error } = await consulta(window.location.hostname);
      if (error) throw error;
      erroresSeguidos = 0;
      fijarRespuestaClarity(data);
    } catch {
      erroresSeguidos += 1;
      if (!clarityPresente() || erroresSeguidos >= 2) cerrarLlaveClarity();
    } finally {
      enCurso = null;
    }
  })();
  return enCurso;
}

/** ¿Corresponde inyectar AHORA, en este documento y en esta URL? */
function debeCargar(): boolean {
  const r = evaluarElegibilidad(contexto(ultimaEmpresa));
  if (!r.ok) {
    ultimoMotivo = r.motivo;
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
  if (!proyectoClarity()) {
    ultimoMotivo = 'llave_cerrada';
    return false;
  }
  ultimoMotivo = 'ok';
  return true;
}

// El servidor puede devolver el mismo proyecto durante toda la visita. Su
// renovación no prorroga el permiso del visitante, ni siquiera en una SPA.
let vence: number | undefined;
function revalidar(): void {
  if (!clarityPresente()) return;
  window.clearTimeout(vence);
  const eleccion = leerEleccion('comportamiento');
  if (!eleccion || !evaluarElegibilidad(contexto(ultimaEmpresa)).ok) {
    cortarClarityYRecargar();
    return;
  }
  const hasta = Math.min(eleccion.ts + Math.min(VIGENCIA_MS, vigenciaGestorMs() ?? VIGENCIA_MS),
    leerRegistroConsentimiento()?.c.comportamiento?.vence ?? Infinity);
  vence = window.setTimeout(revalidar, Math.min(hasta + 1 - Date.now(), 2_147_483_647));
}

export function iniciarClarity(): void {
  try {
    if (typeof window === 'undefined' || !techo() || isPreviewMode() || enmarcada()) return;
    // Desde el primer instante el documento registra si su URL tuvo alguna vez una
    // ruta o un parámetro sensible (aunque todavía no se sepa si este host tiene Clarity).
    instalarNavegacionSegura(() => defensasActivas(contexto(null)));
    if (!consentimientoResuelto()) {
      alResolverConsentimiento(() => intentarCargaClarity(ultimaEmpresa));
    }
    escucharConsentimientoExterno(revalidar); // otra pestaña revocó
    // Respuesta del servidor: al abrirse, se intenta cargar; al cerrarse con Clarity
    // presente, se corta y recarga.
    alCambiarLlaveClarity(() => {
      if (llaveClarityAbierta()) intentarCargaClarity(ultimaEmpresa);
      else revalidar();
    });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) {
        revisarUrlActual();
        revalidar(); // página restaurada desde la caché del navegador
        if (clarityPresente()) void consultarLlave(true);
      }
    });
    // Pestañas abiertas: volver a la pestaña y cada 5 minutos, sólo con Clarity presente.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && clarityPresente()) {
        revalidar();
        void consultarLlave();
      }
    });
    window.setInterval(() => {
      if (document.visibilityState === 'visible' && clarityPresente()) {
        revalidar();
        void consultarLlave(true);
      }
    }, REVISION_PERIODICA_MS);
    // Diagnóstico sin datos personales (sólo contadores y motivo), para las pruebas.
    Object.defineProperty(window, '__pcClarityDiag', {
      configurable: true,
      get: () => ({ estado: estadoCarga(), motivo: ultimoMotivo, llave: estadoLlaveClarity(), consultas, contaminado: documentoContaminado(), ...contadoresNavegacion() }),
    });
  } catch {
    /* Clarity jamás puede romper la tienda */
  }
}

/**
 * StoreProvider: la tienda quedó resuelta desde la red (no desde la caché) y está
 * publicada. Recién ahí se pregunta al servidor.
 */
export function tiendaListaParaClarity(): void {
  try {
    if (typeof window === 'undefined' || !techo() || isPreviewMode() || enmarcada()) return;
    tiendaLista = true;
    void consultarLlave(true);
  } catch {
    /* idem */
  }
}

export function intentarCargaClarity(companyId: string | null, etiquetas?: DatosEtiquetas): void {
  try {
    if (typeof window === 'undefined' || !techo()) return;
    ultimaEmpresa = companyId;
    if (etiquetas) datosEtiquetas = etiquetas;
    revisarUrlActual();
    if (clarityPresente()) {
      if (!evaluarElegibilidad(contexto(ultimaEmpresa)).ok) return revalidar();
      enviarEtiquetas();
      void consultarLlave(); // navegación con Clarity presente: ¿sigue habilitado?
      return;
    }
    if (!debeCargar()) return;
    programarCarga(proyectoClarity() as string, debeCargar, () => {
      revalidar();
      enviarEtiquetas();
    });
  } catch {
    /* idem */
  }
}

/** Para el aviso de privacidad: acepta y, si corresponde, carga. */
export function aceptarClarity(venceLeg?: number): void {
  if (!avisoClarityCompatible()) return;
  if (consentimientoActivo() && (!venceLeg || !Number.isFinite(venceLeg) || venceLeg <= Date.now())) return;
  guardarConsentimiento('comportamiento', 'granted', Date.now(), venceLeg);
  intentarCargaClarity(ultimaEmpresa);
}

/** Para el aviso de privacidad: rechaza; si Clarity estaba presente, corta y recarga. */
export function rechazarClarity(): void {
  guardarConsentimiento('comportamiento', 'denied');
  if (clarityPresente()) cortarClarityYRecargar();
}

/**
 * ¿Están activas las defensas en este documento? (techo + llave del servidor + consentimiento).
 * Con defensas activas, la entrada al checkout es por carga completa.
 */
export function defensasActivasAhora(): boolean {
  try {
    return typeof window !== 'undefined' && techo() && defensasActivas(contexto(null));
  } catch {
    return false;
  }
}

/** ¿Este host tiene Clarity? (para mostrar el aviso y el enlace del pie). Cambia con la llave. */
export function clarityDisponibleEnEsteHost(): boolean {
  try {
    return techo() && cfg().busquedaResuelta && llaveClarityAbierta() &&
      consentimientoResuelto() && avisoClarityCompatible() && (!consentimientoActivo() || gestorDisponible());
  } catch {
    return false;
  }
}

/**
 * ¿Corresponde mostrar el aviso por sí solo en esta ruta? Host con Clarity, sin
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
