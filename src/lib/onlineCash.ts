// ============================================================================
// Precio de contado en la tienda online (online_cash_price_mode).
//
// Hay comercios que dan el descuento de contado SOLO en el local (showroom) y en
// la tienda online quieren cobrar precio de lista con cualquier medio (LAS POPAS,
// 14/12/2026). El precio de contado del producto (retail_price_transfer) es el
// mismo que usa el POS, así que no se puede tocar: la tienda lo ignora.
//
// Con 'card':
//  - el checkout cobra precio de tarjeta con todos los medios (Checkout.tsx,
//    `cardPricedMethod`), y el servidor espera lo mismo (precios.modo_precio y
//    combos.verificar_pedido, migración 20261344 del ERP);
//  - la tienda no muestra precio de contado ni su "% OFF" en ningún lado:
//    `getPriceInfo` no lo informa y `resolvePricePair` deja un solo precio.
//
// Singleton de módulo, igual que la moneda (lib/regional.ts): lo fija
// applyConfig en StoreProvider, también con la config cacheada, ANTES del primer
// paint. Así no hay que pasar la config a las ~20 funciones de precios.
// ============================================================================

let atCard = false;

/** Lo llama applyConfig (StoreProvider) con la config de la tienda. */
export function setOnlineCashAtCard(value: boolean): void {
  atCard = value;
}

/** ¿La tienda online cobra precio de lista también con los medios de contado? */
export function onlineCashAtCard(): boolean {
  return atCard;
}
