// CLARITY · rutas y parámetros sensibles.
//
// Rutas excluidas: en un documento con Clarity nunca se entra por SPA; se entra
// con una carga completa, y ese documento nuevo nunca carga Clarity.
// Parámetros sensibles: un documento cuya URL los tuvo alguna vez no carga
// Clarity (el historial de ese documento conserva esa URL y "Atrás" la vuelve
// a mostrar).

const RUTAS_EXCLUIDAS = [
  '/checkout', // incluye /checkout/success, /failure, /pending
  '/resena',
  // Reservadas para cuando existan.
  '/cuenta',
  '/mi-cuenta',
  '/login',
  '/registro',
  // LEG B2: formularios con datos personales del visitante (arrepentimiento,
  // solicitudes sobre datos, verificación por correo y baja de comunicaciones).
  '/arrepentimiento',
  '/privacidad',
  '/solicitudes',
  '/baja',
];

// Claves en minúsculas; la comparación ignora mayúsculas (FBCLID, Fbclid…).
// Identificadores de clic de anuncios y de mail marketing, buscador, cupón,
// datos de pedido o de pago, vista previa y cualquier dato personal que alguien
// pudiera poner en un enlace. utm_source/medium/campaign NO están (son de
// campaña); utm_term y utm_content SÍ: pueden traer la palabra buscada o texto libre.
// El panel de Clarity admite 50 parámetros (distinguen mayúsculas): esta lista
// es la red completa e independiente de lo que esté cargado allá (CLARITY-1C.2).
const PARAMETROS_SENSIBLES = new Set([
  // Anuncios y enlaces
  'fbclid', 'gclid', 'gclsrc', 'dclid', 'wbraid', 'gbraid', 'msclkid', 'ttclid',
  'twclid', 'li_fat_id', 'epik', 'sccid', 'igshid', 'srsltid', '_gl', 'mc_eid', '_kx',
  'irclickid', 'rb_clickid', 'yclid', 'utm_term', 'utm_content',
  // Mail marketing (identifican a la persona)
  '_hsenc', '_hsmi', 'mkt_tok',
  // Buscador y cupón
  'q', 'coupon',
  // Pedido, pago, reseña
  'order', 'total', 'transfer', 'method', 'token', 'payment_id', 'collection_id',
  'collection_status', 'payment_type',
  'preference_id', 'external_reference', 'merchant_order_id', 'status',
  // Vista previa del ERP (si llegan fuera de una vista previa válida)
  'pc_preview', 'preview', 'pc_template',
  // Datos personales
  'email', 'mail', 'phone', 'tel', 'telefono', 'dni', 'cuit', 'name', 'nombre',
]);

/** Ruta comparable: decodificada, en minúsculas, sin barras dobles ni barra final. */
export function normalizarRuta(pathname: string): string {
  let p = pathname || '/';
  try {
    p = decodeURIComponent(p);
  } catch {
    /* codificación inválida: se compara tal cual */
  }
  p = p.toLowerCase().replace(/\/{2,}/g, '/');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p.startsWith('/') ? p : `/${p}`;
}

/** React Router v6 no distingue mayúsculas: `/Checkout` abre el checkout. */
export function rutaExcluida(pathname: string): boolean {
  const p = normalizarRuta(pathname);
  return RUTAS_EXCLUIDAS.some((r) => p === r || p.startsWith(`${r}/`));
}

function clavesSensibles(texto: string): boolean {
  if (!texto) return false;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(texto);
  } catch {
    return true; // ilegible: se trata como sensible
  }
  for (const k of params.keys()) {
    if (PARAMETROS_SENSIBLES.has(k.trim().toLowerCase())) return true;
  }
  return false;
}

/** ¿La query o el hash traen algún parámetro sensible? */
export function tieneParametroSensible(search: string, hash = ''): boolean {
  if (clavesSensibles(search.replace(/^\?/, ''))) return true;
  // Un hash con forma de parámetros (#token=…) se trata igual que la query.
  const h = hash.replace(/^#/, '');
  return h.includes('=') && clavesSensibles(h);
}

/** Destino que nunca debe compartir documento con Clarity (sólo rutas). */
export function destinoExcluido(url: URL): boolean {
  return rutaExcluida(url.pathname);
}

/** URL que impide (o corta) Clarity en este documento: ruta o parámetros. */
export function urlSensible(url: URL): boolean {
  return rutaExcluida(url.pathname) || tieneParametroSensible(url.search, url.hash);
}
