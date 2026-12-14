import { use } from 'react';
import { devTemplate } from '@/lib/devTemplate';
import { useClarityDisponible } from '@/lib/clarity/useDisponible';
import { RecipeApp } from '@/templates/host/RecipeApp';
import { PreviewSwitcher } from '@/templates/shared/PreviewSwitcher';
import { resolveRecipe } from '@/templates/registry/recipes';
import { DEV_CATALOG, DEV_RECIPE_LOADERS, DEV_RECIPE_REF } from './devCatalog';

/**
 * Montaje por registro con el host de recetas (VIS-03.A.8, sólo desarrollo).
 *
 * Hace el camino que hará una tienda con una plantilla nueva: busca la
 * referencia (id y versión exactos) en el catálogo, encuentra su receta en la
 * tabla, la baja en diferido, comprueba que ofrece las secciones que el catálogo
 * declara y la monta con RecipeApp. La única diferencia es de dónde salen el
 * catálogo y la tabla: de dev/recipe/devCatalog (una entrada de prueba con
 * Atelier 2), porque los de la tienda están vacíos.
 *
 * La entrada (RecipeDevApp) lo carga en diferido, igual que App.tsx carga
 * TemplateApp, y la receta baja después que este módulo: así los estilos de la
 * plantilla entran al documento DESPUÉS que los de Classic y que los
 * compartidos, en el mismo orden que cuando una tienda tiene la plantilla
 * activada.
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

const registered = resolveRecipe(DEV_RECIPE_REF, DEV_CATALOG, DEV_RECIPE_LOADERS);
/** Una sola bajada por carga de la página. Si falla, lo muestra el ErrorBoundary de la entrada. */
const recipePromise = registered ? registered.load() : Promise.reject(new Error(`[recetas] ${DEV_RECIPE_REF.id}@${DEV_RECIPE_REF.version} no está en el catálogo de prueba o no tiene receta`));
recipePromise.catch(() => {});

export default function RecipeMount() {
  // La misma condición con la que el pie de Classic ofrece «Preferencias de privacidad».
  const privacyAvailable = useClarityDisponible();
  const recipe = use(recipePromise);
  return (
    <RecipeApp
      recipe={recipe}
      privacyAvailable={privacyAvailable}
      devPreview={!comoTiendaActivada()}
      devTools={import.meta.env.DEV && devTemplate === 'atelier' ? <PreviewSwitcher current="atelier" /> : null}
    />
  );
}
