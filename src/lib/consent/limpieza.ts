// LEG B2 · Al rechazar o revocar una categoría (modo activo): se le avisa a cada
// herramienta ya cargada y se borra lo que esa categoría había guardado en este
// navegador, hasta donde un sitio puede hacerlo. Lo que guardó un tercero en su
// propio dominio no está al alcance de la tienda.
//
// Baja en el chunk del gestor: una tienda sin gestor no descarga nada de esto.

/** Cookies propias de cada categoría (las crean el píxel de Meta y la etiqueta de Google). */
const COOKIES: Record<'analitica' | 'publicidad', RegExp> = {
  analitica: /^(_ga|_ga_.+|_gid|_gat.*)$/,
  publicidad: /^(_fbp|_fbc|_gcl_.+|_gac_.+|_ttp|_tt_.+)$/,
};

const ALMACEN: Record<'analitica' | 'publicidad', { local: string[]; sesion: string[] }> = {
  analitica: { local: ['pc_vid'], sesion: [] },
  publicidad: {
    local: ['pc_attr_last', 'pc_attr_first', 'procurva_meta_tracked_purchases'],
    sesion: ['procurva_meta_pending_purchase'],
  },
};

function dominios(): string[] {
  const partes = window.location.hostname.split('.');
  const lista = ['', window.location.hostname];
  for (let i = 0; i < partes.length - 1; i += 1) lista.push(`.${partes.slice(i).join('.')}`);
  return lista;
}

function borrarCookies(patron: RegExp): void {
  const nombres = document.cookie
    .split(';')
    .map((c) => c.split('=')[0]?.trim())
    .filter((n): n is string => !!n && patron.test(n));
  for (const n of nombres) {
    for (const d of dominios()) {
      document.cookie = `${n}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d ? `; domain=${d}` : ''}`;
    }
  }
}

type Llamable = (...a: unknown[]) => void;

/** Estado de consentimiento para la etiqueta de Google (Consent Mode v2). */
export function consentimientoGoogle(analitica: boolean, publicidad: boolean): Record<string, 'granted' | 'denied'> {
  const p = publicidad ? 'granted' : 'denied';
  return { analytics_storage: analitica ? 'granted' : 'denied', ad_storage: p, ad_user_data: p, ad_personalization: p };
}

/** Avisa a las herramientas ya cargadas en este documento. No carga ninguna. */
export function avisarHerramientas(analitica: boolean, publicidad: boolean): void {
  try {
    const w = window as unknown as { fbq?: Llamable; gtag?: Llamable };
    if (typeof w.fbq === 'function') w.fbq('consent', publicidad ? 'grant' : 'revoke');
    if (typeof w.gtag === 'function') w.gtag('consent', 'update', consentimientoGoogle(analitica, publicidad));
  } catch {
    /* una herramienta de terceros nunca rompe la tienda */
  }
}

/** Borra lo guardado por una categoría rechazada. `conVisitante`: si `pc_vid` depende de `analitica`. */
export function limpiarCategoria(categoria: 'analitica' | 'publicidad', conVisitante = true): void {
  try {
    borrarCookies(COOKIES[categoria]);
  } catch {
    /* cookies inaccesibles */
  }
  for (const k of ALMACEN[categoria].local) {
    if (k === 'pc_vid' && !conVisitante) continue;
    try {
      window.localStorage.removeItem(k);
    } catch {
      /* almacenamiento bloqueado */
    }
  }
  for (const k of ALMACEN[categoria].sesion) {
    try {
      window.sessionStorage.removeItem(k);
    } catch {
      /* idem */
    }
  }
}
