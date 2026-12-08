// LEG B2 · Techo de build del gestor universal de consentimiento.
//
// Apagado por defecto: sin VITE_LEG_CONSENT=1 la tienda no consulta
// `leg_consent_config`, no cambia ninguna emisión (píxeles, analítica propia,
// atribución, Conversions API) y el aviso de Clarity queda como estaba.
// Prendido, igual manda el servidor: con el modo `apagado` (o sin la migración
// aplicada) el resultado es el mismo.
export const CONSENT_ENABLED = import.meta.env.VITE_LEG_CONSENT === '1';
