import { comparisonFrame } from '@/design/comparisonFrame';
/**
 * LEG A1 · Datos del comprador guardados en el navegador.
 *
 * Antes: después de cada compra se guardaban SIEMPRE nombre, teléfono, email y
 * dirección en localStorage (`procurva_checkout_customer:{companyId}`), en texto
 * plano, sin aviso y sin vencimiento.
 *
 * Ahora:
 *  - Persistente (localStorage) SÓLO si el comprador marca «Recordar mis datos en
 *    este dispositivo» (casilla desmarcada por defecto). Se guarda con fecha y
 *    vencimiento (VIGENCIA_DIAS) y se puede borrar desde el checkout.
 *  - Copia de la pestaña (sessionStorage), siempre, después de crear el pedido:
 *    es lo que necesita una compra EN CURSO (volver de Mercado Pago o GoCuotas
 *    con el pago rechazado y reintentar). sessionStorage es por pestaña y el
 *    navegador lo borra al cerrarla.
 *  - Datos guardados con el formato anterior (sin elección del comprador): se
 *    borran de localStorage siempre. Sólo con una compra en curso comprobable en
 *    la pestaña (compraEnCurso) pasan a su copia para terminarla; si no, se
 *    descartan sin usarse.
 *  - El vencimiento sólo se fija al comprar con la casilla marcada: leer o
 *    visitar la tienda nunca lo renueva. Un recuerdo vencido no autocompleta y se
 *    borra en la próxima visita (checkout o limpieza al abrir la tienda).
 *
 * VIGENCIA_DIAS es una decisión de producto (comodidad de autocompletar), no un
 * plazo legal de conservación.
 *
 * Nunca toca el carrito, el cupón, la compra pendiente del píxel ni ninguna otra
 * clave: sólo las de este módulo y la anterior del checkout.
 */

/** Datos reutilizables. Notas y horario no se guardan (son de cada pedido). */
export interface DatosComprador {
  name?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  province?: string;
  zip?: string;
  floor?: string;
}

/** Vencimiento del recuerdo persistente, en días (decisión de producto). */
export const VIGENCIA_DIAS = 90;
const DIA_MS = 24 * 60 * 60 * 1000;
const VERSION = 1;

/** Clave del formato anterior (sin elección, sin vencimiento). */
export const PREFIJO_ANTERIOR = 'procurva_checkout_customer:';
/** Recuerdo elegido por el comprador (localStorage). */
export const PREFIJO_RECORDADO = 'pc_datos_comprador:';
/** Copia de la pestaña (sessionStorage). */
export const PREFIJO_PESTANA = 'pc_datos_comprador_pestana:';

const CAMPOS: (keyof DatosComprador)[] = ['name', 'phone', 'email', 'address', 'city', 'province', 'zip', 'floor'];

/** Subconjunto de Storage que usa el módulo (inyectable para las pruebas). */
export interface Almacen {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
  readonly length: number;
  key(i: number): string | null;
}

export interface Entorno {
  local: Almacen | null;
  session: Almacen | null;
  ahora: () => number;
}

function almacen(tipo: 'localStorage' | 'sessionStorage'): Almacen | null {
  try {
    if (comparisonFrame) return null;
    return typeof window !== 'undefined' ? window[tipo] : null;
  } catch {
    return null; // Navegadores con almacenamiento bloqueado.
  }
}

export function entornoNavegador(): Entorno {
  return { local: almacen('localStorage'), session: almacen('sessionStorage'), ahora: () => Date.now() };
}

/** Sólo los campos conocidos, como texto, recortados a un largo razonable. */
export function limpiarDatos(v: unknown): DatosComprador | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const src = v as Record<string, unknown>;
  const out: DatosComprador = {};
  let alguno = false;
  for (const c of CAMPOS) {
    const x = src[c];
    if (typeof x === 'string' && x.trim() !== '') {
      out[c] = x.slice(0, 300);
      alguno = true;
    }
  }
  return alguno ? out : null;
}

function leerJson(a: Almacen | null, k: string): unknown {
  if (!a) return null;
  try {
    const raw = a.getItem(k);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function quitar(a: Almacen | null, k: string): void {
  try {
    a?.removeItem(k);
  } catch {
    /* sin almacenamiento: nada que borrar */
  }
}

function poner(a: Almacen | null, k: string, v: string): boolean {
  if (!a) return false;
  try {
    a.setItem(k, v);
    return true;
  } catch {
    return false; // Lleno o bloqueado: es sólo comodidad.
  }
}

interface Recuerdo {
  v: number;
  guardadoEn: number;
  venceEn: number;
  datos: DatosComprador;
}

function recuerdoValido(x: unknown, ahora: number): Recuerdo | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Partial<Recuerdo>;
  if (r.v !== VERSION || typeof r.venceEn !== 'number' || typeof r.guardadoEn !== 'number') return null;
  if (!(r.venceEn > ahora)) return null;
  // Un vencimiento más lejano que la vigencia no es de este código: no se respeta.
  if (r.venceEn - r.guardadoEn > VIGENCIA_DIAS * DIA_MS + DIA_MS) return null;
  const datos = limpiarDatos(r.datos);
  return datos ? { v: VERSION, guardadoEn: r.guardadoEn, venceEn: r.venceEn, datos } : null;
}

/**
 * ¿Hay una compra en curso COMPROBABLE en esta pestaña? Sólo cuenta un pedido ya
 * creado en ella: la compra pendiente del píxel (antes de ir a Mercado Pago o
 * GoCuotas), el N° de venta de la pantalla de éxito o el link de WhatsApp del
 * pedido. Un carrito con productos no alcanza.
 */
export function compraEnCurso(e: Entorno): boolean {
  const s = e.session;
  if (!s) return false;
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i) ?? '';
      if (k === 'procurva_meta_pending_purchase' || k.startsWith('order_number_') || k.startsWith('wa_order_')) return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Datos del formato anterior (guardados sin elección del comprador): se borran de
 * localStorage SIEMPRE. Sólo si hay una compra en curso comprobable en esta
 * pestaña (y la pestaña no tiene ya su copia) pasan a la copia de la pestaña para
 * terminar esa compra; si no, se descartan sin usarse.
 */
function migrarAnterior(companyId: string, e: Entorno): void {
  const kAnt = PREFIJO_ANTERIOR + companyId;
  const datos = limpiarDatos(leerJson(e.local, kAnt));
  if (datos && compraEnCurso(e) && !limpiarDatos(leerJson(e.session, PREFIJO_PESTANA + companyId))) {
    poner(e.session, PREFIJO_PESTANA + companyId, JSON.stringify(datos));
  }
  quitar(e.local, kAnt);
}

export interface Lectura {
  /** Datos para autocompletar (null = formulario vacío). */
  datos: DatosComprador | null;
  /** true = el comprador eligió recordarlos y siguen vigentes. */
  recordado: boolean;
  /** Vencimiento del recuerdo, si lo hay. */
  venceEn: number | null;
}

/**
 * Lo que el checkout usa para autocompletar. Orden: recuerdo elegido y vigente →
 * copia de la pestaña (incluye lo migrado del formato anterior) → nada.
 * Un recuerdo vencido o roto se borra.
 */
export function leerDatos(companyId: string, e: Entorno = entornoNavegador()): Lectura {
  migrarAnterior(companyId, e);
  const kRec = PREFIJO_RECORDADO + companyId;
  const crudo = leerJson(e.local, kRec);
  const rec = recuerdoValido(crudo, e.ahora());
  if (rec) return { datos: rec.datos, recordado: true, venceEn: rec.venceEn };
  if (crudo !== null) quitar(e.local, kRec);
  const pestana = limpiarDatos(leerJson(e.session, PREFIJO_PESTANA + companyId));
  return { datos: pestana, recordado: false, venceEn: null };
}

/**
 * Al crear el pedido. Siempre deja la copia de la pestaña (compra en curso).
 * Con `recordar` guarda o renueva el recuerdo persistente; sin `recordar` borra
 * el que hubiera (el comprador desmarcó la casilla).
 */
export function guardarAlComprar(companyId: string, datos: DatosComprador, recordar: boolean, e: Entorno = entornoNavegador()): void {
  const limpios = limpiarDatos(datos);
  if (limpios) poner(e.session, PREFIJO_PESTANA + companyId, JSON.stringify(limpios));
  const kRec = PREFIJO_RECORDADO + companyId;
  if (recordar && limpios) {
    const ahora = e.ahora();
    const rec: Recuerdo = { v: VERSION, guardadoEn: ahora, venceEn: ahora + VIGENCIA_DIAS * DIA_MS, datos: limpios };
    if (!poner(e.local, kRec, JSON.stringify(rec))) quitar(e.local, kRec);
  } else {
    quitar(e.local, kRec);
  }
  quitar(e.local, PREFIJO_ANTERIOR + companyId);
}

/**
 * «Borrar mis datos de este dispositivo»: el recuerdo, la copia de la pestaña y
 * el formato anterior de esta tienda. Lo que ya está escrito en el formulario
 * queda en pantalla (es la compra en curso).
 */
export function borrarDatos(companyId: string, e: Entorno = entornoNavegador()): void {
  quitar(e.local, PREFIJO_RECORDADO + companyId);
  quitar(e.local, PREFIJO_ANTERIOR + companyId);
  quitar(e.session, PREFIJO_PESTANA + companyId);
}

/**
 * Limpieza al abrir la tienda (cualquier página): pasa los datos del formato
 * anterior a la copia de la pestaña y borra los recuerdos vencidos o rotos. Sólo
 * mira claves con los prefijos de este módulo.
 */
export function limpiarAlIniciar(e: Entorno = entornoNavegador()): void {
  const local = e.local;
  if (!local) return;
  let claves: string[] = [];
  try {
    for (let i = 0; i < local.length; i++) {
      const k = local.key(i);
      if (k && (k.startsWith(PREFIJO_ANTERIOR) || k.startsWith(PREFIJO_RECORDADO))) claves.push(k);
    }
  } catch {
    claves = [];
  }
  const ahora = e.ahora();
  for (const k of claves) {
    if (k.startsWith(PREFIJO_ANTERIOR)) {
      migrarAnterior(k.slice(PREFIJO_ANTERIOR.length), e);
    } else if (!recuerdoValido(leerJson(local, k), ahora)) {
      quitar(local, k);
    }
  }
}
