/**
 * Guarda de escrituras de la entrada de recetas (VIS-03.A.7b, sólo desarrollo).
 *
 * La entrada de recetas mira datos REALES de una tienda: no puede registrar
 * visitas, pedidos, pagos, suscripciones ni nada en Supabase. Usa la misma
 * guarda que las vistas previas de plantillas (lib/writeGuard, sin cambios) y
 * la instala SIEMPRE, sin depender de ningún parámetro de la URL.
 *
 * Este módulo tiene que ser el PRIMER import de RecipeDevApp: así la guarda
 * queda puesta antes de que se cree el cliente de Supabase (que captura fetch al
 * crearse). Si la vista previa de desarrollo (?pc_dev_tpl) ya la instaló desde
 * main.tsx, no se instala dos veces.
 *
 * Única salvedad, sólo para el arnés de privacidad: la guarda corta también la
 * consulta con la que la tienda pregunta si este host tiene Clarity
 * (`clarity_config_tienda`: una lectura, que no está en la lista de lectura de
 * lib/writeGuard), y sin esa respuesta el aviso de privacidad no aparece nunca.
 * Para poder probar el aviso, el consentimiento y las exclusiones, el arnés
 * pide que esa consulta, y ninguna otra, llegue a la red (donde él mismo la
 * responde con un doble). Lo pide con una marca que sólo puede poner código que
 * corre antes que la página (window.__pcRecipeArnes.clarity): no hay parámetro
 * de URL. Sin la marca, es decir en el uso normal de `npm run dev:recipe`, la
 * consulta sigue cortada y no hay aviso ni Clarity.
 */
import { blockedRequests, devTemplate } from '@/lib/devTemplate';
import { installWriteGuard } from '@/lib/writeGuard';

export const recipeBlockedRequests: string[] = devTemplate ? blockedRequests : [];

const CLARITY_CONFIG = /\/rest\/v1\/rpc\/clarity_config_tienda(\?|$)/;

function arnesPruebaClarity(): boolean {
  try {
    return (window as Window & { __pcRecipeArnes?: { clarity?: boolean } }).__pcRecipeArnes?.clarity === true;
  } catch {
    return false;
  }
}

if (typeof window !== 'undefined' && !devTemplate) {
  const direct = window.fetch.bind(window);
  installWriteGuard(recipeBlockedRequests, '[recetas]');
  if (arnesPruebaClarity()) {
    const guarded = window.fetch;
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
      return method.toUpperCase() === 'POST' && CLARITY_CONFIG.test(url) ? direct(input, init) : guarded(input, init);
    };
  }
}
