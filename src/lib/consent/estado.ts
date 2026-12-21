// LEG B2 · Gestor universal de consentimiento: estado y decisión.
//
// Una sola fuente para TODAS las emisiones del navegador (Meta Pixel, etiqueta de
// Google, analítica propia, atribución, Conversions API vía track-event). Cada
// emisor pregunta `permitido(categoria)` antes de cargar, guardar o enviar.
//
// Modos (los publica el servidor en `leg_consent_config`, contrato LEG-B2 §3.1):
//   apagado  la tienda se comporta como antes de B2: todo permitido, sin gestor.
//   sombra   se muestra el gestor y se registra la elección, pero nada se corta.
//   activo   sin una elección válida, vigente y concedida, la categoría no sale.
//
// Antes de conocer el modo (build prendido, respuesta en camino) nada sale: los
// emisores esperan con `alResolverConsentimiento`. Así ningún píxel puede
// adelantarse a la decisión en una tienda en modo activo.
//
// La elección vive en `pc_consent` (el mismo almacén de Clarity, formato 2). La
// categoría `comportamiento` la sigue administrando lib/clarity sin cambios.

import {
  escucharConsentimientoExterno,
  escribirRegistroConsentimiento,
  leerRegistroConsentimiento,
  leerConsentimiento,
  VERSION_AVISO_CLARITY,
  VERSION_CONSENTIMIENTO_B2,
  type Guardado,
} from '@/lib/clarity/consentimiento';
import { isPreviewMode } from '@/lib/previewMode';
import { hostDeLaTienda } from '@/lib/hostTienda';
import { CONSENT_ENABLED, PILOTO_ACOTADO } from './bandera';

export type ModoConsentimiento = 'apagado' | 'sombra' | 'activo';
/** Las que el visitante elige. `necesarias` no se guarda ni se envía. */
export type CategoriaElegible = 'analitica' | 'comportamiento' | 'publicidad';
export type OrigenEleccion = 'aviso' | 'preferencias' | 'revocacion';

export interface ConfigConsentimiento {
  modo: ModoConsentimiento;
  /** Versión que espera el servidor; si no es la compilada, falla cerrado. */
  version: number;
  vigenciaMs: number;
  analiticaPropia: 'requiere_consentimiento' | 'esencial';
}

/** Versión del gestor compilada en este bundle (contrato LEG-B2 §2, regla 5). */
export const VERSION_GESTOR = VERSION_AVISO_CLARITY;
const VIGENCIA_POR_DEFECTO_MS = 182 * 86_400_000;
const ESPERA_CONFIG_MS = 4000;
/** Último modo activo conocido: si el servidor no responde, se sigue fallando cerrado. */
const CLAVE_MODO = 'pc_consent_modo';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const APAGADO: ConfigConsentimiento = {
  modo: 'apagado',
  version: VERSION_GESTOR,
  vigenciaMs: VIGENCIA_POR_DEFECTO_MS,
  analiticaPropia: 'requiere_consentimiento',
};

// Sin el techo de build el estado nace resuelto y apagado: ninguna espera, ninguna consulta.
let config: ConfigConsentimiento | null = CONSENT_ENABLED ? null : APAGADO;
let iniciado = false;
let sinEmisiones = false;
const enEspera: Array<() => void> = [];
const oyentes = new Set<() => void>();
const TOPE_EN_ESPERA = 200;

type Pedido = (fn: string, args: Record<string, unknown>, keepalive?: boolean) => Promise<unknown>;

/** RPC pública por REST, sin crear el cliente: `keepalive` sobrevive a una recarga. */
let pedir: Pedido = async (fn, args, keepalive = false) => {
  const base = import.meta.env.VITE_SUPABASE_URL || '';
  const llave = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  const r = await fetch(`${base}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(llave ? { apikey: llave, Authorization: `Bearer ${llave}` } : {}) },
    body: JSON.stringify(args),
    keepalive,
  });
  if (!r.ok) throw new Error(`rpc ${fn} ${r.status}`);
  return r.json();
};

const host = hostDeLaTienda;

function avisar(): void {
  for (const fn of [...oyentes]) {
    try {
      fn();
    } catch {
      /* un oyente no corta a los demás */
    }
  }
}

function resolver(nueva: ConfigConsentimiento): void {
  const primera = config === null;
  config = nueva;
  try {
    if (nueva.modo === 'activo') window.localStorage.setItem(CLAVE_MODO, 'activo');
    else window.localStorage.removeItem(CLAVE_MODO);
  } catch {
    /* sin almacenamiento: cada documento vuelve a preguntar */
  }
  if (primera) {
    const pendientes = enEspera.splice(0);
    for (const fn of pendientes) {
      try {
        fn();
      } catch {
        /* una emisión nunca rompe la tienda */
      }
    }
  }
  actualizarPermisos();
}

/** Valida la respuesta de `leg_consent_config`. Cualquier forma inesperada vale «apagado». */
export function leerConfigConsentimiento(data: unknown): ConfigConsentimiento {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return APAGADO;
  const d = data as Record<string, unknown>;
  const modo = d.modo === 'sombra' || d.modo === 'activo' ? d.modo : 'apagado';
  if (modo === 'apagado' || d.gestor !== true) return APAGADO;
  const version = typeof d.version === 'number' && Number.isInteger(d.version) ? d.version : -1;
  const dias = typeof d.vigencia_dias === 'number' && d.vigencia_dias >= 1 && d.vigencia_dias <= 400 ? d.vigencia_dias : 182;
  return {
    modo,
    version,
    vigenciaMs: dias * 86_400_000,
    analiticaPropia: d.analitica_propia === 'esencial' ? 'esencial' : 'requiere_consentimiento',
  };
}

function ultimoModoActivo(): boolean {
  try {
    return window.localStorage.getItem(CLAVE_MODO) === 'activo';
  } catch {
    return false;
  }
}

/**
 * main.tsx, antes de cualquier emisión. Sin el techo de build no hace nada. En una
 * vista previa del ERP queda apagado (ahí ningún emisor trabaja).
 *
 * Si el servidor no responde: con un modo activo conocido de antes se sigue
 * fallando cerrado; si no, la tienda queda como siempre (apagado). Una RPC
 * inexistente (migración sin aplicar) es este último caso.
 */
export function iniciarConsentimiento(): void {
  if (!CONSENT_ENABLED || iniciado || typeof window === 'undefined') return;
  iniciado = true;
  let enmarcada = true;
  try {
    enmarcada = window.parent !== window;
  } catch {
    /* acceso denegado: está enmarcada */
  }
  if (isPreviewMode() || enmarcada) {
    sinEmisiones = true; // No consultar el gestor en un marco tampoco debe dar permiso.
    config = APAGADO; // sin tocar el almacenamiento
    return;
  }
  // Otra pestaña cambió la elección: los emisores de ésta se enteran.
  escucharConsentimientoExterno(actualizarPermisos);
  window.addEventListener('pageshow', (e) => { if (e.persisted) actualizarPermisos(); });
  document.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState === 'visible' && consentimientoActivo()) actualizarPermisos();
  });
  const alFallar = () => {
    if (config !== null) return;
    // En un piloto acotado tampoco asumimos permiso en una primera visita
    // sin respuesta. Versión incompatible: ni emisión ni registro a ciegas.
    if (PILOTO_ACOTADO) resolver({ ...APAGADO, modo: 'activo', version: -1 });
    else resolver(ultimoModoActivo() ? { ...APAGADO, modo: 'activo' } : APAGADO);
  };
  const tope = window.setTimeout(alFallar, ESPERA_CONFIG_MS);
  pedir('leg_consent_config', { p_host: host() })
    .then((data) => {
      window.clearTimeout(tope);
      // Una respuesta tardía (después del tope) igual corrige el estado.
      const nueva = leerConfigConsentimiento(data);
      if (PILOTO_ACOTADO && nueva.modo === 'apagado') {
        const d = data as Record<string, unknown> | null;
        if (d?.modo !== 'apagado' || d.gestor !== false) return alFallar();
      }
      resolver(nueva);
    })
    .catch(() => {
      window.clearTimeout(tope);
      alFallar();
    });
}

/** `null` mientras no se conoce el modo. */
export function modoConsentimiento(): ModoConsentimiento | null {
  return config ? config.modo : null;
}

export function consentimientoResuelto(): boolean {
  return config !== null;
}

/** Modo activo: las emisiones dependen de la elección. */
export function consentimientoActivo(): boolean {
  return config?.modo === 'activo';
}

export function vigenciaGestorMs(): number | undefined {
  return consentimientoActivo() ? config?.vigenciaMs : undefined;
}

// Las etiquetas que ya cargaron necesitan enterarse también de una baja
// desde otra pestaña o del vencimiento, aun cuando no haya navegación.
let limite: number | undefined;
let anteriores = { analitica: false, publicidad: false };
function actualizarPermisos(): void {
  if (consentimientoActivo() && gestorDisponible()) {
    const ahora = Date.now();
    const analitica = permitido('analitica');
    const publicidad = permitido('publicidad');
    const retirar = (anteriores.analitica && !analitica) || (anteriores.publicidad && !publicidad);
    anteriores = { analitica, publicidad };
    if (retirar) {
      void import('./limpieza').then(({ avisarHerramientas, limpiarCategoria }) => {
        const a = permitido('analitica'), p = permitido('publicidad');
        avisarHerramientas(a, p);
        if (!a) limpiarCategoria('analitica', analiticaPropiaRequiereConsentimiento());
        if (!p) limpiarCategoria('publicidad');
      }).catch(() => {
        // Si no se pudo cargar la limpieza, al menos retirar el permiso
        // en los emisores ya instalados. Ningún permiso se concede aquí.
        type Emisor = (...args: unknown[]) => void;
        const w = window as unknown as { fbq?: Emisor; gtag?: Emisor };
        try { w.fbq?.('consent', 'revoke'); } catch { /* Independiente de Google. */ }
        try {
          w.gtag?.('consent', 'update', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
        } catch { /* El bloqueo de los emisores propios sigue vigente. */ }
      });
    }
    window.clearTimeout(limite);
    const fechas = (['analitica', 'publicidad'] as const)
      .map(c => eleccionVigente(c, ahora)?.ts).filter((ts): ts is number => ts !== undefined);
    if (fechas.length && config) {
      const restante = Math.min(...fechas) + config.vigenciaMs + 1 - ahora;
      limite = window.setTimeout(actualizarPermisos, Math.min(restante, 2_147_483_647));
    }
  }
  avisar();
}

/** El servidor pide una versión que este bundle no conoce: no se puede registrar nada válido. */
function versionCompatible(): boolean {
  // Las categorías ajenas a Clarity conservan el texto de LEG 2.
  return !!config && (config.version === VERSION_GESTOR || config.version === VERSION_CONSENTIMIENTO_B2);
}

export function avisoClarityCompatible(): boolean {
  // Sin gestor compilado se usa el aviso propio. Con LEG nunca se retrocede
  // al aviso anterior por un timeout, una versión distinta o modo sombra.
  return !CONSENT_ENABLED || (config?.modo === 'activo' && config.version === VERSION_AVISO_CLARITY);
}

/** ¿Se muestra el gestor (aviso y preferencias)? Sombra o activo, con versión compatible. */
export function gestorDisponible(): boolean {
  return !!config && config.modo !== 'apagado' && versionCompatible();
}

export function analiticaPropiaRequiereConsentimiento(): boolean {
  return (config ?? APAGADO).analiticaPropia === 'requiere_consentimiento';
}

/** Elección vigente de una categoría, con la vigencia que publica el servidor. `null` = sin elegir. */
export function eleccionVigente(categoria: CategoriaElegible, ahora = Date.now()): { estado: 'granted' | 'denied'; ts: number } | null {
  if (categoria === 'comportamiento' && (!avisoClarityCompatible() || !leerConsentimiento(categoria, ahora))) return null;
  const item = leerRegistroConsentimiento()?.c?.[categoria];
  if (categoria === 'comportamiento' && consentimientoActivo() && item?.e === 'granted'
      && (!Number.isFinite(item.vence) || !idConsentimiento())) return null;
  if (!item || (item.e !== 'granted' && item.e !== 'denied')) return null;
  if (typeof item.ts !== 'number' || !Number.isFinite(item.ts)) return null;
  if (item.ts > ahora + 60_000) return null;
  if (ahora - item.ts > (config ?? APAGADO).vigenciaMs) return null;
  return { estado: item.e, ts: item.ts };
}

/**
 * ¿Puede salir AHORA una emisión de esta categoría?
 *   sin resolver → no (se espera);  apagado o sombra → sí, como siempre;
 *   activo → sólo con una elección concedida, vigente y de la versión del servidor.
 */
export function permitido(categoria: 'analitica' | 'publicidad'): boolean {
  if (!config || sinEmisiones) return false;
  if (config.modo !== 'activo') return true;
  return versionCompatible() && eleccionVigente(categoria)?.estado === 'granted';
}

/** Corre `fn` ya si el modo está resuelto; si no, cuando se resuelva (como mucho ~4 s). */
export function alResolverConsentimiento(fn: () => void): void {
  if (config) {
    fn();
    return;
  }
  if (enEspera.length < TOPE_EN_ESPERA) enEspera.push(fn);
}

// Los eventos de los píxeles (fbq, gtag) que se disparan antes de conocer el modo
// no se pierden: esperan a que components/Analytics haya instalado (o decidido no
// instalar) los scripts, y recién ahí cada uno se evalúa con la elección vigente.
// Con el build apagado no hay espera: salen en el acto, como siempre.
let emisoresListos = !CONSENT_ENABLED;
const enEsperaEmisores: Array<() => void> = [];

/** Corre `fn` cuando los scripts de terceros ya se instalaron (o se decidió que no). */
export function alInstalarEmisores(fn: () => void): void {
  if (emisoresListos) {
    fn();
    return;
  }
  if (enEsperaEmisores.length < TOPE_EN_ESPERA) enEsperaEmisores.push(fn);
}

/** Lo llama components/Analytics después de instalar los scripts, con el modo ya resuelto. */
export function marcarEmisoresListos(): void {
  if (emisoresListos || !config) return;
  emisoresListos = true;
  for (const fn of enEsperaEmisores.splice(0)) {
    try {
      fn();
    } catch {
      /* una emisión nunca rompe la tienda */
    }
  }
}

/** Avisa cada cambio (modo resuelto, elección guardada, otra pestaña). Devuelve la baja. */
export function suscribirConsentimiento(fn: () => void): () => void {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

/** `pc_consent.id` para los eventos (track-event, storefront-track). Sólo con el gestor en uso. */
export function idConsentimiento(): string | undefined {
  if (!gestorDisponible()) return undefined;
  const id = leerRegistroConsentimiento()?.id;
  return typeof id === 'string' && UUID.test(id) ? id : undefined;
}

function nuevoId(): string {
  try {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    /* contexto sin randomUUID */
  }
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

let ultimaDecision = 0;
/**
 * Guarda la elección de `analitica` y `publicidad` en `pc_consent` (formato 2,
 * creando el `id` la primera vez y conservando `comportamiento` con su fecha
 * original si sigue vigente la decisión) y la registra en el servidor.
 * Sólo lib/clarity puede conceder o fechar una elección de comportamiento.
 *
 * El rechazo es inmediato. Sólo una nueva concesión de Clarity espera acuse de LEG.
 */
export function guardarEleccion(
  eleccion: { analitica: boolean; publicidad: boolean; comportamiento: boolean },
  origen: OrigenEleccion,
  ahora = Date.now(),
): Promise<number | null> {
  if (!gestorDisponible()) return Promise.resolve(null);
  const decision = ++ultimaDecision;
  const previo = leerRegistroConsentimiento();
  const id = previo?.id && UUID.test(previo.id) ? previo.id : nuevoId();
  const nuevo: Guardado = {
    v: VERSION_CONSENTIMIENTO_B2,
    id,
    c: {
      ...(previo?.c ?? {}),
      analitica: { e: eleccion.analitica ? 'granted' : 'denied', ts: ahora },
      publicidad: { e: eleccion.publicidad ? 'granted' : 'denied', ts: ahora },
    },
  };
  // Si Clarity no está disponible, el panel no invoca rechazarClarity.
  // No revivir un permiso anterior al volver a estar disponible. Dejar la
  // categoría sin elegir hasta que pueda mostrarse, sin simular una elección.
  const comportamiento = avisoClarityCompatible() && eleccion.comportamiento;
  if (!comportamiento && nuevo.c.comportamiento?.e === 'granted') {
    delete nuevo.c.comportamiento;
  }
  escribirRegistroConsentimiento(nuevo);
  const guardado = JSON.stringify(nuevo);
  const acuse = pedir(
    'leg_consent_registrar',
    {
      p_host: host(),
      p_sujeto: id,
      p_version: config!.version,
      p_categorias: { analitica: eleccion.analitica, comportamiento, publicidad: eleccion.publicidad },
      p_origen: origen,
    },
    true,
  ).then(res => {
    const r = res as { ok?: unknown; vence_en?: unknown } | null;
    if (!comportamiento || r?.ok !== true || typeof r.vence_en !== 'string' ||
        decision !== ultimaDecision || !avisoClarityCompatible() ||
        JSON.stringify(leerRegistroConsentimiento()) !== guardado) return null;
    const vence = Date.parse(r.vence_en);
    return Number.isFinite(vence) && vence > Date.now() ? vence : null;
  }).catch(() => null);
  // La decisión local ya notifica a las herramientas desde el panel.
  anteriores = { analitica: eleccion.analitica, publicidad: eleccion.publicidad };
  actualizarPermisos();
  return acuse;
}

const CLAVE_VINCULO = 'pc_consent_pedido_';

/**
 * Ata el pedido recién creado a la elección vigente (contrato §3.3). No toca el
 * pedido: es una llamada aparte, en segundo plano. Sin `id` (el visitante nunca
 * eligió) no hay nada que vincular: el servidor lo trata como sin consentimiento.
 * Se reintenta una vez en la pantalla de resultado si la primera no llegó.
 */
export function vincularPedidoConsentimiento(pedidoId: string): void {
  try {
    const id = idConsentimiento();
    if (!id || !UUID.test(pedidoId)) return;
    if (window.sessionStorage.getItem(CLAVE_VINCULO + pedidoId) === '1') return;
    void pedir('leg_consent_vincular_pedido', { p_host: host(), p_sujeto: id, p_pedido: pedidoId }, true)
      .then((r) => {
        if (r && typeof r === 'object' && (r as Record<string, unknown>).ok === true) {
          try {
            window.sessionStorage.setItem(CLAVE_VINCULO + pedidoId, '1');
          } catch {
            /* sin almacenamiento: se reintenta, el servidor acepta el primero */
          }
        }
      })
      .catch(() => {
        /* se reintenta en /checkout/success */
      });
  } catch {
    /* nunca romper el checkout */
  }
}

/** Sólo para pruebas. */
export function _usarPedidoConsentimiento(fn: Pedido): void {
  pedir = fn;
}
/** Sólo para pruebas. */
export function _fijarConfigConsentimiento(nueva: ConfigConsentimiento | null, emisores = true): void {
  if (nueva) {
    resolver(nueva);
    if (emisores) marcarEmisoresListos();
  } else {
    emisoresListos = !CONSENT_ENABLED;
    enEsperaEmisores.length = 0;
    config = null;
    iniciado = false;
    enEspera.length = 0;
  }
}
