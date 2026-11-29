// CLARITY · consentimiento del visitante.
//
// Almacén por categorías (hoy sólo "comportamiento" = Microsoft Clarity), para
// que una fase futura pueda sumar otras sin rehacer nada. Falla CERRADO: sin una
// elección válida, vigente y de esta versión del texto, no hay consentimiento.
//
// Si el navegador no deja guardar (Safari privado, almacenamiento bloqueado), la
// elección vale sólo para este documento.

export type Categoria = 'comportamiento';
export type EstadoConsentimiento = 'granted' | 'denied' | null;

export const CLAVE_CONSENTIMIENTO = 'pc_consent';
/** Sube cuando cambia el texto del aviso: obliga a preguntar de nuevo. */
export const VERSION_CONSENTIMIENTO = 1;
/** 6 meses (Clarity admite hasta 9). */
export const VIGENCIA_MS = 182 * 24 * 60 * 60 * 1000;

interface Guardado {
  v: number;
  c: Partial<Record<Categoria, { e: 'granted' | 'denied'; ts: number }>>;
}

type Almacen = Pick<Storage, 'getItem' | 'setItem'>;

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
    if (!g || typeof g !== 'object' || g.v !== VERSION_CONSENTIMIENTO || typeof g.c !== 'object' || !g.c) return null;
    return g;
  } catch {
    return null;
  }
}

function leerGuardado(): Guardado | null {
  const s = almacen();
  if (s) {
    try {
      const g = parsear(s.getItem(CLAVE_CONSENTIMIENTO));
      if (g) return g;
    } catch {
      /* almacenamiento inaccesible: cae a memoria */
    }
  }
  return enMemoria;
}

export function leerConsentimiento(categoria: Categoria, ahora = Date.now()): EstadoConsentimiento {
  const item = leerGuardado()?.c?.[categoria];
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
): boolean {
  const base = leerGuardado() ?? { v: VERSION_CONSENTIMIENTO, c: {} };
  const nuevo: Guardado = { v: VERSION_CONSENTIMIENTO, c: { ...base.c, [categoria]: { e: estado, ts: ahora } } };
  enMemoria = nuevo;
  const s = almacen();
  if (!s) return false;
  try {
    s.setItem(CLAVE_CONSENTIMIENTO, JSON.stringify(nuevo));
    return true;
  } catch {
    return false;
  }
}

/** Avisa cuando OTRA pestaña cambia el consentimiento. Devuelve la baja. */
export function escucharConsentimientoExterno(alCambiar: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === CLAVE_CONSENTIMIENTO || e.key === null) alCambiar();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

/** Sólo para pruebas. */
export function _reiniciarConsentimientoEnMemoria(): void {
  enMemoria = null;
}
