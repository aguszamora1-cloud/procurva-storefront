/**
 * Receta de una plantilla (VIS-03.A.7b): lo que el host de recetas necesita saber
 * para montarla. Los componentes siguen siendo los del kit (TemplateKit); la receta
 * agrega lo que el montaje decide por la plantilla y no la plantilla por su cuenta.
 *
 * No describe diseño: ni columnas, ni encabezado, ni pie. Eso es de cada plantilla.
 */
import type { TemplateKit } from '../TemplateApp';

/** Fuentes que la plantilla necesita. El host las pide con preconnect primero. */
export interface RecipeFonts {
  /** Hoja de estilos de las fuentes. Tiene que pedir `display=swap`: el texto se ve con la de respaldo mientras baja. */
  href: string;
  /** Orígenes a los que conviene conectarse antes de pedir la hoja. */
  preconnect: readonly string[];
}

export interface Recipe {
  /** Nombre de la plantilla para `data-tpl-preview` (los estilos compartidos lo usan). */
  id: string;
  kit: TemplateKit;
  fonts: RecipeFonts;
  /**
   * Primer pintado en la navegación interna:
   *  - 'retenido': las páginas anotan sus bloques (useFirstPaintGate) y el host
   *    retiene el contenido de la ruta hasta que estén, como Classic;
   *  - 'directo': las páginas todavía no anotan nada; retener sólo agregaría una
   *    espera fija en cada navegación, así que el host no retiene.
   */
  paint: 'retenido' | 'directo';
  /**
   * Quién ofrece «Preferencias de privacidad»:
   *  - 'footer': el pie de la plantilla (usePrivacyPreferences);
   *  - 'host': el host pinta un enlace mínimo debajo de la plantilla.
   */
  privacy: 'footer' | 'host';
  /**
   * Secciones propias que la plantilla ofrece al editor (A.8). Sólo las claves:
   *  - exclusive: existen sólo en esta plantilla y siempre se pintan;
   *  - optional: el comercio las puede prender o apagar.
   * Tienen que ser las mismas que declara su entrada del catálogo
   * (registry/catalog): el registro lo comprueba al cargar la receta.
   */
  sections: { exclusive: readonly string[]; optional: readonly string[] };
}
