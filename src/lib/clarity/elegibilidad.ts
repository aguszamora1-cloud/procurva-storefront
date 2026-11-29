// CLARITY · ¿este documento puede usar Clarity?
//
// Dos niveles:
//  - defensasActivas: el host está en la lista y hay consentimiento. Desde ahí
//    la entrada a rutas excluidas es por carga completa, AUNQUE Clarity todavía
//    no haya cargado (evita la carrera "entró al checkout por SPA y justo
//    disparó la carga diferida").
//  - evaluarElegibilidad: además, la empresa resuelta coincide con el host.

import type { ConfigClarity } from './config';
import type { EstadoConsentimiento } from './consentimiento';

export interface ContextoClarity {
  config: ConfigClarity;
  host: string;
  companyId: string | null;
  consentimiento: EstadoConsentimiento;
  vistaPrevia: boolean;
  enmarcada: boolean;
  automatizado: boolean;
}

export type MotivoNoElegible =
  | 'apagado'
  | 'sin_project_id'
  | 'busqueda_pendiente'
  | 'vista_previa'
  | 'enmarcada'
  | 'automatizado'
  | 'host_no_permitido'
  | 'sin_consentimiento'
  | 'rechazado'
  | 'sin_empresa'
  | 'empresa_no_permitida';

export type ResultadoElegibilidad = { ok: true } | { ok: false; motivo: MotivoNoElegible };

const normalizarHost = (h: string) => h.trim().toLowerCase().replace(/\.$/, '');

function previo(ctx: ContextoClarity): MotivoNoElegible | null {
  const { config } = ctx;
  if (!config.habilitado) return 'apagado';
  if (!config.projectId) return 'sin_project_id';
  if (!config.busquedaResuelta) return 'busqueda_pendiente';
  if (ctx.vistaPrevia) return 'vista_previa';
  if (ctx.enmarcada) return 'enmarcada';
  if (ctx.automatizado) return 'automatizado';
  const host = normalizarHost(ctx.host);
  if (!config.permitidos.some((p) => p.host === host)) return 'host_no_permitido';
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
  const host = normalizarHost(ctx.host);
  const company = ctx.companyId.trim().toLowerCase();
  const par = ctx.config.permitidos.some((p) => p.host === host && p.companyId === company);
  return par ? { ok: true } : { ok: false, motivo: 'empresa_no_permitida' };
}
