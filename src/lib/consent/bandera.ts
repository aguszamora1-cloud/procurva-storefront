// LEG B2 · Techo de build del gestor universal de consentimiento.
//
// Apagado por defecto: sin VITE_LEG_CONSENT=1 la tienda no consulta
// `leg_consent_config`, no cambia ninguna emisión (píxeles, analítica propia,
// atribución, Conversions API) y el aviso de Clarity queda como estaba.
// Prendido, igual manda el servidor: con el modo `apagado` (o sin la migración
// aplicada) el resultado es el mismo.
// Durante el piloto, acotar ANTES de encolar atribución y eventos. La lista
// incluye todos los dominios y subdominios del comercio (también mayorista).
// Sin lista o ante una entrada inválida consultamos al servidor como antes.
const normalizar = (host: string) => host.toLowerCase().replace(/\.+$/, '').replace(/^www\./, '');
const lista = String(import.meta.env.VITE_LEG_CONSENT_HOSTS ?? '').trim();
const hosts = lista.split(',').map(h => normalizar(h.trim()));
export const PILOTO_ACOTADO = !!lista && hosts.every(h =>
  h.length <= 253 && h.includes('.') && h.split('.').every(p => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p))
);

function consultarEnEsteHost(): boolean {
  if (!PILOTO_ACOTADO || typeof window === 'undefined') return true;
  // Un cambio de lista no debe liberar a una tienda antes protegida.
  try {
    if (window.localStorage.getItem('pc_consent_modo') === 'activo') return true;
  } catch {
    return true;
  }
  return hosts.includes(normalizar(window.location.hostname));
}

export const CONSENT_ENABLED = import.meta.env.VITE_LEG_CONSENT === '1' && consultarEnEsteHost();
