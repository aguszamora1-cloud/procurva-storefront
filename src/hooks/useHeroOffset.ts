import { useLayoutEffect, type RefObject } from 'react';

/**
 * CLASSIC-FIX-01 (H5): cuánto espacio ocupa lo que está ARRIBA de la portada,
 * para que en escritorio la portada mida el alto visible menos eso y el texto y
 * el botón queden enteros en la primera pantalla.
 *
 * Se mide, no se supone: encabezado Classic, Inline o Stacked, con o sin barra
 * comercial, franja promo, vista previa o cualquier rótulo que vaya arriba. Lo
 * escribe en `--hero-offset` sobre la propia sección (globals.css: .hero-fill y
 * .hero-fit-max).
 *
 *  - Portada en la primera pantalla (empieza antes de la mitad del alto
 *    visible): se descuenta todo lo que tiene arriba.
 *  - Portada más abajo (el comercio la ordenó después de otras secciones): se
 *    descuenta sólo el encabezado que queda fijo al bajar (`--header-h`, que
 *    mide Layout), para que entre entera cuando se llega a ella.
 *
 * Corre en un layout effect: el primer pintado ya sale con el alto correcto
 * (además la tienda está tapada hasta que carga la imagen de la portada). Se
 * vuelve a medir si cambia el tamaño de la ventana o de la página, y sólo
 * escribe si el número cambió.
 */
export function useHeroOffset(ref: RefObject<HTMLElement | null>, key: unknown): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let last = -1;
    const measure = () => {
      const top = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY));
      const sticky = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 0;
      const offset = top <= window.innerHeight * 0.5 ? top : Math.round(sticky);
      if (offset !== last) {
        last = offset;
        el.style.setProperty('--hero-offset', `${offset}px`);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [ref, key]);
}
