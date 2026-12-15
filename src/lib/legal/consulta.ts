// LEG B1 · Las tres lecturas de la información legal y su validación. Este
// módulo baja aparte, recién cuando la tienda consulta (después del pintado):
// nada de esto pesa en la carga inicial.

import { leerDatosVendedor, leerDocumentos, leerSolicitudesTienda } from './datos';
import type { InfoLegal } from './fuente';

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;

let rpc: Rpc = async (fn, args) => {
  const { supabase } = await import('@/lib/supabase');
  return supabase.rpc(fn, args);
};

async function leer(fn: string, host: string): Promise<unknown> {
  try {
    const { data, error } = await rpc(fn, { p_host: host });
    return error ? null : data;
  } catch {
    return null;
  }
}

/** Cada lectura falla cerrada por separado. Sin host no consulta. */
export async function consultarInfoLegal(host: string): Promise<InfoLegal> {
  const [vendedor, documentos, solicitudes] = host
    ? await Promise.all([leer('leg_datos_tienda', host), leer('leg_documentos_tienda', host), leer('leg_solicitudes_tienda', host)])
    : [null, null, null];
  return {
    lista: true,
    vendedor: leerDatosVendedor(vendedor),
    documentos: leerDocumentos(documentos),
    solicitudes: leerSolicitudesTienda(solicitudes),
  };
}

/** Sólo para pruebas. */
export function _usarRpcLegal(fn: Rpc): void {
  rpc = fn;
}
