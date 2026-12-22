/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_DEV_SLUG: string;
  /** Sólo desarrollo: origen del iframe de Turnstile del probador (ej. https://rosario.procurva.app). */
  readonly VITE_TRYON_FRAME_ORIGIN?: string;
  /** T6: '1' habilita las plantillas completas (lib/templateApp). Apagado por defecto. */
  readonly VITE_TEMPLATE_APPS?: string;
  /** LEG B1: "1" habilita la información legal de la tienda (pie, /legal/*, solicitudes). */
  readonly VITE_LEG_TIENDA?: string;
  readonly VITE_LEG_TIENDA_HOSTS?: string;
  /** LEG B2: '1' prende el gestor universal de consentimiento (igual manda el servidor). */
  readonly VITE_LEG_CONSENT?: string;
  /** Piloto B2: todos los hosts exactos separados por coma, sin esquema ni puerto. */
  readonly VITE_LEG_CONSENT_HOSTS?: string;
  /** LEG-6: '1' habilita la lectura del cumplimiento comercial (lib/legComercial). Apagado por defecto. */
  readonly VITE_LEG_COMERCIAL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
