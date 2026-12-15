// LEG · El host con el que la tienda se identifica ante las RPC públicas legales
// (`p_host`). Una sola definición para B1 (información legal y solicitudes), B2
// (consentimiento) y LEG-6 (cumplimiento comercial): el servidor lo normaliza y
// lo resuelve con `leg_resolver_host`, que no acepta puerto (en producción
// `host` y `hostname` coinciden; con un puerto de desarrollo responde «nada»).

export function hostDeLaTienda(): string {
  return typeof window === 'undefined' ? '' : window.location.host.toLowerCase();
}
