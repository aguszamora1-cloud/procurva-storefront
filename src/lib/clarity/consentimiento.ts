// CLARITY · consentimiento del visitante.
//
// Almacén por categorías (hoy sólo "comportamiento" = Microsoft Clarity), para
// que una fase futura pueda sumar otras sin rehacer nada. Falla CERRADO: sin una
// elección válida, vigente y de esta versión del texto, no hay consentimiento.
//
// Si el navegador no deja guardar (Safari privado, almacenamiento bloqueado), la
// elección vale sólo para este documento.

// LEG B2: el gestor universal suma categorías al MISMO almacén (`pc_consent`).
// Clarity sigue leyendo y escribiendo sólo 'comportamiento'.
export type Categoria = 'comportamiento' | 'analitica' | 'publicidad' | 'almacenamiento_opcional';
export type EstadoConsentimiento = 'granted' | 'denied' | null;

export const CLAVE_CONSENTIMIENTO = 'pc_consent';
/** Versión del formato local, independiente del texto de cada categoría. */
export const VERSION_CONSENTIMIENTO = 1;
/** C04. No reutilizar permisos anteriores a la información de transferencia y fines propios. */
export const VERSION_AVISO_CLARITY = 3;
export const VIGENCIA_MS = 182 * 24 * 60 * 60 * 1000;

/**
 * LEG B2: formato 2 del mismo objeto (contrato LEG-B2 §2): suma `id` (UUID al azar,
 * seudónimo del registro en el servidor) y más categorías. Lo escribe SÓLO el
 * gestor universal (lib/consent). Clarity lee los dos formatos y, al guardar,
 * conserva el que encuentra: nunca degrada un registro 2 ni pierde su `id`.
 */
export const VERSION_CONSENTIMIENTO_B2 = 2;
const VERSIONES_VALIDAS: readonly number[] = [VERSION_CONSENTIMIENTO, VERSION_CONSENTIMIENTO_B2];

export interface Guardado {
  v: number;
  /** Sólo en el formato 2. */
  id?: string;
  c: Partial<Record<Categoria, { e: 'granted' | 'denied'; ts: number; aviso?: number; vence?: number }>>;
}

type Almacen = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

let enMemoria: Guardado | null = null;

function almacen(): Almacen | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function parsear(raw: string | null): Guardado | null {
  if (!raw) return null;
  try {
    const g = JSON.parse(raw) as Guardado;
    if (!g || typeof g !== 'object' || !VERSIONES_VALIDAS.includes(g.v) || typeof g.c !== 'object' || !g.c) return null;
    return g;
  } catch {
    return null;
  }
}

function leerGuardado(): Guardado | null {
  // Sólo existe si la última escritura no se pudo persistir. En ese caso
  // una concesión vieja en disco nunca puede prevalecer sobre el rechazo.
  if (enMemoria) return enMemoria;
  const s = almacen();
  if (s) {
    try {
      return parsear(s.getItem(CLAVE_CONSENTIMIENTO));
    } catch {
      /* sin acceso no podemos acreditar la elección anterior */
    }
  }
  return null;
}

export function leerConsentimiento(categoria: Categoria, ahora = Date.now()): EstadoConsentimiento {
  const item = leerGuardado()?.c?.[categoria];
  if (categoria === 'comportamiento' && item?.e === 'granted' && item.aviso !== VERSION_AVISO_CLARITY) return null;
  if (item?.vence !== undefined && (!Number.isFinite(item.vence) || ahora >= item.vence)) return null;
  if (!item || (item.e !== 'granted' && item.e !== 'denied')) return null;
  if (typeof item.ts !== 'number' || !Number.isFinite(item.ts)) return null;
  if (item.ts > ahora + 60_000) return null; // fecha futura: no confiable
  if (ahora - item.ts > VIGENCIA_MS) return null; // vencido: se vuelve a preguntar
  return item.e;
}

/** Elección vigente con su fecha (para "Tu elección actual" del aviso). */
export function leerEleccion(categoria: Categoria, ahora = Date.now()): { estado: 'granted' | 'denied'; ts: number } | null {
  const estado = leerConsentimiento(categoria, ahora);
  const ts = leerGuardado()?.c?.[categoria]?.ts;
  return estado && typeof ts === 'number' ? { estado, ts } : null;
}

/** Guarda la elección. Devuelve true si quedó persistida en el dispositivo. */
export function guardarConsentimiento(
  categoria: Categoria,
  estado: 'granted' | 'denied',
  ahora = Date.now(),
  vence?: number,
): boolean {
  const base = leerGuardado() ?? { v: VERSION_CONSENTIMIENTO, c: {} };
  // LEG B2: `...base` conserva el formato (1 o 2) y el `id` del registro existente.
  const aviso = categoria === 'comportamiento' && estado === 'granted' ? VERSION_AVISO_CLARITY : undefined;
  return escribirRegistroConsentimiento({ ...base, c: { ...base.c, [categoria]: { e: estado, ts: ahora, aviso, vence } } });
}

/** LEG B2: el registro completo, tal como está guardado (o en memoria). Sin validar vigencias. */
export function leerRegistroConsentimiento(): Guardado | null {
  return leerGuardado();
}

/** LEG B2: escribe el registro completo. Devuelve true si quedó persistido en el dispositivo. */
export function escribirRegistroConsentimiento(nuevo: Guardado): boolean {
  enMemoria = nuevo;
  const s = almacen();
  if (!s) return false;
  try {
    s.setItem(CLAVE_CONSENTIMIENTO, JSON.stringify(nuevo));
    enMemoria = null;
    return true;
  } catch {
    // Con cuota agotada suele seguir permitido borrar el permiso obsoleto.
    try { s.removeItem(CLAVE_CONSENTIMIENTO); } catch { /* sólo memoria */ }
    return false;
  }
}

/** Avisa cuando OTRA pestaña cambia el consentimiento. Devuelve la baja. */
export function escucharConsentimientoExterno(alCambiar: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === CLAVE_CONSENTIMIENTO || e.key === null) {
      enMemoria = null;
      alCambiar();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

/** Sólo para pruebas. */
export function _reiniciarConsentimientoEnMemoria(): void {
  enMemoria = null;
}
