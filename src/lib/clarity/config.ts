// CLARITY · techo de build (CLARITY V1, multiempresa).
//
// Todo nace APAGADO. El build sólo decide si la tienda PUEDE usar Clarity:
//
//   VITE_CLARITY_ENABLED=1              techo general (sin esto no se instala nada)
//   VITE_CLARITY_BUSQUEDA_RESUELTA=1    política del buscador aprobada (CLARITY-0.1 D5)
//
// QUÉ tienda lo usa y con QUÉ proyecto ya no viene del build: lo decide el servidor
// para el host de este documento (public.clarity_config_tienda, migración 20261233),
// que es la ÚNICA fuente de activación. La llave vieja settings.clarity del payload
// y las variables VITE_CLARITY_PROJECT_ID / VITE_CLARITY_ALLOWED del piloto ya no
// encienden nada.

export interface ConfigClarity {
  habilitado: boolean;
  busquedaResuelta: boolean;
}

type Entorno = Record<string, string | boolean | undefined>;

/** El ID de proyecto que acepta el servidor (y que viaja dentro de una URL). */
export const PROJECT_ID = /^[a-z0-9]{8,12}$/;

const activo = (v: unknown) => v === '1' || v === 'true' || v === true;

export function leerConfigClarity(env: Entorno): ConfigClarity {
  return {
    habilitado: activo(env.VITE_CLARITY_ENABLED),
    busquedaResuelta: activo(env.VITE_CLARITY_BUSQUEDA_RESUELTA),
  };
}
