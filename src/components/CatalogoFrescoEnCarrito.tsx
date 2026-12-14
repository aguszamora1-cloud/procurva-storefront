import { useEffect, useRef } from 'react';
import { useCart } from '@/context/CartContext';
import { revalidarCatalogoCritico } from '@/lib/catalogoTienda';

/**
 * Puntos críticos del catálogo en memoria (lib/catalogoTienda): abrir el carrito
 * y agregar algo releen el stock y el precio del catálogo que está a la vista,
 * en vez de confiar en la copia de hasta 30 s. No pinta nada ni toca el carrito
 * (por eso vive aparte de context/CartContext, cuya lógica no cambia): la
 * autoridad de stock y precio sigue siendo el servidor al registrar el pedido.
 *
 * Va dentro del <CartProvider> (App y TemplateApp).
 */
export function CatalogoFrescoEnCarrito(): null {
  const { isOpen, itemCount } = useCart();
  const anterior = useRef(itemCount);

  useEffect(() => {
    if (isOpen) revalidarCatalogoCritico();
  }, [isOpen]);

  // Agregar con el carrito ya abierto (complementarios, sugerencias de combo):
  // isOpen no cambia, pero sube la cantidad. Bajarla (quitar) no es crítico.
  useEffect(() => {
    if (itemCount > anterior.current) revalidarCatalogoCritico();
    anterior.current = itemCount;
  }, [itemCount]);

  return null;
}
