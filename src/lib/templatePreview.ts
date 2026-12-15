import { findTemplate, parseTemplatePreview, type StoreTemplateDefinition, type TemplateRequest } from './storeTemplates';
import { getPreviewChannel, type PreviewChannel } from './previewChannel';
import { TEMPLATE_APPS_ENABLED } from './templateApp';
import { TEMPLATE_CATALOG, findCatalogEntry, type TemplateCatalogEntry } from '@/templates/registry/catalog';

/**
 * Vista previa de plantilla (P0-1). Son dos preguntas separadas:
 *
 * 1. QUÉ plantilla: `?pc_preview=1&pc_template=<id>[@<versión>]`. Se captura UNA
 *    vez, al cargar el módulo, por la misma razón que typographyRuntime: la tienda
 *    es una SPA y el parámetro se pierde en el primer cambio de ruta. Vive en
 *    memoria: no va a localStorage, sessionStorage ni a la caché de config, así que
 *    no se filtra a otra pestaña ni a otro visitante. Sólo ELIGE una plantilla
 *    publicada del registro (storeTemplates.ts): por URL no entra ningún valor de
 *    diseño. Un id o versión que no existe = sin pedido. Los borradores no están en
 *    el registro, así que tampoco se pueden ver.
 *
 * 2. SI se aplica: sólo con el handshake COMPLETO del canal de la vista previa
 *    (lib/previewChannel): la tienda está enmarcada, el ERP —origen exacto, padre
 *    directo— le mandó `hello` a ESTE documento y aceptó su identidad con `ack`
 *    del canal vigente. Es exactamente la condición con la que la tienda ya acepta
 *    `inspect` y `reveal` (E3.0). Ni `pc_preview=1`, ni `pc_template`, ni el
 *    referrer, ni ancestorOrigins, ni un postMessage sin esas garantías alcanzan:
 *    sin handshake, la tienda pinta lo guardado. Si el ERP reinicia el canal, la
 *    autorización cae y se vuelve a lo guardado hasta el próximo ack.
 *
 * Qué NO acredita: permisos del usuario del ERP sobre la empresa. La tienda no
 * tiene cómo verificarlos (no hay token ni sesión compartida); confía en que la
 * página de https://procurva.app que la enmarca y completa el handshake es el
 * diseñador, que exige sesión. Es el mismo alcance que E2.0/E3.0.
 *
 * L2 (VIS-03, 15/12/2026): también una plantilla del CATÁLOGO nuevo (Mostrador), sólo
 * con el build de plantillas habilitado. Se pide igual (`pc_template=mostrador@2`; sin
 * versión, la última no retirada) y se aplica igual: en memoria, con el mismo
 * handshake, sólo la referencia {id, versión} y sin ningún valor de diseño (patch
 * vacío). La tienda la monta por el camino de siempre (templateRef → RecipeStoreApp,
 * con el registro y la compatibilidad). Con el interruptor apagado no cambia nada:
 * la condición es `false` literal y el catálogo no entra al build.
 *
 * Caché: con un pedido bien formado que existe en el registro, esta pestaña no lee
 * ni escribe la caché de config (autorizada o no). Así lo guardado nunca se mezcla
 * con la plantilla, y recargar sin el parámetro vuelve a lo guardado.
 */
const requested = (() => {
  if (typeof window === 'undefined') return null;
  try {
    return parseTemplatePreview(window.location.search);
  } catch {
    return null;
  }
})();

/**
 * Entrada del catálogo nuevo para un pedido: versión exacta, o sin versión la más
 * nueva que no esté retirada. Pura (probada en scripts/store-templates.test.mjs).
 */
export function findCatalogPreview(
  req: TemplateRequest | null,
  catalog: readonly TemplateCatalogEntry[] = TEMPLATE_CATALOG,
): TemplateCatalogEntry | null {
  if (!req) return null;
  if (req.version !== null) return findCatalogEntry({ id: req.id, version: req.version }, catalog);
  let best: TemplateCatalogEntry | null = null;
  for (const e of catalog) {
    if (e.id !== req.id || e.status === 'retirada' || !findCatalogEntry(e, catalog)) continue;
    if (!best || e.version > best.version) best = e;
  }
  return best;
}

/**
 * La entrada del catálogo como definición de vista previa: sólo id, versión y nombre,
 * patch vacío. applyTemplate le agrega a la config en memoria nada más que
 * `template: {id, version}`.
 */
function catalogPreviewDefinition(req: TemplateRequest | null): StoreTemplateDefinition | null {
  const entry = findCatalogPreview(req);
  return entry ? { id: entry.id, version: entry.version, name: entry.identity.name, patch: {} } : null;
}

/** Plantilla pedida por URL que existe en el registro o en el catálogo (autorizada o no), o null. */
export function requestedTemplate(): StoreTemplateDefinition | null {
  return TEMPLATE_APPS_ENABLED ? findTemplate(requested) ?? catalogPreviewDefinition(requested) : findTemplate(requested);
}

/**
 * ¿La vista previa de plantilla está autorizada en esta pestaña? Pura: depende sólo
 * del estado del canal (probada en scripts/store-templates.test.mjs).
 */
export function isTemplatePreviewAuthorized(ch: Pick<PreviewChannel, 'state' | 'acked'> | null | undefined): boolean {
  return !!ch && ch.state === 'preview' && ch.acked === true;
}

/** Plantilla en vista previa en esta pestaña, o null (lo normal: se pinta lo guardado). */
export function previewTemplate(): StoreTemplateDefinition | null {
  const def = requestedTemplate();
  if (!def) return null;
  return isTemplatePreviewAuthorized(getPreviewChannel()) ? def : null;
}

/**
 * Avisa cuando puede haber cambiado la autorización (handshake completo o caído).
 * Sin pedido de plantilla, o sin canal (visita pública), no escucha nada.
 */
export function onTemplatePreviewChange(l: () => void): () => void {
  const ch = getPreviewChannel();
  if (!requestedTemplate() || !ch) return () => {};
  const offHandshake = ch.onHandshake(() => l());
  const offState = ch.subscribe(() => l());
  return () => {
    offHandshake();
    offState();
  };
}
