// Nunca abrir el carrito o cupón persistido ni recuperar datos de checkout en un ensayo.
export const comparisonFrame =
  import.meta.env?.VITE_DESIGN_PILOT === '1' &&
  typeof window !== 'undefined' &&
  window.parent !== window &&
  new URLSearchParams(window.location.search).get('pc_preview') === '1' &&
  new URLSearchParams(window.location.search).get('comparar') === '1';
