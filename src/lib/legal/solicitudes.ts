// LEG B1 · Solicitudes del consumidor (contrato A3, LEG-A3-CONTRATO.md).
//
// Tres RPC públicas que nunca lanzan error por los datos del visitante: siempre
// devuelven { estado }. Un error de red o del servidor se trata como «no
// disponible». Nada de lo que se escribe en estos formularios viaja en la URL.

import { isConfirmedPreview } from '@/lib/previewGuard';
import { leerDocumento, type DocumentoLegal, type TipoDocumento } from './datos';
import { hostDeLaTienda } from './fuente';

export const TIPOS_SOLICITUD = ['arrepentimiento', 'acceso', 'rectificacion', 'supresion', 'baja_comunicaciones'] as const;
export type TipoSolicitud = (typeof TIPOS_SOLICITUD)[number];

export type CampoSolicitud = 'tipo' | 'nombre' | 'email' | 'telefono' | 'contacto' | 'detalle' | 'pedido' | 'datos';

export interface DatosSolicitud {
  tipo: TipoSolicitud;
  nombre: string;
  pedido?: string;
  email?: string;
  telefono?: string;
  detalle?: string;
}

export type ResultadoCrear =
  | { estado: 'ok'; codigo: string; repetida: boolean }
  | { estado: 'verificar_email' }
  | { estado: 'no_verificado' }
  | { estado: 'invalido'; campo: CampoSolicitud }
  | { estado: 'sin_pedido_no_disponible' }
  | { estado: 'demasiados_intentos' }
  | { estado: 'no_disponible' };

export type ResultadoVerificar =
  | { estado: 'ok'; codigo: string }
  | { estado: 'token_invalido' }
  | { estado: 'demasiados_intentos' }
  | { estado: 'no_disponible' };

export type EstadoSolicitud = 'recibida' | 'en_curso' | 'resuelta' | 'rechazada';

export interface SolicitudConsultada {
  codigo: string;
  tipo: TipoSolicitud;
  estado: EstadoSolicitud;
  creadaEn: string;
  venceEn: string | null;
  resueltaEn: string | null;
}

export type ResultadoEstado =
  | { estado: 'ok'; solicitud: SolicitudConsultada }
  | { estado: 'no_encontrada' }
  | { estado: 'demasiados_intentos' }
  | { estado: 'no_disponible' };

const CAMPOS: readonly CampoSolicitud[] = ['tipo', 'nombre', 'email', 'telefono', 'contacto', 'detalle', 'pedido', 'datos'];
const ESTADOS: readonly EstadoSolicitud[] = ['recibida', 'en_curso', 'resuelta', 'rechazada'];
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const codigoValido = (v: unknown): v is string => typeof v === 'string' && /^[A-Z0-9]{3,8}-[A-Z0-9]{3,8}$/.test(v);
const fecha = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);

/** Sólo los campos con contenido, todos como texto (cualquier otra clave da «inválido»). */
export function cuerpoSolicitud(d: DatosSolicitud): Record<string, string> {
  const out: Record<string, string> = { tipo: d.tipo, nombre: d.nombre.trim() };
  for (const k of ['pedido', 'email', 'telefono', 'detalle'] as const) {
    const v = d[k]?.trim();
    if (v) out[k] = v;
  }
  return out;
}

export function leerResultadoCrear(raw: unknown): ResultadoCrear {
  if (!esObjeto(raw)) return { estado: 'no_disponible' };
  switch (raw.estado) {
    case 'ok':
      return codigoValido(raw.codigo) ? { estado: 'ok', codigo: raw.codigo, repetida: raw.repetida === true } : { estado: 'no_disponible' };
    case 'invalido':
      return { estado: 'invalido', campo: CAMPOS.includes(raw.campo as CampoSolicitud) ? (raw.campo as CampoSolicitud) : 'datos' };
    case 'verificar_email':
    case 'no_verificado':
    case 'sin_pedido_no_disponible':
    case 'demasiados_intentos':
      return { estado: raw.estado };
    default:
      return { estado: 'no_disponible' };
  }
}

export function leerResultadoVerificar(raw: unknown): ResultadoVerificar {
  if (!esObjeto(raw)) return { estado: 'no_disponible' };
  if (raw.estado === 'ok') return codigoValido(raw.codigo) ? { estado: 'ok', codigo: raw.codigo } : { estado: 'no_disponible' };
  if (raw.estado === 'token_invalido' || raw.estado === 'demasiados_intentos') return { estado: raw.estado };
  return { estado: 'no_disponible' };
}

export function leerResultadoEstado(raw: unknown): ResultadoEstado {
  if (!esObjeto(raw)) return { estado: 'no_disponible' };
  if (raw.estado === 'no_encontrada' || raw.estado === 'demasiados_intentos') return { estado: raw.estado };
  if (raw.estado !== 'ok' || !esObjeto(raw.solicitud)) return { estado: 'no_disponible' };
  const s = raw.solicitud;
  const creadaEn = fecha(s.creada_en);
  if (!codigoValido(s.codigo) || !TIPOS_SOLICITUD.includes(s.tipo as TipoSolicitud) || !ESTADOS.includes(s.estado as EstadoSolicitud) || !creadaEn) {
    return { estado: 'no_disponible' };
  }
  return {
    estado: 'ok',
    solicitud: {
      codigo: s.codigo,
      tipo: s.tipo as TipoSolicitud,
      estado: s.estado as EstadoSolicitud,
      creadaEn,
      venceEn: fecha(s.vence_en),
      resueltaEn: fecha(s.resuelta_en),
    },
  };
}

async function cliente() {
  const { supabase } = await import('@/lib/supabase');
  return supabase;
}

/** Vacía la cola de correos pendientes. Sin esperar: si falla, hay un respaldo en el servidor. */
function avisarCorreo(): void {
  void cliente()
    .then((s) => s.functions.invoke('leg-solicitudes-correo', { body: { host: hostDeLaTienda() } }))
    .catch(() => {});
}

export async function crearSolicitud(datos: DatosSolicitud): Promise<ResultadoCrear> {
  try {
    if (await isConfirmedPreview()) return { estado: 'no_disponible' };
    const s = await cliente();
    const { data, error } = await s.rpc('leg_solicitud_crear', { p_host: hostDeLaTienda(), p_datos: cuerpoSolicitud(datos) });
    if (error) return { estado: 'no_disponible' };
    const r = leerResultadoCrear(data);
    if (r.estado === 'ok' || r.estado === 'verificar_email') avisarCorreo();
    return r;
  } catch {
    return { estado: 'no_disponible' };
  }
}

export async function verificarSolicitud(token: string): Promise<ResultadoVerificar> {
  if (!/^[0-9a-f]{64}$/i.test(token)) return { estado: 'token_invalido' };
  try {
    if (await isConfirmedPreview()) return { estado: 'no_disponible' };
    const s = await cliente();
    const { data, error } = await s.rpc('leg_solicitud_verificar', { p_host: hostDeLaTienda(), p_token: token });
    if (error) return { estado: 'no_disponible' };
    const r = leerResultadoVerificar(data);
    if (r.estado === 'ok') avisarCorreo();
    return r;
  } catch {
    return { estado: 'no_disponible' };
  }
}

export async function consultarSolicitud(codigo: string, contacto: string): Promise<ResultadoEstado> {
  try {
    if (await isConfirmedPreview()) return { estado: 'no_disponible' };
    const s = await cliente();
    const { data, error } = await s.rpc('leg_solicitud_estado', { p_host: hostDeLaTienda(), p_codigo: codigo.trim(), p_contacto: contacto.trim() });
    return error ? { estado: 'no_disponible' } : leerResultadoEstado(data);
  } catch {
    return { estado: 'no_disponible' };
  }
}

export async function pedirDocumento(tipo: TipoDocumento): Promise<DocumentoLegal | null> {
  try {
    const s = await cliente();
    const { data, error } = await s.rpc('leg_documento_tienda', { p_host: hostDeLaTienda(), p_tipo: tipo });
    return error ? null : leerDocumento(data, tipo);
  } catch {
    return null;
  }
}
