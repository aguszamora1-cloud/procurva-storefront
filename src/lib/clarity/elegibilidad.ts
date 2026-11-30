// CLARITY · ¿este documento puede usar Clarity?
//
// Dos niveles:
//  - defensasActivas: techo de build, llave del servidor abierta para este host
//    y consentimiento. Desde ahí la entrada a rutas excluidas es por carga
//    completa, AUNQUE Clarity todavía no haya cargado (evita la carrera "entró al
//    checkout por SPA y justo disparó la carga diferida").
//  - evaluarElegibilidad: además, la tienda está resuelta.
//
// Qué empresa y qué proyecto ya no se comparan acá: el servidor resuelve el host a
// su empresa y sólo devuelve el proyecto de ESA empresa (clarity_config_tienda).

import type { ConfigClarity } from './config';
import type { EstadoConsentimiento } from './consentimiento';

export interface ContextoClarity {
  config: ConfigClarity;
  llaveAbierta: boolean;
  companyId: string | null;
  consentimiento: EstadoConsentimiento;
  vistaPrevia: boolean;
  enmarcada: boolean;
  automatizado: boolean;
}

export type MotivoNoElegible =
  | 'apagado'
  | 'busqueda_pendiente'
  | 'vista_previa'
  | 'enmarcada'
  | 'automatizado'
  | 'llave_cerrada'
  | 'sin_consentimiento'
  | 'rechazado'
  | 'sin_empresa';

export type ResultadoElegibilidad = { ok: true } | { ok: false; motivo: MotivoNoElegible };

function previo(ctx: ContextoClarity): MotivoNoElegible | null {
  const { config } = ctx;
  if (!config.habilitado) return 'apagado';
  if (!config.busquedaResuelta) return 'busqueda_pendiente';
  if (ctx.vistaPrevia) return 'vista_previa';
  if (ctx.enmarcada) return 'enmarcada';
  if (ctx.automatizado) return 'automatizado';
  if (!ctx.llaveAbierta) return 'llave_cerrada';
  if (ctx.consentimiento === 'denied') return 'rechazado';
  if (ctx.consentimiento !== 'granted') return 'sin_consentimiento';
  return null;
}

export function defensasActivas(ctx: ContextoClarity): boolean {
  return previo(ctx) === null;
}

export function evaluarElegibilidad(ctx: ContextoClarity): ResultadoElegibilidad {
  const m = previo(ctx);
  if (m) return { ok: false, motivo: m };
  if (!ctx.companyId) return { ok: false, motivo: 'sin_empresa' };
  return { ok: true };
}
