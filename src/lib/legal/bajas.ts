// LEG B1 · Baja de comunicaciones desde el enlace de un correo o mensaje
// (contrato LEG-4, LEG-4-CONTRATO.md §2).
//
// Dos RPC públicas que nunca lanzan error por los datos del visitante. Un error
// de red o del servidor se trata como «no disponible». El token viaja en el
// cuerpo, nunca en la URL. El contacto llega enmascarado desde el servidor; si
// llegara sin máscara, no se muestra (falla cerrado).

import { isConfirmedPreview } from '@/lib/previewGuard';
import { hostDeLaTienda } from './fuente';

export type CanalBaja = 'email' | 'whatsapp';
export type Preferencia = 'alta' | 'baja';

export type ResultadoBaja =
  | { estado: 'ok'; canal: CanalBaja; contacto: string; preferencia: Preferencia }
  | { estado: 'token_invalido' }
  | { estado: 'demasiados_intentos' }
  | { estado: 'no_disponible' };

export type ResultadoAplicarBaja =
  | { estado: 'ok'; preferencia: Preferencia }
  | { estado: 'token_invalido' }
  | { estado: 'demasiados_intentos' }
  | { estado: 'no_disponible' };

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const esPreferencia = (v: unknown): v is Preferencia => v === 'alta' || v === 'baja';
const tokenValido = (t: string) => /^[0-9a-f]{96}$/i.test(t);
/** Sólo una máscara: corta, de una línea y con asteriscos. */
const mascaraValida = (v: unknown): v is string => typeof v === 'string' && v.length >= 4 && v.length <= 120 && v.includes('***') && !/[\r\n<>]/.test(v);

export function leerResultadoBaja(raw: unknown): ResultadoBaja {
  if (!esObjeto(raw)) return { estado: 'no_disponible' };
  if (raw.estado === 'token_invalido' || raw.estado === 'demasiados_intentos') return { estado: raw.estado };
  if (raw.estado !== 'ok') return { estado: 'no_disponible' };
  if ((raw.canal !== 'email' && raw.canal !== 'whatsapp') || !mascaraValida(raw.contacto) || !esPreferencia(raw.preferencia)) {
    return { estado: 'no_disponible' };
  }
  return { estado: 'ok', canal: raw.canal, contacto: raw.contacto, preferencia: raw.preferencia };
}

export function leerResultadoAplicarBaja(raw: unknown): ResultadoAplicarBaja {
  if (!esObjeto(raw)) return { estado: 'no_disponible' };
  if (raw.estado === 'token_invalido' || raw.estado === 'demasiados_intentos') return { estado: raw.estado };
  if (raw.estado === 'ok' && esPreferencia(raw.preferencia)) return { estado: 'ok', preferencia: raw.preferencia };
  return { estado: 'no_disponible' };
}

async function cliente() {
  const { supabase } = await import('@/lib/supabase');
  return supabase;
}

export async function consultarBaja(token: string): Promise<ResultadoBaja> {
  if (!tokenValido(token)) return { estado: 'token_invalido' };
  try {
    if (await isConfirmedPreview()) return { estado: 'no_disponible' };
    const s = await cliente();
    const { data, error } = await s.rpc('leg_baja_estado', { p_host: hostDeLaTienda(), p_token: token });
    return error ? { estado: 'no_disponible' } : leerResultadoBaja(data);
  } catch {
    return { estado: 'no_disponible' };
  }
}

export async function aplicarBaja(token: string, accion: Preferencia): Promise<ResultadoAplicarBaja> {
  if (!tokenValido(token)) return { estado: 'token_invalido' };
  try {
    if (await isConfirmedPreview()) return { estado: 'no_disponible' };
    const s = await cliente();
    const { data, error } = await s.rpc('leg_baja_aplicar', { p_host: hostDeLaTienda(), p_token: token, p_accion: accion });
    return error ? { estado: 'no_disponible' } : leerResultadoAplicarBaja(data);
  } catch {
    return { estado: 'no_disponible' };
  }
}
