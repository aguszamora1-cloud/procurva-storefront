// LEG B1 · Techo de build de la información legal de la tienda.
//
// Apagado por defecto: sin VITE_LEG_TIENDA=1 la tienda no consulta ninguna RPC
// legal, no registra las rutas /legal/*, /arrepentimiento ni /privacidad/* y los
// pies quedan como estaban. Prendido, igual hace falta que el servidor tenga
// datos (comercio que confirmó, documento publicado, bandeja habilitada): sin
// datos no se muestra nada.
/** En un piloto no habilitar rutas ni consultas de otros hosts. Una lista mal formada cierra el acceso. */
export function incluyeTiendaLegal(lista: string | undefined, host: string): boolean {
  if (lista === undefined) return true; // build general histórico
  const hosts = lista.split(',').map(s => s.trim().toLowerCase());
  return hosts.every(s => s.length <= 253 && s.includes('.') && s.split('.').every(
    p => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p)
  )) && hosts.includes(host.toLowerCase());
}

export const LEGAL_TIENDA_ENABLED = import.meta.env.VITE_LEG_TIENDA === '1'
  && incluyeTiendaLegal(import.meta.env.VITE_LEG_TIENDA_HOSTS, typeof window === 'undefined' ? '' : window.location.hostname);
