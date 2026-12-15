/**
 * LEG-6 · Cumplimiento comercial en la tienda (leyenda de precio sin impuestos nacionales,
 * CFT/TEA junto a las cuotas y casilla aparte para recibir novedades).
 *
 * Todo sale de la RPC pública `leg_comercial_tienda(host)` (ERP, migración 20261248):
 *  - responde NULL si ProCurva no lo abrió para el comercio, si el comercio no cargó nada o si
 *    el texto que ve el comprador todavía no tiene revisión jurídica. Con NULL la tienda queda
 *    EXACTAMENTE como hoy.
 *  - cada bloque viene solo si está completo: la tienda no arma textos legales ni supone
 *    alícuotas o tasas. Lo único que hace es una cuenta de presentación (precio / (1 + %)).
 *
 * Detrás de `VITE_LEG_COMERCIAL=1` (apagado por defecto): sin la bandera no se pide nada al
 * servidor y ningún componente dibuja nada. Con la bandera, la lectura es diferida (después
 * del pintado, sin bloquear la carga) y falla cerrado: cualquier error = sin datos.
 *
 * No toca precios, carrito, cupones, pedidos ni cobros.
 */
import { formatPrice } from './utils';
import { hostDeLaTienda } from './hostTienda';

export const LEG_COMERCIAL_ENABLED: boolean = import.meta.env?.VITE_LEG_COMERCIAL === '1';

export interface LegImpuestos { alicuotaPct: number; leyenda: string }
export interface LegFinanciacion { sinInteres: boolean; cftPct: number | null; teaPct: number | null }
export interface LegMarketing { texto: string; version: string }
export interface LegComercial {
  impuestos: LegImpuestos | null;
  financiacion: LegFinanciacion | null;
  marketing: LegMarketing | null;
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const tasa = (v: unknown): number | null | undefined =>
  v === null || v === undefined ? null : typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 9999 ? v : undefined;

/**
 * Valida la respuesta del servidor campo por campo. Un bloque con algo raro se descarta entero
 * (falla cerrado); si no queda ninguno, devuelve null.
 */
export function normalizarLegComercial(raw: unknown): LegComercial | null {
  if (!esObjeto(raw)) return null;
  let impuestos: LegImpuestos | null = null;
  let financiacion: LegFinanciacion | null = null;
  let marketing: LegMarketing | null = null;

  const i = raw.impuestos;
  if (esObjeto(i) && typeof i.alicuota_pct === 'number' && Number.isFinite(i.alicuota_pct) && i.alicuota_pct > 0 && i.alicuota_pct <= 100
      && typeof i.leyenda === 'string' && i.leyenda.length >= 10 && i.leyenda.length <= 200 && i.leyenda.includes('{importe}')) {
    impuestos = { alicuotaPct: i.alicuota_pct, leyenda: i.leyenda };
  }
  const f = raw.financiacion;
  if (esObjeto(f) && typeof f.sin_interes === 'boolean') {
    const cft = tasa(f.cft_pct), tea = tasa(f.tea_pct);
    // «Sin interés» con una tasa mayor que cero es contradictorio: se descarta.
    if (cft !== undefined && tea !== undefined && !(f.sin_interes && ((cft ?? 0) > 0 || (tea ?? 0) > 0))) {
      financiacion = { sinInteres: f.sin_interes, cftPct: cft, teaPct: tea };
    }
  }
  const m = raw.marketing;
  if (esObjeto(m) && typeof m.texto === 'string' && m.texto.trim().length >= 10 && m.texto.length <= 400
      && typeof m.version === 'string' && /^v-[0-9a-f]{12}$/.test(m.version)) {
    marketing = { texto: m.texto, version: m.version };
  }
  return impuestos || financiacion || marketing ? { impuestos, financiacion, marketing } : null;
}

/** Precio sin los impuestos nacionales declarados por el comercio, redondeado al peso. */
export function precioSinImpuestos(precio: number, alicuotaPct: number): number | null {
  if (!Number.isFinite(precio) || precio <= 0 || !(alicuotaPct > 0) || alicuotaPct > 100) return null;
  return Math.round(precio / (1 + alicuotaPct / 100));
}

/** La leyenda con el importe puesto, o '' si no corresponde mostrarla. */
export function leyendaImpuestos(leg: LegComercial | null, precio: number | null | undefined): string {
  if (!leg?.impuestos || precio == null) return '';
  const sin = precioSinImpuestos(precio, leg.impuestos.alicuotaPct);
  return sin === null ? '' : leg.impuestos.leyenda.replace('{importe}', formatPrice(sin));
}

const pct = (n: number) => String(n).replace('.', ',');

/** «CFT 85,5 % · TEA 62 %» con lo que el comercio cargó; '' si no cargó tasas o declaró sin interés. */
export function tasasFinanciacion(leg: LegComercial | null): string {
  const f = leg?.financiacion;
  if (!f || f.sinInteres) return '';
  return [f.cftPct !== null ? `CFT ${pct(f.cftPct)} %` : '', f.teaPct !== null ? `TEA ${pct(f.teaPct)} %` : ''].filter(Boolean).join(' · ');
}

/**
 * El renglón de cuotas según lo que declaró el comercio. Sin bloque de financiación, o si
 * declaró que sus cuotas son sin interés, el texto queda IGUAL que hoy. Solo cuando declaró que
 * tienen costo se quita «sin interés» (también de su texto libre: no puede decir las dos cosas).
 */
export function cuotasDeclaradas(label: string, leg: LegComercial | null): string {
  const f = leg?.financiacion;
  if (!label || !f || f.sinInteres) return label;
  return label.replace(/\s+sin\s+inter[eé]s(es)?/gi, '').replace(/\s{2,}/g, ' ').trim();
}

// ── Lectura diferida (una vez por carga de página) ──────────────────────────

type Oyente = () => void;

// Copia de la última respuesta, por host y sólo por la sesión de la pestaña (sessionStorage).
// Por qué: la lectura es diferida, así que en cada página la leyenda llegaba cuando la tienda ya
// estaba pintada y empujaba 48 px lo de abajo (salto de diseño medido en la ficha). Con la copia,
// desde la segunda página de la visita la leyenda sale en el primer cuadro y no mueve nada.
// La lectura diferida no cambia: se sigue haciendo una vez por carga y pisa la copia.
// Es configuración pública del comercio (textos y tasas): no guarda nada del visitante.
// Con la llave apagada no se lee ni se escribe nada.
const CLAVE_COPIA = 'pc_leg_comercial';
const claveCopia = (): string => `${CLAVE_COPIA}:${hostDeLaTienda()}`;

function leerCopia(): LegComercial | null {
  if (!LEG_COMERCIAL_ENABLED || typeof window === 'undefined') return null;
  try {
    const crudo = window.sessionStorage.getItem(claveCopia());
    return crudo ? normalizarLegComercial(JSON.parse(crudo)) : null;
  } catch {
    return null; // sin almacenamiento o copia rota: como si no hubiera
  }
}

function guardarCopia(crudo: unknown, valido: boolean): void {
  try {
    if (valido) window.sessionStorage.setItem(claveCopia(), JSON.stringify(crudo));
    else window.sessionStorage.removeItem(claveCopia());
  } catch {
    /* sin almacenamiento: la tienda sigue igual, sólo que sin copia */
  }
}

let estado: LegComercial | null = leerCopia();
let pedido = false;
const oyentes = new Set<Oyente>();

export const leerLegComercial = (): LegComercial | null => estado;

/** Solo para pruebas y para la vista previa: fija el estado sin pasar por la red. */
export function fijarLegComercial(v: LegComercial | null): void {
  estado = v;
  oyentes.forEach((o) => o());
}

function cuandoEsteLibre(fn: () => void): void {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  const correr = () => (typeof w.requestIdleCallback === 'function' ? w.requestIdleCallback(fn, { timeout: 4000 }) : window.setTimeout(fn, 1200));
  if (document.readyState === 'complete') correr();
  else window.addEventListener('load', correr, { once: true });
}

export function suscribirLegComercial(o: Oyente): () => void {
  oyentes.add(o);
  if (LEG_COMERCIAL_ENABLED && !pedido && typeof window !== 'undefined') {
    pedido = true;
    cuandoEsteLibre(() => {
      void (async () => {
        try {
          const { supabase } = await import('./supabase');
          const { data, error } = await supabase.rpc('leg_comercial_tienda', { p_host: hostDeLaTienda() });
          if (error) return;
          const v = normalizarLegComercial(data);
          guardarCopia(data, v !== null);
          // Si el servidor dice lo mismo que la copia no se avisa a nadie (no hay nada que repintar);
          // si el comercio lo apagó, la copia se borra y la leyenda se va.
          if (JSON.stringify(v) !== JSON.stringify(estado)) fijarLegComercial(v);
        } catch {
          /* falla cerrado: sin datos, la tienda queda como siempre */
        }
      })();
    });
  }
  return () => { oyentes.delete(o); };
}

/**
 * Registra que el comprador marcó la casilla. Corre DESPUÉS del pedido o de la suscripción y
 * nunca los frena: no espera respuesta útil ni muestra errores. En la vista previa del
 * diseñador no registra nada.
 */
export async function registrarAceptacion(canal: 'email' | 'whatsapp', contacto: string, origen: 'checkout' | 'newsletter'): Promise<void> {
  const m = estado?.marketing;
  if (!LEG_COMERCIAL_ENABLED || !m || !contacto.trim()) return;
  try {
    const { isConfirmedPreview } = await import('./previewGuard');
    if (await isConfirmedPreview()) return;
    const { supabase } = await import('./supabase');
    await supabase.rpc('leg_preferencia_registrar', {
      p_host: hostDeLaTienda(), p_canal: canal, p_contacto: contacto.trim(), p_origen: origen, p_version: m.version,
    });
  } catch {
    /* el pedido o la suscripción ya quedaron hechos: esto no los afecta */
  }
}
