import { devTemplate } from '@/lib/devTemplate';
import { useClarityDisponible } from '@/lib/clarity/useDisponible';
import { RecipeApp } from '@/templates/host/RecipeApp';
import { PreviewSwitcher } from '@/templates/shared/PreviewSwitcher';
import { atelier2Recipe } from '@/templates/atelier2/recipe';

/**
 * Montaje de Atelier 2 con el host de recetas (VIS-03.A.7b, sólo desarrollo).
 *
 * La entrada (RecipeDevApp) lo carga en diferido, igual que App.tsx carga
 * TemplateApp: así los estilos de la plantilla entran al documento DESPUÉS que
 * los de Classic, en el mismo orden que cuando una tienda tiene la plantilla
 * activada. Importado de forma directa quedaban antes, y las reglas de Classic
 * de igual peso les ganaban (se veía en las flechas del carrusel de reseñas).
 *
 * Siempre es una vista previa de desarrollo: sin analítica. La única excepción
 * es el arnés de navegador, que necesita ver el montaje «como tienda activada»
 * para comprobar qué deja de salir en una vista previa: lo pide con una marca
 * que sólo puede poner código que corre antes que la página
 * (window.__pcRecipeArnes). No hay parámetro de URL para eso, y la guarda de
 * escrituras queda puesta igual.
 */
function comoTiendaActivada(): boolean {
  try {
    return (window as Window & { __pcRecipeArnes?: { activada?: boolean } }).__pcRecipeArnes?.activada === true;
  } catch {
    return false;
  }
}

export default function Atelier2Mount() {
  // La misma condición con la que el pie de Classic ofrece «Preferencias de privacidad».
  const privacyAvailable = useClarityDisponible();
  return (
    <RecipeApp
      recipe={atelier2Recipe}
      privacyAvailable={privacyAvailable}
      devPreview={!comoTiendaActivada()}
      devTools={import.meta.env.DEV && devTemplate === 'atelier' ? <PreviewSwitcher current="atelier" /> : null}
    />
  );
}
