// CLARITY · etiquetas personalizadas (D11, CLARITY-1B).
//
// Sólo valores controlados, de listas cerradas o validados con un patrón
// estricto. Nunca texto libre, URLs, datos de compradores, identificadores
// publicitarios ni información comercial. Si un valor no pasa la validación se
// manda el valor neutro de la lista ("otra" / "ninguna"), nunca el original.

export type Modalidad = 'minorista' | 'mayorista' | 'otra';
export type TipoPagina =
  | 'inicio' | 'listado' | 'producto' | 'categorias' | 'categoria'
  | 'promo' | 'pagina' | 'carrito' | 'otra';
export type Canal = 'directo' | 'buscador' | 'social' | 'pago' | 'email' | 'referido' | 'campana';

export interface EtiquetasClarity {
  tienda: string;
  modalidad: Modalidad;
  plantilla: string;
  plantilla_version: string;
  tipo_pagina: TipoPagina;
  canal: Canal;
}

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
const ID_PLANTILLA = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;

export function etiquetaTienda(slug: unknown): string {
  const s = typeof slug === 'string' ? slug.trim().toLowerCase() : '';
  return SLUG.test(s) ? s : 'otra';
}

export function etiquetaModalidad(storeType: unknown): Modalidad {
  return storeType === 'retail' ? 'minorista' : storeType === 'wholesale' ? 'mayorista' : 'otra';
}

/** `template` ya viene validado contra el registro (resolveTemplateRef); igual se revalida. */
export function etiquetasPlantilla(template: unknown): { plantilla: string; plantilla_version: string } {
  const t = template as { id?: unknown; version?: unknown } | null;
  const id = t && typeof t.id === 'string' ? t.id.trim().toLowerCase() : '';
  const v = t && typeof t.version === 'number' && Number.isInteger(t.version) && t.version > 0 && t.version < 1000 ? t.version : 0;
  if (!ID_PLANTILLA.test(id) || !v) return { plantilla: 'ninguna', plantilla_version: 'ninguna' };
  return { plantilla: id, plantilla_version: String(v) };
}

export function etiquetaTipoPagina(pathname: string): TipoPagina {
  const p = (pathname || '/').toLowerCase().replace(/\/{2,}/g, '/').replace(/(.)\/+$/, '$1');
  if (p === '/') return 'inicio';
  if (p === '/productos') return 'listado';
  if (p === '/categorias') return 'categorias';
  if (p === '/carrito') return 'carrito';
  if (/^\/producto\/[^/]+$/.test(p)) return 'producto';
  if (/^\/categoria\/[^/]+$/.test(p)) return 'categoria';
  if (/^\/promo\/[^/]+$/.test(p)) return 'promo';
  if (/^\/pagina\/[^/]+$/.test(p)) return 'pagina';
  return 'otra';
}

// ── Canal: categoría derivada del último toque guardado por lib/attribution ──
// Se LEE el toque (pc_attr_last, vigencia 28 días); no se modifica nada. Del toque
// sólo se usa si hay o no click-id (nunca su valor), utm_medium/utm_source contra
// listas fijas y el host del referrer contra listas fijas.
const CLAVE_ULTIMO_TOQUE = 'pc_attr_last';
const VIGENCIA_TOQUE_MS = 28 * 86_400_000;
const CLICK_IDS = ['fbclid', 'gclid', 'wbraid', 'gbraid', 'ttclid'];
const MEDIOS_PAGOS = new Set(['cpc', 'ppc', 'paid', 'paid_social', 'paidsocial', 'paid-social', 'ads', 'ad', 'cpm', 'display', 'pmax', 'shopping']);
const MEDIOS_EMAIL = new Set(['email', 'e-mail', 'newsletter', 'mail']);
const MEDIOS_SOCIAL = new Set(['social', 'organic_social', 'social_organic', 'bio', 'stories', 'story', 'post']);
const RE_BUSCADOR = /(^|\.)(google|bing|yahoo|duckduckgo|ecosia|yandex|baidu)\.[a-z.]+$/;
const RE_SOCIAL = /(^|\.)(instagram|facebook|fb|tiktok|whatsapp|wa|twitter|x|t|pinterest|youtube|linkedin|threads|reddit|snapchat|messenger)\.(com|me|co|net)(\.[a-z]{2})?$/;

interface ToqueMinimo { [k: string]: unknown; at?: unknown; referrer?: unknown }

export function canalDesdeToque(toque: ToqueMinimo | null, ahora = Date.now()): Canal {
  if (!toque || typeof toque !== 'object') return 'directo';
  const at = typeof toque.at === 'string' ? Date.parse(toque.at) : NaN;
  if (!Number.isFinite(at) || ahora - at > VIGENCIA_TOQUE_MS || at - ahora > 60_000) return 'directo';
  const tiene = (k: string) => typeof toque[k] === 'string' && (toque[k] as string).trim() !== '';
  const minus = (k: string) => (tiene(k) ? (toque[k] as string).trim().toLowerCase() : '');
  if (CLICK_IDS.some(tiene)) return 'pago';
  const medio = minus('utm_medium');
  if (MEDIOS_PAGOS.has(medio)) return 'pago';
  if (MEDIOS_EMAIL.has(medio)) return 'email';
  if (MEDIOS_SOCIAL.has(medio)) return 'social';
  const ref = typeof toque.referrer === 'string' ? toque.referrer.trim().toLowerCase() : '';
  if (!tiene('utm_source') && !tiene('utm_medium') && !tiene('utm_campaign')) {
    if (!ref) return 'directo';
    if (RE_BUSCADOR.test(ref)) return 'buscador';
    if (RE_SOCIAL.test(ref)) return 'social';
    return 'referido';
  }
  const fuente = minus('utm_source');
  if (RE_SOCIAL.test(`${fuente}.com`) || ['ig', 'fb', 'meta', 'tiktok', 'whatsapp', 'wa'].includes(fuente)) return 'social';
  if (RE_BUSCADOR.test(`${fuente}.com`)) return 'buscador';
  return 'campana';
}

export function leerCanal(ahora = Date.now()): Canal {
  try {
    const raw = window.localStorage.getItem(CLAVE_ULTIMO_TOQUE);
    return canalDesdeToque(raw ? (JSON.parse(raw) as ToqueMinimo) : null, ahora);
  } catch {
    return 'directo';
  }
}

export interface DatosEtiquetas {
  slug: unknown;
  storeType: unknown;
  template: unknown;
  pathname: string;
}

export function calcularEtiquetas(d: DatosEtiquetas, canal: Canal): EtiquetasClarity {
  return {
    tienda: etiquetaTienda(d.slug),
    modalidad: etiquetaModalidad(d.storeType),
    ...etiquetasPlantilla(d.template),
    tipo_pagina: etiquetaTipoPagina(d.pathname),
    canal,
  };
}
