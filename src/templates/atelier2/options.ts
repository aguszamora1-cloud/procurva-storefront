/**
 * Atelier 2 · opciones del kit (VIS-03.A.5b).
 *
 * `filters`: filtros de color, marca, segmento y precio en el catálogo.
 * APAGADO por defecto. Sólo se prende en la receta de desarrollo, entrando con:
 *
 *   ?pc_dev_tpl=atelier&pc_dev_atelier=2&pc_dev_a2_filtros=1
 *
 * Se lee una vez, al cargar el kit, y vale mientras no se recargue la página
 * (la navegación de la tienda no recarga). A propósito NO se guarda en el
 * almacenamiento del navegador: así este archivo no aparece en los detectores
 * de paridad que buscan ese almacenamiento (C2, P11.paginacion).
 *
 * Con `import.meta.env.DEV` falso (build de producción) vale `false` literal. No
 * hace falta mirar devAtelier2: este kit sólo se monta cuando ese interruptor ya
 * está prendido (TemplateApp), y no importarlo evita sumar la guarda de
 * escrituras al paquete del kit. No lee ni escribe la configuración de ninguna tienda.
 */
const PARAM = 'pc_dev_a2_filtros';

function readDevFilters(): boolean {
  try {
    return new URLSearchParams(window.location.search).get(PARAM) === '1';
  } catch {
    return false;
  }
}

export const atelier2Options = {
  filters: import.meta.env.DEV ? readDevFilters() : false,
} as const;
