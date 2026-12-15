// LEG B1 · Techo de build de la información legal de la tienda.
//
// Apagado por defecto: sin VITE_LEG_TIENDA=1 la tienda no consulta ninguna RPC
// legal, no registra las rutas /legal/*, /arrepentimiento ni /privacidad/* y los
// pies quedan como estaban. Prendido, igual hace falta que el servidor tenga
// datos (comercio que confirmó, documento publicado, bandeja habilitada): sin
// datos no se muestra nada.
export const LEGAL_TIENDA_ENABLED = import.meta.env.VITE_LEG_TIENDA === '1';
