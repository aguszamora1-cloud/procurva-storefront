import { TEMPLATE_APPS_ENABLED } from './templateApp';
import { findTemplate, parseTemplatePreview, templateAppKit } from './storeTemplates';
import { installWriteGuard } from './writeGuard';
import { TEMPLATE_CATALOG } from '@/templates/registry/catalog';

/**
 * T6 · Vista previa del diseñador con una plantilla completa: CERO escrituras.
 *
 * Si la pestaña está ENMARCADA y pide una plantilla completa publicada
 * (`?pc_preview=1&pc_template=<kit>[@versión]`), se instala la guarda de
 * escrituras (lib/writeGuard) desde el arranque, antes del cliente de Supabase y
 * sin esperar el handshake: falla hacia lo seguro. Así, aunque la plantilla
 * llegue a montarse por la vista previa autorizada (StoreProvider aplica la
 * plantilla sólo con el handshake completo), nada sale de esta pestaña: ni
 * pedidos, ni pagos, ni eventos. Sin marco (un link con esos parámetros abierto
 * suelto) no se instala nada y la tienda funciona como siempre.
 *
 * El comparador enmarcado protege también Classic con el catálogo apagado.
 * Sin ambos flags se conserva el camino de arranque habitual.
 * Se importa en main.tsx inmediatamente después de lib/devTemplate.
 *
 * L2 (VIS-03): lo mismo para una plantilla del catálogo nuevo (Mostrador): enmarcada y
 * pidiendo un id del catálogo (cualquier versión: falla hacia lo seguro), guarda puesta
 * desde el arranque.
 */
export const templatePreviewBlocked: string[] = [];

function framedKitPreviewRequest(): boolean {
  try {
    if (window.parent === window) return false;
    if (import.meta.env.VITE_DESIGN_PILOT === '1') {
      const query = new URLSearchParams(window.location.search);
      if (query.get('pc_preview') === '1' && query.get('comparar') === '1') return true;
    }
    if (!TEMPLATE_APPS_ENABLED) return false;
    const req = parseTemplatePreview(window.location.search);
    return templateAppKit(findTemplate(req)) !== null || (!!req && TEMPLATE_CATALOG.some((e) => e.id === req.id));
  } catch {
    // Acceso al marco o a la URL que falla: por las dudas, guarda puesta.
    return true;
  }
}

if ((TEMPLATE_APPS_ENABLED || import.meta.env.VITE_DESIGN_PILOT === '1') && typeof window !== 'undefined' && framedKitPreviewRequest()) {
  installWriteGuard(templatePreviewBlocked, '[vista previa del diseñador]');
}
