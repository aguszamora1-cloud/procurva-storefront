/**
 * Catálogo de plantillas de tienda online (VIS-03.A.8).
 *
 * ESPEJO BYTE-IDÉNTICO entre los dos repos (no hay paquete compartido):
 *   canónico: procurva-storefront/src/templates/registry/catalog.ts
 *   espejo:   procurva2/components/catalog/editor/templateCatalog.ts
 * Lo verifica scripts/check-template-catalog-mirror.mjs. Se edita el canónico y
 * se copia tal cual. Por eso este archivo no importa nada y usa sólo TypeScript
 * borrable (sin enum ni namespace).
 *
 * QUÉ ES
 *   La ficha de cada plantilla: quién es, en qué versión, en qué estado está,
 *   en qué tipos de tienda sirve, qué capacidades comerciales resuelve, qué
 *   secciones propias trae y qué código la pinta. Sólo datos y validación.
 *
 * QUÉ NO ES
 *   - No describe diseño. No hay columnas, variantes de encabezado, tipos de
 *     portada ni grillas: el encabezado, el pie, las secciones y la composición
 *     son código de cada plantilla (su receta). El validador rechaza cualquier
 *     clave fuera de las de abajo, así que ninguna plantilla hereda la
 *     estructura de otra.
 *   - No habilita nada. Que una plantilla figure acá no la aplica a ninguna
 *     tienda: manda el servidor (lista blanca y compatibilidad). El catálogo
 *     sólo puede recortar lo que el servidor permite.
 *   - No reemplaza a lib/storeTemplates.ts (las tres v1). Son registros
 *     separados hasta que se publique la primera plantilla nueva.
 *
 * REGLAS
 *   - `id`: kebab-case estable. Nunca se renombra ni se reutiliza.
 *   - Una versión publicada es INMUTABLE (scripts/template-catalog.lock.json
 *     guarda su huella). Para cambiarla se agrega `version + 1`. El estado y la
 *     tarjeta (`identity`) quedan fuera de la huella: se pueden corregir.
 *   - Sólo plantillas publicadas. Los borradores no viven en `src/` (el código de
 *     la tienda es público).
 *   - Sumar una capacidad es un cambio de contrato: primero entra a la matriz de
 *     paridad (scripts/vis03a/paridad.json, categoría C) con su evidencia.
 *
 * A.8 (11/12/2026): el catálogo nace VACÍO. H9: primera publicada, mostrador@1 (piloto).
 * L1: mostrador@2 (insignias de confianza).
 */

/** Versión del formato de este archivo (no de una plantilla). */
export const TEMPLATE_CATALOG_SCHEMA = 1;

/**
 * Estado de disponibilidad.
 *   piloto      sólo la ven y la aplican las empresas piloto;
 *   disponible  la ve cualquier tienda compatible;
 *   retirada    nadie nuevo la puede elegir; quien la tiene la conserva.
 */
export const TEMPLATE_STATUSES = ['piloto', 'disponible', 'retirada'] as const;
export type CatalogStatus = (typeof TEMPLATE_STATUSES)[number];

/** Tipos de tienda (el `storeType` de la tienda). */
export const STORE_KINDS = ['retail', 'wholesale'] as const;
export type StoreKind = (typeof STORE_KINDS)[number];

/**
 * Capacidades comerciales que una plantilla puede declarar. Una por cada fila de
 * categoría C de la matriz de paridad, con el mismo nombre (`P<n>.<capacidad>`).
 * Una tienda que usa una capacidad que la plantilla no declara no la puede montar.
 * Las funciones obligatorias (precio, carrito, eventos, privacidad, checkout…) no
 * se declaran: toda plantilla las cumple o no entra.
 */
export const TEMPLATE_CAPABILITIES = [
  'clarity',
  'trust-badges',
  'filtro-marca-segmento',
  'probador',
  'reels',
  'outfits',
  'mayorista',
] as const;
export type TemplateCapability = (typeof TEMPLATE_CAPABILITIES)[number];

/**
 * Secciones de la portada que ya existen en toda tienda (lib/homeOrder) más
 * `custom`, las secciones propias del comercio. Una plantilla declara cuáles
 * pinta; no puede usar estos nombres para una sección suya.
 */
export const STORE_SECTIONS = [
  'hero',
  'trust_badges',
  'categories',
  'featured',
  'new_arrivals',
  'offers',
  'outfits',
  'reels',
  'stories',
  'social_proof',
  'newsletter',
  'custom',
] as const;
export type StoreSection = (typeof STORE_SECTIONS)[number];

/** Letra de la miniatura de la tarjeta del ERP (la misma lista que las tarjetas de hoy). */
export const CARD_FACES = ['sans', 'serif', 'condensed', 'sport'] as const;
export type CardFace = (typeof CARD_FACES)[number];

/** Sección que sólo existe en una plantilla. */
export interface TemplateSection {
  /** Clave estable (snake_case). No puede coincidir con una sección de la tienda. */
  key: string;
  /** Nombre para el editor. */
  label: string;
}

/** Sección propia que el comercio puede prender o apagar. */
export interface TemplateOptionalSection extends TemplateSection {
  /** Valor inicial. */
  default: boolean;
}

export interface TemplateSections {
  /** Secciones que sólo existen en esta plantilla y siempre se pintan. */
  exclusive: readonly TemplateSection[];
  /** Secciones propias que el comercio puede prender o apagar. */
  optional: readonly TemplateOptionalSection[];
  /** Secciones de la tienda que esta plantilla pinta. */
  shared: readonly StoreSection[];
}

/** Tarjeta del selector del ERP. No es diseño de la tienda: sólo cómo se presenta la plantilla. */
export interface TemplateIdentity {
  name: string;
  description: string;
  /** Familia a la que pertenece (texto libre y corto, para agrupar en el selector). */
  family: string;
  /** Miniatura: colores y tipo de letra, sin imágenes. */
  thumb: { paper: string; ink: string; accent: string; line: string; face: CardFace; dark: boolean };
}

export interface TemplateCatalogEntry {
  id: string;
  version: number;
  status: CatalogStatus;
  stores: readonly StoreKind[];
  capabilities: readonly TemplateCapability[];
  sections: TemplateSections;
  identity: TemplateIdentity;
  /** Nombre del código que la pinta (src/templates/<recipe>/recipe.ts en la tienda). */
  recipe: string;
}

/** Sólo `id` y `version`: lo que se guarda en la tienda y lo que publica el servidor. */
export interface TemplateCatalogRef {
  id: string;
  version: number;
}

/**
 * Plantillas publicadas.
 * Una plantilla nueva se suma acá, con su huella en el lock y su receta en la
 * tienda, recién cuando está terminada y autorizada.
 *
 * H9 (piloto): Mostrador V2, versión 1, en estado `piloto`. Estar acá no la
 * aplica a ninguna tienda: la referencia de la tienda la escribe el servidor.
 * L1 (15/12/2026): mostrador@2 = la misma receta con las insignias de confianza
 * (capacidad `trust-badges` y sección `trust_badges`). La versión 1 no cambia.
 * L4: mostrador@2 `disponible` (la ve cualquier tienda minorista compatible; igual
 * manda la lista blanca del servidor) y mostrador@1 `retirada` (quien la tenga la
 * conserva; nadie nuevo la elige). El estado no entra en la huella.
 */
export const TEMPLATE_CATALOG: readonly TemplateCatalogEntry[] = [
  {
    id: 'mostrador',
    version: 1,
    status: 'retirada',
    stores: ['retail'],
    capabilities: ['clarity', 'filtro-marca-segmento', 'probador', 'reels'],
    sections: {
      exclusive: [],
      optional: [],
      shared: ['hero', 'categories', 'featured', 'new_arrivals', 'offers', 'reels', 'stories', 'social_proof', 'newsletter', 'custom'],
    },
    identity: {
      name: 'Mostrador',
      description: 'Comercial y directa. Fotos sobre celda neutra, precio en efectivo primero y filtros a la vista.',
      family: 'Comercial',
      thumb: { paper: '#ffffff', ink: '#141414', accent: '#d10000', line: '#e3e3df', face: 'sans', dark: false },
    },
    recipe: 'mostrador',
  },
  {
    id: 'mostrador',
    version: 2,
    status: 'disponible',
    stores: ['retail'],
    capabilities: ['clarity', 'trust-badges', 'filtro-marca-segmento', 'probador', 'reels'],
    sections: {
      exclusive: [],
      optional: [],
      shared: ['hero', 'trust_badges', 'categories', 'featured', 'new_arrivals', 'offers', 'reels', 'stories', 'social_proof', 'newsletter', 'custom'],
    },
    identity: {
      name: 'Mostrador',
      description: 'Comercial y directa. Fotos sobre celda neutra, precio en efectivo primero y filtros a la vista.',
      family: 'Comercial',
      thumb: { paper: '#ffffff', ink: '#141414', accent: '#d10000', line: '#e3e3df', face: 'sans', dark: false },
    },
    recipe: 'mostrador',
  },
];

const ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const SECTION_KEY_RE = /^[a-z][a-z0-9_]{1,38}[a-z0-9]$/;
const RECIPE_RE = /^[a-z][a-z0-9]{1,39}$/;
const HEX_RE = /^#[0-9a-f]{6}$/;

const ENTRY_KEYS = ['capabilities', 'id', 'identity', 'recipe', 'sections', 'status', 'stores', 'version'];
const SECTIONS_KEYS = ['exclusive', 'optional', 'shared'];
const SECTION_KEYS = ['key', 'label'];
const OPTIONAL_SECTION_KEYS = ['default', 'key', 'label'];
const IDENTITY_KEYS = ['description', 'family', 'name', 'thumb'];
const THUMB_KEYS = ['accent', 'dark', 'face', 'ink', 'line', 'paper'];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() === v && v.length >= 1 && v.length <= max;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

/** Claves que sobran o faltan respecto de la lista exacta. */
function keyErrors(where: string, obj: Record<string, unknown>, expected: readonly string[]): string[] {
  const out: string[] = [];
  const got = Object.keys(obj);
  for (const k of got) if (!expected.includes(k)) out.push(`${where}: clave no admitida «${k}»`);
  for (const k of expected) if (!got.includes(k)) out.push(`${where}: falta «${k}»`);
  return out;
}

/** Lista de valores de una lista cerrada, sin repetidos. */
function listErrors(where: string, raw: unknown, allowed: readonly string[], min: number): string[] {
  if (!Array.isArray(raw)) return [`${where}: tiene que ser una lista`];
  const out: string[] = [];
  if (raw.length < min) out.push(`${where}: al menos ${min}`);
  const seen = new Set<unknown>();
  for (const v of raw) {
    if (!oneOf(allowed, v)) out.push(`${where}: valor no admitido «${String(v)}»`);
    if (seen.has(v)) out.push(`${where}: repetido «${String(v)}»`);
    seen.add(v);
  }
  return out;
}

/**
 * Errores de una entrada (vacío = válida). Estricto: forma exacta, sin claves de
 * más. Es lo que impide que el catálogo gane campos de diseño.
 */
export function catalogEntryErrors(raw: unknown): string[] {
  if (!isObj(raw)) return ['la entrada tiene que ser un objeto'];
  const out = keyErrors('entrada', raw, ENTRY_KEYS);
  if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) out.push('id: kebab-case de 1 a 40 caracteres');
  if (!Number.isInteger(raw.version) || (raw.version as number) < 1 || (raw.version as number) > 999) out.push('version: entero de 1 a 999');
  if (!oneOf(TEMPLATE_STATUSES, raw.status)) out.push(`status: uno de ${TEMPLATE_STATUSES.join(', ')}`);
  out.push(...listErrors('stores', raw.stores, STORE_KINDS, 1));
  out.push(...listErrors('capabilities', raw.capabilities, TEMPLATE_CAPABILITIES, 0));
  if (typeof raw.recipe !== 'string' || !RECIPE_RE.test(raw.recipe)) out.push('recipe: nombre de carpeta en minúsculas, sin guiones');

  // Mayorista: el tipo de tienda y la capacidad dicen lo mismo.
  if (Array.isArray(raw.stores) && Array.isArray(raw.capabilities)) {
    const wholesale = raw.stores.includes('wholesale');
    const mayorista = raw.capabilities.includes('mayorista');
    if (wholesale !== mayorista) out.push('mayorista: «wholesale» en stores y la capacidad «mayorista» van juntas');
  }

  const s = raw.sections;
  if (!isObj(s)) out.push('sections: tiene que ser un objeto');
  else {
    out.push(...keyErrors('sections', s, SECTIONS_KEYS));
    out.push(...listErrors('sections.shared', s.shared, STORE_SECTIONS, 0));
    const keys = new Set<string>();
    const own = (where: string, list: unknown, expected: readonly string[], optional: boolean) => {
      if (!Array.isArray(list)) {
        out.push(`${where}: tiene que ser una lista`);
        return;
      }
      list.forEach((item, i) => {
        const at = `${where}[${i}]`;
        if (!isObj(item)) {
          out.push(`${at}: tiene que ser un objeto`);
          return;
        }
        out.push(...keyErrors(at, item, expected));
        if (typeof item.key !== 'string' || !SECTION_KEY_RE.test(item.key)) out.push(`${at}.key: snake_case de 3 a 40 caracteres`);
        else {
          if (oneOf(STORE_SECTIONS, item.key)) out.push(`${at}.key: «${item.key}» es una sección de la tienda`);
          if (keys.has(item.key)) out.push(`${at}.key: repetida «${item.key}»`);
          keys.add(item.key);
        }
        if (!text(item.label, 60)) out.push(`${at}.label: texto de 1 a 60 caracteres`);
        if (optional && typeof item.default !== 'boolean') out.push(`${at}.default: verdadero o falso`);
      });
    };
    own('sections.exclusive', s.exclusive, SECTION_KEYS, false);
    own('sections.optional', s.optional, OPTIONAL_SECTION_KEYS, true);
  }

  const idn = raw.identity;
  if (!isObj(idn)) out.push('identity: tiene que ser un objeto');
  else {
    out.push(...keyErrors('identity', idn, IDENTITY_KEYS));
    if (!text(idn.name, 40)) out.push('identity.name: texto de 1 a 40 caracteres');
    if (!text(idn.description, 160)) out.push('identity.description: texto de 1 a 160 caracteres');
    if (!text(idn.family, 40)) out.push('identity.family: texto de 1 a 40 caracteres');
    const t = idn.thumb;
    if (!isObj(t)) out.push('identity.thumb: tiene que ser un objeto');
    else {
      out.push(...keyErrors('identity.thumb', t, THUMB_KEYS));
      for (const c of ['paper', 'ink', 'accent', 'line']) if (typeof t[c] !== 'string' || !HEX_RE.test(t[c] as string)) out.push(`identity.thumb.${c}: color #rrggbb en minúsculas`);
      if (!oneOf(CARD_FACES, t.face)) out.push(`identity.thumb.face: uno de ${CARD_FACES.join(', ')}`);
      if (typeof t.dark !== 'boolean') out.push('identity.thumb.dark: verdadero o falso');
    }
  }
  return out;
}

export function isValidCatalogEntry(raw: unknown): raw is TemplateCatalogEntry {
  return catalogEntryErrors(raw).length === 0;
}

/** Errores del catálogo entero: cada entrada válida y ninguna versión repetida. */
export function catalogErrors(list: unknown): string[] {
  if (!Array.isArray(list)) return ['el catálogo tiene que ser una lista'];
  const out: string[] = [];
  const seen = new Set<string>();
  list.forEach((raw, i) => {
    const errs = catalogEntryErrors(raw);
    const name = isObj(raw) && typeof raw.id === 'string' ? `${raw.id}@${String(raw.version)}` : `#${i}`;
    for (const e of errs) out.push(`${name} · ${e}`);
    if (errs.length === 0) {
      if (seen.has(name)) out.push(`${name} · versión repetida`);
      seen.add(name);
    }
  });
  return out;
}

/** Búsqueda EXACTA por id y versión. Otra versión del mismo id no vale. */
export function findCatalogEntry(
  ref: TemplateCatalogRef | null | undefined,
  catalog: readonly TemplateCatalogEntry[] = TEMPLATE_CATALOG,
): TemplateCatalogEntry | null {
  if (!ref || typeof ref.id !== 'string' || !Number.isInteger(ref.version)) return null;
  return catalog.find((e) => e.id === ref.id && e.version === ref.version && isValidCatalogEntry(e)) ?? null;
}

const sameRef = (a: TemplateCatalogRef | null | undefined, e: TemplateCatalogEntry): boolean => !!a && a.id === e.id && a.version === e.version;

/** Quién mira el selector: si la empresa es piloto y qué plantilla tiene aplicada la tienda. */
export interface CatalogViewer {
  esPiloto: boolean;
  /** Referencia aplicada hoy en la tienda (null = Classic u otra). */
  actual: TemplateCatalogRef | null;
}

/**
 * ¿Se puede ELEGIR esta plantilla para una tienda que hoy no la tiene?
 *   retirada    nunca;
 *   piloto      sólo una empresa piloto;
 *   disponible  sí.
 * Es una condición necesaria, no suficiente: además tiene que publicarla el
 * servidor y ser compatible con la tienda.
 */
export function canSelectTemplate(entry: TemplateCatalogEntry, viewer: Pick<CatalogViewer, 'esPiloto'>): boolean {
  if (!isValidCatalogEntry(entry)) return false;
  if (entry.status === 'disponible') return true;
  if (entry.status === 'piloto') return viewer.esPiloto === true;
  return false;
}

/**
 * Cómo aparece la plantilla en el selector:
 *   'en-uso'     la tienda ya la tiene (también si está retirada o dejó de ser piloto): se muestra, no se vuelve a elegir;
 *   'elegible'   se muestra y se puede elegir;
 *   'oculta'     no se muestra.
 */
export type CatalogVisibility = 'en-uso' | 'elegible' | 'oculta';

export function catalogVisibility(entry: TemplateCatalogEntry, viewer: CatalogViewer): CatalogVisibility {
  if (!isValidCatalogEntry(entry)) return 'oculta';
  if (sameRef(viewer.actual, entry)) return 'en-uso';
  return canSelectTemplate(entry, viewer) ? 'elegible' : 'oculta';
}

/** ¿Está ofrecida a todos los comercios? Sólo las `disponible`. Una piloto nunca. */
export function isOfferedToEveryone(entry: TemplateCatalogEntry): boolean {
  return isValidCatalogEntry(entry) && entry.status === 'disponible';
}

/**
 * JSON canónico de lo que NO puede cambiar en una versión publicada: tipos de
 * tienda, capacidades, secciones y receta. El estado y la tarjeta quedan afuera.
 * Las listas van ordenadas: reordenarlas no es un cambio.
 */
export function canonicalCatalogJson(entry: TemplateCatalogEntry): string {
  const sortKeys = <T extends { key: string }>(list: readonly T[]): T[] => [...list].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return JSON.stringify({
    id: entry.id,
    version: entry.version,
    stores: [...entry.stores].sort(),
    capabilities: [...entry.capabilities].sort(),
    sections: {
      exclusive: sortKeys(entry.sections.exclusive).map((s) => ({ key: s.key })),
      optional: sortKeys(entry.sections.optional).map((s) => ({ key: s.key, default: s.default })),
      shared: [...entry.sections.shared].sort(),
    },
    recipe: entry.recipe,
  });
}
