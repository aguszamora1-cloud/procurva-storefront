/**
 * VIS-03.A · C16 · Registro de plantillas (A.8, ESTRICTA).
 *
 * El registro son tres archivos de src/templates/registry:
 *   catalog.ts   la ficha de cada plantilla (datos y validación; espejo en el ERP);
 *   recipes.ts   dónde está el código que pinta cada una (carga diferida);
 *   gate.ts      compatibilidad calculada entre una plantilla y una tienda.
 * En A.8 nace vacío y nada de la tienda lo usa: sólo la entrada de desarrollo
 * (dev/recipe), con una entrada de prueba que describe Atelier 2.
 *
 *  RG-1   Cada entrada es válida: id, versión, estado, tipos de tienda,
 *         capacidades de la lista, claves de sección únicas y que no pisan las
 *         de la tienda.
 *  RG-2   El catálogo no admite campos de diseño: cualquier clave fuera de la
 *         lista invalida la entrada.
 *  RG-3   En A.8 el catálogo, la tabla de recetas y su lock están vacíos;
 *         storeTemplates.ts, su lock y lib/templateApp son los de la base.
 *  RG-4   Una versión publicada no cambia (huella en el lock). El estado y la
 *         tarjeta quedan fuera de la huella.
 *  RG-5   Cada capacidad de la lista es una fila C de la matriz de paridad, y al
 *         revés. La entrada de prueba declara las que Atelier 2 cumple.
 *  RG-6   Compatibilidad: una tienda que usa algo que la plantilla no declara no
 *         la monta. Con una entrada equivalente a las v1, misma decisión que
 *         decideTemplateApp en todas las combinaciones.
 *  RG-7   Aislamiento: Classic, App.tsx, los montajes y el núcleo no importan el
 *         registro; el registro sólo llega a las recetas por carga diferida.
 *  RG-8   Cada entrada tiene su receta y cada receta su entrada; el nombre
 *         coincide con la carpeta del código.
 *  RG-9   Las secciones exclusivas y opcionales declaradas son las que la receta
 *         ofrece al editor, ni más ni menos.
 *  RG-10  El catálogo no importa nada y su copia del ERP es idéntica byte a byte
 *         (se comprueba cuando PROCURVA2_DIR apunta al ERP).
 *  RG-11  Estados: una retirada no se elige para una tienda nueva; una piloto no
 *         se ofrece a todos. (Las tarjetas del selector se prueban en el ERP.)
 *  RG-12  Nada del registro ni de la entrada de desarrollo escribe la plantilla
 *         de una tienda ni llama al servidor.
 *  RG-13  Borradores fuera de `src/`: la entrada de prueba de Atelier 2 sólo
 *         existe en `dev/`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { BASE, BASE_LEG, exists, files, gitShow, importsOf, read, repoRoot, report, stripComments, table } from './lib.mjs';

const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/vis03a-c16');
async function load(name, contents, pilot = false) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const outfile = resolve(CACHE_DIR, `${name}-${process.pid}.mjs`);
  await build({
    stdin: { contents, resolveDir: repoRoot, loader: 'ts', sourcefile: `${name}.entry.ts` },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    // La receta de la entrada de prueba se baja en diferido: acá no se empaqueta ni se ejecuta.
    external: ['@/templates/atelier2/recipe'],
    packages: 'external',
    alias: { '@': resolve(repoRoot, 'src') },
    define: { 'import.meta.env': pilot ? JSON.stringify({VITE_DESIGN_PILOT:'1'}) : '{}' },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

const C = await load('catalog', `export * from './src/templates/registry/catalog.ts';`);
const R = await load('recipes', `export * from './src/templates/registry/recipes.ts';`);
const G = await load('gate', `export * from './src/templates/registry/gate.ts';`);
const D = await load('dev', `export * from './dev/recipe/devCatalog.ts';`);
const { decideTemplateApp } = await load('template-app', `export { decideTemplateApp } from './src/lib/templateApp.ts';`);
const { DEFAULT_SECTION_ORDER } = await load('home-order', `export { DEFAULT_SECTION_ORDER } from './src/lib/homeOrder.ts';`);

const REG = 'src/templates/registry';
const CATALOG_FILE = `${REG}/catalog.ts`;
const RECIPES_FILE = `${REG}/recipes.ts`;
const GATE_FILE = `${REG}/gate.ts`;
const DEV_CATALOG_FILE = 'dev/recipe/devCatalog.ts';
const MOUNT_FILE = 'dev/recipe/RecipeMount.tsx';
const LOCK = JSON.parse(read('scripts/template-catalog.lock.json'));
const PARIDAD = JSON.parse(read('scripts/vis03a/paridad.json'));
const norm = (s) => stripComments(s).replace(/\s+/g, ' ');
const sha = (s) => createHash('sha256').update(s).digest('hex');
/** Commit de A.7b: el host de recetas tal como quedó aceptado. */
const A7B = '1a14a8c';
const clone = (v) => JSON.parse(JSON.stringify(v));

/** Entrada sintética válida, con secciones propias. No es ninguna plantilla real. */
const SYN = {
  id: 'prueba',
  version: 1,
  status: 'disponible',
  stores: ['retail'],
  capabilities: ['reels'],
  sections: {
    exclusive: [{ key: 'lookbook', label: 'Lookbook' }],
    optional: [{ key: 'manifiesto', label: 'Manifiesto', default: true }],
    shared: ['hero', 'featured', 'custom'],
  },
  identity: {
    name: 'Prueba',
    description: 'Entrada sintética de las pruebas.',
    family: 'Pruebas',
    thumb: { paper: '#ffffff', ink: '#111111', accent: '#0055aa', line: '#dddddd', face: 'sans', dark: false },
  },
  recipe: 'prueba',
};
const syn = (patch) => {
  const e = clone(SYN);
  patch(e);
  return e;
};
const DEV = D.DEV_CATALOG[0];

// ── RG-1 ──────────────────────────────────────────────────────────────────────
test('C16 · RG-1: cada entrada es válida; el validador rechaza cada dato fuera de contrato', () => {
  assert.deepEqual(C.catalogErrors(C.TEMPLATE_CATALOG), [], 'catálogo de la tienda');
  assert.deepEqual(C.catalogErrors(D.DEV_CATALOG), [], 'catálogo de prueba');
  assert.deepEqual(C.catalogEntryErrors(SYN), [], 'la entrada sintética es válida');
  assert.equal(C.isValidCatalogEntry(SYN), true);
  const malas = {
    'id con mayúsculas': (e) => { e.id = 'Prueba'; },
    'id vacío': (e) => { e.id = ''; },
    'id con guion al final': (e) => { e.id = 'prueba-'; },
    'versión 0': (e) => { e.version = 0; },
    'versión decimal': (e) => { e.version = 1.5; },
    'versión como texto': (e) => { e.version = '1'; },
    'versión 1000': (e) => { e.version = 1000; },
    'estado desconocido': (e) => { e.status = 'borrador'; },
    'sin tipos de tienda': (e) => { e.stores = []; },
    'tipo de tienda desconocido': (e) => { e.stores = ['retail', 'kiosco']; },
    'tipo de tienda repetido': (e) => { e.stores = ['retail', 'retail']; },
    'capacidad inventada': (e) => { e.capabilities = ['reels', 'reseñas']; },
    'capacidad repetida': (e) => { e.capabilities = ['reels', 'reels']; },
    'mayorista sin el tipo de tienda': (e) => { e.capabilities = ['mayorista']; },
    'tipo mayorista sin la capacidad': (e) => { e.stores = ['retail', 'wholesale']; },
    'sección exclusiva con nombre de la tienda': (e) => { e.sections.exclusive[0].key = 'hero'; },
    'sección propia llamada custom': (e) => { e.sections.optional[0].key = 'custom'; },
    'clave de sección repetida': (e) => { e.sections.optional[0].key = 'lookbook'; },
    'clave de sección con guion': (e) => { e.sections.exclusive[0].key = 'look-book'; },
    'sección sin nombre': (e) => { e.sections.exclusive[0].label = ''; },
    'opcional sin valor inicial': (e) => { delete e.sections.optional[0].default; },
    'opcional con valor inicial de texto': (e) => { e.sections.optional[0].default = 'si'; },
    'sección de la tienda inexistente': (e) => { e.sections.shared = ['hero', 'portada']; },
    'sección de la tienda repetida': (e) => { e.sections.shared = ['hero', 'hero']; },
    'secciones que no son listas': (e) => { e.sections.exclusive = null; },
    'receta con guion': (e) => { e.recipe = 'mi-receta'; },
    'receta con ruta': (e) => { e.recipe = '../atelier'; },
    'sin nombre': (e) => { e.identity.name = ''; },
    'descripción larguísima': (e) => { e.identity.description = 'x'.repeat(161); },
    'color que no es hex': (e) => { e.identity.thumb.paper = 'white'; },
    'letra desconocida': (e) => { e.identity.thumb.face = 'gótica'; },
    'falta la tarjeta': (e) => { delete e.identity; },
    'falta el estado': (e) => { delete e.status; },
  };
  for (const [nombre, patch] of Object.entries(malas)) {
    const e = syn(patch);
    assert.notDeepEqual(C.catalogEntryErrors(e), [], nombre);
    assert.equal(C.isValidCatalogEntry(e), false, nombre);
    assert.equal(C.findCatalogEntry({ id: e.id, version: e.version }, [e]), null, `${nombre}: una entrada inválida no se encuentra`);
  }
  for (const raro of [null, undefined, 'prueba', 1, [], [SYN]]) assert.equal(C.isValidCatalogEntry(raro), false, JSON.stringify(raro));
  // Versiones: dos versiones del mismo id conviven; la misma dos veces, no.
  assert.deepEqual(C.catalogErrors([SYN, syn((e) => { e.version = 2; })]), []);
  assert.deepEqual(C.catalogErrors([SYN, clone(SYN)]), ['prueba@1 · versión repetida']);
  // Búsqueda exacta.
  assert.equal(C.findCatalogEntry({ id: 'prueba', version: 1 }, [SYN]), SYN);
  for (const ref of [{ id: 'prueba', version: 2 }, { id: 'otra', version: 1 }, { id: 'prueba', version: '1' }, { id: 'prueba' }, null, undefined]) {
    assert.equal(C.findCatalogEntry(ref, [SYN]), null, JSON.stringify(ref));
  }
  // Las secciones de la tienda son las de lib/homeOrder más las propias del comercio.
  assert.deepEqual([...C.STORE_SECTIONS], [...DEFAULT_SECTION_ORDER, 'custom']);
  assert.deepEqual([...C.TEMPLATE_STATUSES], ['piloto', 'disponible', 'retirada']);
  assert.deepEqual([...C.STORE_KINDS], ['retail', 'wholesale']);
});

// ── RG-2 ──────────────────────────────────────────────────────────────────────
test('C16 · RG-2: el catálogo no admite campos de diseño (ninguna clave de más, en ningún nivel)', () => {
  const extras = {
    'layout en la entrada': (e) => { e.layout = 'grid'; },
    'header en la entrada': (e) => { e.header = { variant: 'centered' }; },
    'footer en la entrada': (e) => { e.footer = 'minimal'; },
    'hero en la entrada': (e) => { e.hero = 'full'; },
    'columns en la entrada': (e) => { e.columns = 4; },
    'patch en la entrada': (e) => { e.patch = { corners: 'soft' }; },
    'components en la entrada': (e) => { e.components = { app: { kit: 'atelier' } }; },
    'base (hereda de otra plantilla)': (e) => { e.base = 'mostrador'; },
    'order en sections': (e) => { e.sections.order = ['hero']; },
    'layout en una sección exclusiva': (e) => { e.sections.exclusive[0].layout = 'carousel'; },
    'columns en una sección opcional': (e) => { e.sections.optional[0].columns = 3; },
    'default en una sección exclusiva': (e) => { e.sections.exclusive[0].default = true; },
    'fonts en identity': (e) => { e.identity.fonts = 'Inter'; },
    'radius en la miniatura': (e) => { e.identity.thumb.radius = 8; },
  };
  for (const [nombre, patch] of Object.entries(extras)) {
    const errs = C.catalogEntryErrors(syn(patch));
    assert.ok(errs.some((x) => /clave no admitida/.test(x)), `${nombre}: ${JSON.stringify(errs)}`);
  }
  // La forma es exacta: las claves de la interfaz son las que valida, ni más ni menos.
  const src = norm(read(CATALOG_FILE));
  const iface = (name) => {
    const m = src.match(new RegExp(`export interface ${name}(?: extends \\w+)? \\{(.*?)\\} (?:export|/\\*\\*|const)`));
    assert.ok(m, `no encontré la interfaz ${name}`);
    return [...m[1].replace(/\{[^{}]*\}/g, '').matchAll(/(\w+)\??:/g)].map((x) => x[1]).sort();
  };
  const list = (name) => [...src.match(new RegExp(`const ${name} = \\[(.*?)\\];`))[1].matchAll(/'(\w+)'/g)].map((x) => x[1]).sort();
  assert.deepEqual(iface('TemplateCatalogEntry'), list('ENTRY_KEYS'));
  assert.deepEqual(iface('TemplateSections'), list('SECTIONS_KEYS'));
  assert.deepEqual(iface('TemplateSection'), list('SECTION_KEYS'));
  assert.deepEqual([...iface('TemplateSection'), ...iface('TemplateOptionalSection')].sort(), list('OPTIONAL_SECTION_KEYS'));
  assert.deepEqual(iface('TemplateIdentity'), list('IDENTITY_KEYS'));
  assert.deepEqual(Object.keys(SYN).sort(), list('ENTRY_KEYS'));
  assert.deepEqual(Object.keys(SYN.identity.thumb).sort(), list('THUMB_KEYS'));
  // Ningún nombre de diseño entre las claves.
  for (const k of [...list('ENTRY_KEYS'), ...list('SECTIONS_KEYS'), ...list('OPTIONAL_SECTION_KEYS'), ...list('IDENTITY_KEYS')]) {
    assert.doesNotMatch(k, /layout|header|footer|hero|column|grid|variant|patch|components|font|radius|spacing/i, k);
  }
});

// ── RG-3 ──────────────────────────────────────────────────────────────────────
// H9 (14/12/2026, con OK de Agus): el catálogo, la tabla y el lock tienen UNA sola
// entrada, mostrador@1 en piloto y sólo minorista. Nada más. App.tsx lo verifica
// C15 EN-1 (igual a la base salvo los dos bloques exactos de la conexión H9).
// L1 (15/12/2026, autorizado por Agus): mostrador@2 = la misma receta con las insignias de
// confianza. La versión 1 no cambia (su huella sigue en el lock). Son las únicas publicadas.
// L4: la 2 disponible para todas las tiendas minoristas compatibles; la 1 retirada (quien la tiene la conserva).
const PUBLICADAS = ['mostrador@1:retirada:retail:mostrador', 'mostrador@2:disponible:retail:mostrador'];
test('C16 · RG-3: el catálogo, la tabla de recetas y el lock tienen sólo mostrador@1 y mostrador@2; el registro de las v1 es el de la base', () => {
  assert.deepEqual(C.TEMPLATE_CATALOG.map((e) => `${e.id}@${e.version}:${e.status}:${e.stores.join("+")}:${e.recipe}`), PUBLICADAS, 'catálogo de la tienda');
  assert.deepEqual(Object.keys(R.RECIPE_LOADERS), ['mostrador'], 'tabla de recetas');
  assert.deepEqual(Object.keys(LOCK.versions), PUBLICADAS.map((p) => p.split(':')[0]), 'lock del catálogo');
  assert.match(norm(read(RECIPES_FILE)), /export const RECIPE_LOADERS: RecipeLoaders = \{ mostrador: \(\) => import\('\.\.\/mostrador\/recipe'\)\.then\(\(m\) => m\.mostradorRecipe\), \};/);
  for (const f of ['src/lib/storeTemplates.ts', 'scripts/store-templates.lock.json', 'src/lib/templateApp.ts']) {
    assert.equal(read(f).replace(/\r\n/g, '\n'), gitShow(BASE, f), `${f} cambió respecto de ${BASE}`);
  }
  // LEG (15/12/2026): TemplateApp monta la capa de privacidad y las rutas legales (BASE_LEG, lib.mjs).
  assert.equal(read('src/templates/TemplateApp.tsx').replace(/\r\n/g, '\n'), gitShow(BASE_LEG, 'src/templates/TemplateApp.tsx'), `TemplateApp cambió respecto de ${BASE_LEG}`);
  // El host de recetas (A.7b) tampoco cambia: A.8 no lo conecta al registro. Única
  // diferencia admitida: las 5 líneas de combos de main #62 (CombosProvider y la ruta
  // /combo/:slug, las mismas que TemplateApp; C15 HO-1 y HO-2 las verifican).
  const COMBOS_HOST = [
    "import { CombosProvider } from '@/context/CombosContext';\n",
    "const ClassicComboPage = lazy(() => import('@/pages/ComboPage').then((m) => ({ default: m.ComboPage })));\n",
    '        <Route path="/combo/:slug" element={<ClassicSurface contrast><ClassicComboPage /></ClassicSurface>} />\n',
    '           <CombosProvider>\n',
    '           </CombosProvider>\n',
  ];
  let host = read('src/templates/host/RecipeApp.tsx').replace(/\r\n/g, '\n');
  for (const line of COMBOS_HOST) {
    assert.equal(host.split(line).length, 2, `RecipeApp: la línea de combos, una vez: ${line.trim()}`);
    host = host.replace(line, '');
  }
  // LEG B0 + B1 (15/12/2026): el host monta la capa de privacidad de LEG, sus rutas legales y la
  // pieza de respaldo. Antes se comparaba con A.7b (A7B) más las líneas de combos; desde LEG, con
  // el host de BASE_LEG (lib.mjs), que ya trae las dos cosas. Las líneas de combos siguen exigidas arriba.
  let hostLeg = gitShow(BASE_LEG, 'src/templates/host/RecipeApp.tsx');
  for (const line of COMBOS_HOST) hostLeg = hostLeg.replace(line, '');
  // El único cambio de montaje, antes de comparar todo el host con LEG,
  // es la confirmación de la receta efectivamente montada, junto a su hook de fuentes.
  const anchor = '  useRecipeFonts(recipe.fonts);\n';
  assert.equal(hostLeg.split(anchor).length, 2);
  const approvedHost = "import { useMountedSurface } from '@/design/mounted';\n" +
    hostLeg.replace(anchor, anchor + '  useMountedSurface(recipe.id);\n');
  assert.equal(host, approvedHost, 'host completo, incluido el id real del montaje');
  assert.notEqual(host.replace('useMountedSurface(recipe.id)', 'useMountedSurface(null)'), approvedHost);
  const ref = { id: 'galeria', version: 1 };
  assert.equal(C.findCatalogEntry(ref), null, 'no está en el catálogo público');
  assert.equal(R.resolveRecipe(ref), null);
  assert.equal(R.resolvePilot(ref), null, 'el build habitual no trae el cargador de Galería');
  assert.deepEqual(Object.keys(R.PILOT_LOADERS), []);
  assert.deepEqual(R.PILOT_CATALOG, [R.gallery]);
  assert.deepEqual(C.catalogErrors([...C.TEMPLATE_CATALOG,...R.PILOT_CATALOG]), []);
  assert.equal(C.catalogVisibility(R.gallery,{esPiloto:false,actual:null}),'oculta');
  assert.equal(C.catalogVisibility(R.gallery,{esPiloto:true,actual:null}),'elegible');
  assert.equal(C.isOfferedToEveryone(R.gallery),false);
  assert.deepEqual([R.gallery.id,R.gallery.version,R.gallery.recipe,R.gallery.status,R.gallery.stores],
    ['galeria',1,'galeria','piloto',['retail']]);
  assert.deepEqual(R.gallery.capabilities, ['clarity','trust-badges','filtro-marca-segmento','probador','reels']);
  assert.doesNotMatch(read('src/lib/storeTemplates.ts'), /components\.recipe|registry\/catalog|TEMPLATE_CATALOG|atelier2|atelier-2/, 'storeTemplates.ts no nombra el catálogo nuevo');
});

// ── RG-4 ──────────────────────────────────────────────────────────────────────
test('C16 · RG-4: una versión publicada no cambia; el estado y la tarjeta quedan fuera de la huella', () => {
  // Catálogo ↔ lock, en los dos sentidos.
  const published = Object.fromEntries(C.TEMPLATE_CATALOG.map((e) => [`${e.id}@${e.version}`, sha(C.canonicalCatalogJson(e))]));
  assert.deepEqual(published, LOCK.versions, 'cada versión del catálogo tiene su huella y ninguna huella quedó sin versión (no se borra ni se cambia)');
  // Qué entra y qué no en la huella.
  const base = C.canonicalCatalogJson(SYN);
  const igual = {
    'cambiar el estado': (e) => { e.status = 'retirada'; },
    'cambiar el nombre': (e) => { e.identity.name = 'Otro nombre'; },
    'cambiar la descripción': (e) => { e.identity.description = 'Otra descripción.'; },
    'cambiar la miniatura': (e) => { e.identity.thumb.accent = '#ff0000'; },
    'cambiar el nombre de una sección en el editor': (e) => { e.sections.exclusive[0].label = 'Otro nombre'; },
    'reordenar las secciones de la tienda': (e) => { e.sections.shared.reverse(); },
  };
  for (const [nombre, patch] of Object.entries(igual)) assert.equal(C.canonicalCatalogJson(syn(patch)), base, nombre);
  const distinto = {
    'cambiar el id': (e) => { e.id = 'prueba-2'; },
    'cambiar la versión': (e) => { e.version = 2; },
    'sumar un tipo de tienda': (e) => { e.stores.push('wholesale'); e.capabilities.push('mayorista'); },
    'quitar una capacidad': (e) => { e.capabilities = []; },
    'sumar una capacidad': (e) => { e.capabilities.push('probador'); },
    'quitar una sección exclusiva': (e) => { e.sections.exclusive = []; },
    'cambiar la clave de una sección': (e) => { e.sections.exclusive[0].key = 'editorial'; },
    'cambiar el valor inicial de una opcional': (e) => { e.sections.optional[0].default = false; },
    'dejar de pintar una sección de la tienda': (e) => { e.sections.shared.pop(); },
    'cambiar la receta': (e) => { e.recipe = 'otra'; },
  };
  for (const [nombre, patch] of Object.entries(distinto)) assert.notEqual(C.canonicalCatalogJson(syn(patch)), base, nombre);
  assert.equal(sha(base), sha(C.canonicalCatalogJson(clone(SYN))), 'la huella es estable');
});

// ── RG-5 ──────────────────────────────────────────────────────────────────────
const capOf = (it) => it.id.replace(/^P\d+\./, '');
const FILAS_C = PARIDAD.items.filter((it) => it.cat === 'C');

test('C16 · RG-5: cada capacidad es una fila C de la matriz de paridad, y al revés', () => {
  assert.deepEqual([...C.TEMPLATE_CAPABILITIES].sort(), FILAS_C.map(capOf).sort());
  assert.equal(new Set(C.TEMPLATE_CAPABILITIES).size, C.TEMPLATE_CAPABILITIES.length);
  // La entrada de prueba declara exactamente las capacidades que la matriz da por cumplidas en Atelier 2.
  const cumple = FILAS_C.filter((it) => it.atelier2.estado === 'cumple').map(capOf).sort();
  assert.deepEqual([...DEV.capabilities].sort(), cumple, 'capacidades de la entrada de prueba');
  const no = FILAS_C.filter((it) => it.atelier2.estado !== 'cumple').map(capOf).sort();
  for (const c of no) assert.ok(!DEV.capabilities.includes(c), `${c} no está cumplida en Atelier 2 y la entrada de prueba la declara`);
  report('C16 · capacidades', table(FILAS_C.map((it) => ({ capacidad: capOf(it), fila: it.id, atelier2: it.atelier2.estado, entrada_de_prueba: DEV.capabilities.includes(capOf(it)) ? 'declara' : 'no' })), ['capacidad', 'fila', 'atelier2', 'entrada_de_prueba']));
});

// ── RG-6 ──────────────────────────────────────────────────────────────────────
const TODO_LEIDO = Object.fromEntries(C.TEMPLATE_CAPABILITIES.map((c) => [c, 'no-usa']));

test('C16 · RG-6: una tienda que usa algo que la plantilla no declara no la monta', () => {
  const ok = { storeType: 'retail', uses: TODO_LEIDO };
  assert.deepEqual(G.recipeGate(SYN, ok), { mount: true, block: null, missing: [] });
  // Cada capacidad no declarada, usada: bloquea y dice cuál.
  for (const c of C.TEMPLATE_CAPABILITIES) {
    const d = G.recipeGate(SYN, { storeType: 'retail', uses: { ...TODO_LEIDO, [c]: 'usa' } });
    if (SYN.capabilities.includes(c)) assert.deepEqual(d, { mount: true, block: null, missing: [] }, `${c} está declarada`);
    else assert.deepEqual(d, { mount: false, block: 'capacidad', missing: [c] }, c);
  }
  assert.deepEqual(G.recipeGate(SYN, { storeType: 'retail', uses: { ...TODO_LEIDO, outfits: 'usa', probador: 'usa' } }).missing, ['probador', 'outfits']);
  // Lo declarado no hace falta leerlo; lo no declarado, sí.
  assert.equal(G.recipeGate(SYN, { storeType: 'retail', uses: { ...TODO_LEIDO, reels: 'sin-verificar' } }).mount, true, 'una capacidad declarada no se lee');
  assert.deepEqual(G.recipeGate(SYN, { storeType: 'retail', uses: { ...TODO_LEIDO, probador: 'leyendo' } }), { mount: false, block: 'verificando', missing: [] });
  assert.deepEqual(G.recipeGate(SYN, { storeType: 'retail', uses: { ...TODO_LEIDO, probador: 'sin-verificar' } }), { mount: false, block: 'sin-verificar', missing: [] });
  const { probador: _, ...sinProbador } = TODO_LEIDO;
  assert.deepEqual(G.recipeGate(SYN, { storeType: 'retail', uses: sinProbador }), { mount: false, block: 'sin-verificar', missing: [] }, 'lo que falta cuenta como no leído');
  assert.deepEqual(G.recipeGate(SYN, { storeType: 'retail', uses: { ...TODO_LEIDO, probador: true } }), { mount: false, block: 'sin-verificar', missing: [] }, 'un valor raro cuenta como no leído');
  assert.deepEqual(G.recipeGate(SYN, { storeType: 'retail', uses: {} }).block, 'sin-verificar');
  // Un uso seguro gana a una lectura pendiente: no se espera para decir que no.
  assert.equal(G.recipeGate(SYN, { storeType: 'retail', uses: { ...TODO_LEIDO, probador: 'leyendo', outfits: 'usa' } }).block, 'capacidad');
  // Tipo de tienda.
  for (const storeType of ['wholesale', null, undefined, '', 'Retail', 'store_2']) {
    assert.deepEqual(G.recipeGate(SYN, { storeType, uses: TODO_LEIDO }), { mount: false, block: 'tipo-de-tienda', missing: [] }, String(storeType));
  }
  const dual = syn((e) => { e.stores = ['retail', 'wholesale']; e.capabilities = ['reels', 'mayorista']; });
  assert.equal(G.recipeGate(dual, { storeType: 'wholesale', uses: { ...TODO_LEIDO, mayorista: 'usa' } }).mount, true, 'una plantilla que declara mayorista se monta en mayorista');
  // Entrada inválida: nunca.
  assert.deepEqual(G.recipeGate(syn((e) => { e.layout = 'x'; }), ok), { mount: false, block: 'entrada-invalida', missing: [] });
  // Con la entrada de prueba de Atelier 2.
  assert.equal(G.recipeGate(DEV, ok).mount, true);
  assert.deepEqual(G.recipeGate(DEV, { storeType: 'retail', uses: { ...TODO_LEIDO, 'trust-badges': 'usa' } }), { mount: false, block: 'capacidad', missing: ['trust-badges'] });
  assert.deepEqual(G.recipeGate(DEV, { storeType: 'retail', uses: { ...TODO_LEIDO, outfits: 'usa' } }), { mount: false, block: 'capacidad', missing: ['outfits'] });
  assert.equal(G.recipeGate(DEV, { storeType: 'wholesale', uses: { ...TODO_LEIDO, mayorista: 'usa' } }).block, 'tipo-de-tienda');
  assert.equal(G.recipeGate(DEV, { storeType: 'retail', uses: { ...TODO_LEIDO, clarity: 'usa', probador: 'usa', reels: 'usa', 'filtro-marca-segmento': 'usa' } }).mount, true, 'lo que Atelier 2 cumple no bloquea');
});

test('C16 · RG-6: con una entrada equivalente a las v1, la misma decisión que decideTemplateApp en todas las combinaciones', () => {
  // Las v1: sólo minorista y sin outfits. El resto no las limita (lo cumplen o no depende de la plantilla).
  const v1 = syn((e) => { e.stores = ['retail']; e.capabilities = C.TEMPLATE_CAPABILITIES.filter((c) => c !== 'outfits' && c !== 'mayorista'); });
  assert.deepEqual(C.catalogEntryErrors(v1), []);
  const BLOQUE = { mayorista: 'tipo-de-tienda', outfits: 'capacidad', verificando: 'verificando', 'outfits-sin-verificar': 'sin-verificar' };
  const tipos = ['retail', 'wholesale', null, undefined, '', 'Retail', 'store_2'];
  const interruptores = [true, false, undefined, null, 0, 1, 'false'];
  const lecturas = ['sin-leer', 'leyendo', 'error', 'cualquier-cosa', [], [{ active: true }], [{ active: false }], [{ active: true, items: 0 }], [{ active: true, items: 2 }], [{ active: null }, { active: true, items: null }]];
  let n = 0;
  for (const storeType of tipos) for (const outfitsSection of interruptores) for (const mostrarOutfit of interruptores) for (const outfits of lecturas) {
    const viejo = decideTemplateApp({ enabled: true, template: { id: 'atelier', version: 1 }, storeType, outfitsSection, mostrarOutfit, outfits });
    const nuevo = G.recipeGate(v1, { storeType, uses: { outfits: G.outfitsUse({ outfitsSection, mostrarOutfit, outfits }), mayorista: G.mayoristaUse(storeType) } });
    const caso = JSON.stringify({ storeType, outfitsSection, mostrarOutfit, outfits });
    assert.equal(nuevo.mount, viejo.kit !== null, caso);
    assert.equal(nuevo.block, viejo.block === null ? null : BLOQUE[viejo.block], caso);
    n++;
  }
  assert.equal(n, tipos.length * interruptores.length ** 2 * lecturas.length);
  assert.ok(n >= 3000, `${n} combinaciones`);
});

// ── RG-7 ──────────────────────────────────────────────────────────────────────
test('C16 · RG-7: nada de la tienda importa el registro; el registro sólo llega a las recetas por carga diferida', () => {
  assert.deepEqual(files(REG, /./), [CATALOG_FILE, GATE_FILE, RECIPES_FILE], 'el registro son tres archivos de código, sin estilos');
  const isRegistry = (spec) => /(^|\/)registry(\/|$)/.test(spec);
  const importers = [];
  for (const f of [...files('src', /\.tsx?$/), ...files('dev', /\.tsx?$/)]) {
    if (f.startsWith(`${REG}/`)) continue;
    if (importsOf(read(f)).some(isRegistry)) importers.push(f);
  }
  // A.8: sólo la entrada de desarrollo. Ni Classic, ni App.tsx, ni el núcleo, ni los kits.
  // H9 (14/12/2026, con OK de Agus): más el montaje de producción, que App.tsx baja en diferido (C3.1).
  // L2 (15/12/2026, autorizado por Agus): la vista previa del diseñador y su guarda de escrituras leen
  // SÓLO el catálogo (datos puros, sin imports), detrás del interruptor; nunca el gate ni las recetas.
  const PREVIEW = ['src/lib/templatePreview.ts', 'src/lib/templatePreviewGuard.ts'];
  for (const f of PREVIEW) assert.deepEqual(importsOf(read(f)).filter(isRegistry), ['@/templates/registry/catalog'], `${f}: del registro, sólo el catálogo`);
  assert.deepEqual(importers.sort(), [MOUNT_FILE, DEV_CATALOG_FILE, 'src/RecipeStoreApp.tsx', ...PREVIEW].sort());
  // Qué importa cada archivo del registro.
  assert.deepEqual(importsOf(read(CATALOG_FILE)), [], 'el catálogo no importa nada');
  // Dos importaciones diferidas exactas. Ningún tercero puede usar el flag
  // del piloto, e import.meta sigue prohibido fuera de esta única expresión.
  const pilotTable = "export const PILOT_LOADERS: RecipeLoaders = import.meta.env.VITE_DESIGN_PILOT === '1' ? { galeria: () => import('../galeria/recipe').then((m) => m.galeriaRecipe), } : {};";
  assert.equal(norm(read(RECIPES_FILE)).split(pilotTable).length, 2);
  assert.deepEqual(importsOf(read(RECIPES_FILE)).sort(),
    ['../galeria/recipe','../mostrador/recipe','../shared/recipe','./catalog']);
  assert.ok(exists('src/templates/galeria/recipe.ts'));
  assert.match(norm(read('src/templates/galeria/recipe.ts')), /export const galeriaRecipe: Recipe = \{ id: 'galeria', kit: galeriaKit,/);
  assert.match(norm(read(RECIPES_FILE)), /return resolveRecipe\(ref, PILOT_CATALOG, PILOT_LOADERS\);/);
  assert.match(norm(read(RECIPES_FILE)), /import type \{ Recipe \} from '\.\.\/shared\/recipe';/, 'de la receta, sólo el tipo');
  assert.deepEqual(importsOf(read(GATE_FILE)).sort(), ['./catalog', '@/lib/outfitsGate']);
  for (const f of [CATALOG_FILE, RECIPES_FILE, GATE_FILE]) {
    const source = stripComments(read(f));
    const src = f === RECIPES_FILE
      ? source.replace("import.meta.env.VITE_DESIGN_PILOT === '1'", "PILOT_FLAG")
      : source;
    assert.doesNotMatch(src, /from 'react|\.css'|@\/context\/|@\/components\/|@\/hooks\/|@\/pages\/|\bwindow\b|\bdocument\b|import\.meta/, `${f}: sin React, estilos, contextos, componentes ni navegador`);
  }
  // Las recetas, sólo con import() diferido: ningún import estático de una plantilla en el registro ni en el catálogo de prueba.
  for (const f of [RECIPES_FILE, DEV_CATALOG_FILE, MOUNT_FILE]) {
    const estaticos = [...stripComments(read(f)).matchAll(/^\s*import\s[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]);
    assert.deepEqual(estaticos.filter((s) => /templates\/(?!registry\/|shared\/|host\/)[^/]+\/|\.\.\/(?!shared\/)[a-z0-9]+\//.test(s)), [], `${f}: importa una plantilla de forma directa`);
  }
  assert.match(norm(read(DEV_CATALOG_FILE)), /atelier2: \(\) => import\('@\/templates\/atelier2\/recipe'\)\.then\(\(m\) => m\.atelier2Recipe\),/);
});

// ── RG-8 ──────────────────────────────────────────────────────────────────────
test('C16 · RG-8: cada entrada tiene su receta y cada receta su entrada; el nombre coincide con la carpeta', async () => {
  const pares = [
    ['tienda', C.TEMPLATE_CATALOG, R.RECIPE_LOADERS, RECIPES_FILE],
    ['prueba', D.DEV_CATALOG, D.DEV_RECIPE_LOADERS, DEV_CATALOG_FILE],
  ];
  for (const [nombre, catalog, loaders, file] of pares) {
    assert.deepEqual([...new Set(catalog.map((e) => e.recipe))].sort(), Object.keys(loaders).sort(), `${nombre}: recetas del catálogo ↔ tabla`);
    const src = norm(read(file));
    for (const key of Object.keys(loaders)) {
      assert.ok(exists(`src/templates/${key}/recipe.ts`), `${nombre}: no existe src/templates/${key}/recipe.ts`);
      assert.match(src, new RegExp(`\\b${key}: \\(\\) => import\\('(?:@/templates|\\.\\.)/${key}/recipe'\\)`), `${nombre}: «${key}» tiene que bajar src/templates/${key}/recipe`);
      assert.equal(typeof loaders[key], 'function');
    }
    for (const e of catalog) assert.ok(R.resolveRecipe({ id: e.id, version: e.version }, catalog, loaders), `${nombre}: ${e.id}@${e.version} resuelve`);
  }
  // Resolución exacta, con datos sintéticos.
  const receta = { id: 'prueba', sections: { exclusive: ['lookbook'], optional: ['manifiesto'] } };
  const loaders = { prueba: async () => receta };
  const r = R.resolveRecipe({ id: 'prueba', version: 1 }, [SYN], loaders);
  assert.equal(r.entry, SYN);
  assert.equal(await r.load(), receta);
  assert.equal(R.resolveRecipe({ id: 'prueba', version: 2 }, [SYN], loaders), null, 'otra versión');
  assert.equal(R.resolveRecipe({ id: 'otra', version: 1 }, [SYN], loaders), null, 'otro id');
  assert.equal(R.resolveRecipe(null, [SYN], loaders), null);
  assert.equal(R.resolveRecipe({ id: 'prueba', version: 1 }, [SYN], {}), null, 'entrada sin receta');
  assert.equal(R.resolveRecipe({ id: 'prueba', version: 1 }, [SYN], { otra: async () => receta }), null, 'receta de otro nombre');
  assert.equal(R.resolveRecipe({ id: 'prueba', version: 1 }, [syn((e) => { e.recipe = 'constructor'; })], {}), null, 'un nombre heredado de Object no es una receta');
  assert.equal(R.resolveRecipe({ id: 'prueba', version: 1 }, [SYN], { prueba: 'no-es-funcion' }), null);
  assert.equal(R.resolveRecipe({ id: 'prueba', version: 1 }, [syn((e) => { e.columns = 3; })], loaders), null, 'una entrada inválida no resuelve');
  // Por defecto mira el catálogo y la tabla de la tienda, vacíos: nada resuelve.
  assert.equal(R.resolveRecipe({ id: 'atelier-2', version: 1 }), null);
  assert.equal(R.resolveRecipe({ id: 'atelier', version: 1 }), null, 'las v1 no están en el catálogo nuevo');
});

// ── RG-9 ──────────────────────────────────────────────────────────────────────
test('C16 · RG-9: las secciones declaradas son las que la receta ofrece al editor, ni más ni menos', async () => {
  const receta = (exclusive, optional) => ({ id: 'prueba', sections: { exclusive, optional } });
  assert.deepEqual(R.recipeMismatch(SYN, receta(['lookbook'], ['manifiesto'])), []);
  const malas = [receta([], ['manifiesto']), receta(['lookbook', 'otra'], ['manifiesto']), receta(['lookbook'], []), receta(['lookbook'], ['manifiesto', 'otra']), receta(['manifiesto'], ['lookbook']), receta(['editorial'], ['manifiesto'])];
  for (const m of malas) {
    assert.notDeepEqual(R.recipeMismatch(SYN, m), [], JSON.stringify(m.sections));
    await assert.rejects(R.resolveRecipe({ id: 'prueba', version: 1 }, [SYN], { prueba: async () => m }).load(), /no coincide con prueba@1/, JSON.stringify(m.sections));
  }
  // El orden no importa.
  const dos = syn((e) => { e.sections.exclusive.push({ key: 'editorial', label: 'Editorial' }); });
  assert.deepEqual(R.recipeMismatch(dos, receta(['editorial', 'lookbook'], ['manifiesto'])), []);
  // La receta real de la entrada de prueba (se lee del código: no se ejecuta la plantilla).
  for (const e of [...C.TEMPLATE_CATALOG, ...D.DEV_CATALOG]) {
    const src = norm(read(`src/templates/${e.recipe}/recipe.ts`));
    const m = src.match(/sections: \{ exclusive: \[(.*?)\], optional: \[(.*?)\] \}/);
    assert.ok(m, `${e.recipe}: la receta declara sus secciones`);
    const claves = (s) => [...s.matchAll(/'([^']+)'/g)].map((x) => x[1]);
    assert.deepEqual(R.recipeMismatch(e, receta(claves(m[1]), claves(m[2]))), [], `${e.id}@${e.version}`);
  }
  assert.match(norm(read('src/templates/shared/recipe.ts')), /sections: \{ exclusive: readonly string\[\]; optional: readonly string\[\] \};/, 'toda receta declara sus secciones (obligatorio)');
  // Secciones de la tienda que pinta Atelier 2: las de su portada, menos las insignias (ocultas a propósito) y los outfits.
  const natives = [...norm(read('src/templates/core/home/plan.ts')).match(/HOME_NATIVE_KEYS: readonly FixedHomeKey\[\] = \[(.*?)\]/)[1].matchAll(/'(\w+)'/g)].map((x) => x[1]);
  const extras = [...norm(read('src/templates/shared/StoreContent.tsx')).match(/EXTRA_FIXED: readonly FixedHomeKey\[\] = \[(.*?)\]/)[1].matchAll(/'(\w+)'/g)].map((x) => x[1]);
  assert.match(norm(read('src/templates/atelier2/Home.tsx')), /hideTrustBadges: !trustBadgesBacked\(\)/);
  assert.match(norm(read('src/templates/atelier2/facts.ts')), /export function trustBadgesBacked\(\): boolean \{ return false; \}/);
  assert.deepEqual([...DEV.sections.shared].sort(), [...natives, ...extras.filter((k) => k !== 'trust_badges'), 'custom'].sort(), 'secciones de la tienda de la entrada de prueba');
});

// ── RG-10 ─────────────────────────────────────────────────────────────────────
test('C16 · RG-10: el catálogo no importa nada, es TypeScript borrable y su copia del ERP es idéntica', () => {
  const src = stripComments(read(CATALOG_FILE));
  assert.deepEqual(importsOf(read(CATALOG_FILE)), []);
  assert.doesNotMatch(src, /\bimport\b|\brequire\s*\(|\benum\b|\bnamespace\b|\bdeclare\b|import\.meta|process\.env/, 'sin imports ni TypeScript que haya que compilar');
  assert.match(read(CATALOG_FILE), /canónico: procurva-storefront\/src\/templates\/registry\/catalog\.ts/);
  assert.match(read(CATALOG_FILE), /espejo: {3}procurva2\/components\/catalog\/editor\/templateCatalog\.ts/);
  const script = norm(read('scripts/check-template-catalog-mirror.mjs'));
  assert.match(script, /const CANONICAL = resolve\(repoRoot, 'src\/templates\/registry\/catalog\.ts'\);/);
  assert.match(script, /const MIRROR = resolve\(erpRoot, 'components\/catalog\/editor\/templateCatalog\.ts'\);/);
  assert.equal(JSON.parse(read('package.json')).scripts['check:template-catalog'], 'node scripts/check-template-catalog-mirror.mjs');
  if (process.env.PROCURVA2_DIR) {
    const r = spawnSync(process.execPath, ['scripts/check-template-catalog-mirror.mjs'], { cwd: repoRoot, encoding: 'utf8' });
    assert.equal(r.status, 0, `el espejo del ERP divergió:\n${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /OK \(canónico y espejo idénticos\)/);
    report('C16 · espejo del ERP', `idéntico (${process.env.PROCURVA2_DIR})`);
  } else report('C16 · espejo del ERP', 'NO comprobado en esta corrida: pasar PROCURVA2_DIR=<carpeta del ERP con el espejo>');
});

// ── RG-11 ─────────────────────────────────────────────────────────────────────
test('C16 · RG-11: una retirada no se elige para una tienda nueva; una piloto no se ofrece a todos', () => {
  const con = (status) => syn((e) => { e.status = status; });
  const ref = { id: 'prueba', version: 1 };
  const piloto = { esPiloto: true, actual: null };
  const comun = { esPiloto: false, actual: null };
  // Retirada: nadie la elige, ni una empresa piloto. Quien la tiene la conserva.
  assert.equal(C.canSelectTemplate(con('retirada'), piloto), false);
  assert.equal(C.canSelectTemplate(con('retirada'), comun), false);
  assert.equal(C.catalogVisibility(con('retirada'), piloto), 'oculta');
  assert.equal(C.catalogVisibility(con('retirada'), comun), 'oculta');
  assert.equal(C.catalogVisibility(con('retirada'), { esPiloto: false, actual: ref }), 'en-uso');
  assert.equal(C.catalogVisibility(con('retirada'), { esPiloto: true, actual: { id: 'prueba', version: 2 } }), 'oculta', 'tener otra versión no la muestra');
  assert.equal(C.catalogVisibility(con('retirada'), { esPiloto: true, actual: { id: 'otra', version: 1 } }), 'oculta');
  // Piloto: sólo empresas piloto. No está ofrecida a todos.
  assert.equal(C.canSelectTemplate(con('piloto'), piloto), true);
  assert.equal(C.canSelectTemplate(con('piloto'), comun), false);
  assert.equal(C.canSelectTemplate(con('piloto'), { esPiloto: 'true' }), false, 'sólo true booleano');
  assert.equal(C.catalogVisibility(con('piloto'), comun), 'oculta');
  assert.equal(C.catalogVisibility(con('piloto'), piloto), 'elegible');
  assert.equal(C.catalogVisibility(con('piloto'), { esPiloto: false, actual: ref }), 'en-uso', 'dejó de ser piloto pero la tiene: la ve para poder volver');
  assert.equal(C.isOfferedToEveryone(con('piloto')), false);
  assert.equal(C.isOfferedToEveryone(con('retirada')), false);
  // Disponible: todos.
  assert.equal(C.isOfferedToEveryone(con('disponible')), true);
  assert.equal(C.canSelectTemplate(con('disponible'), comun), true);
  assert.equal(C.catalogVisibility(con('disponible'), comun), 'elegible');
  assert.equal(C.catalogVisibility(con('disponible'), { esPiloto: false, actual: ref }), 'en-uso');
  // Una entrada inválida no se ofrece ni se elige, tenga el estado que tenga.
  const mala = syn((e) => { e.status = 'disponible'; e.layout = 'x'; });
  assert.equal(C.canSelectTemplate(mala, piloto), false);
  assert.equal(C.isOfferedToEveryone(mala), false);
  assert.equal(C.catalogVisibility(mala, { esPiloto: true, actual: ref }), 'oculta');
  for (const raro of ['borrador', '', undefined, null, 'Disponible']) {
    const e = syn((x) => { x.status = raro; });
    assert.equal(C.canSelectTemplate(e, piloto), false, String(raro));
    assert.equal(C.isOfferedToEveryone(e), false, String(raro));
  }
  // La entrada de prueba es piloto: nunca ofrecida a todos.
  assert.equal(DEV.status, 'piloto');
  assert.equal(C.isOfferedToEveryone(DEV), false);
});

// ── RG-12 ─────────────────────────────────────────────────────────────────────
test('C16 · RG-12: nada del registro ni de la entrada de desarrollo escribe la plantilla de una tienda ni llama al servidor', () => {
  for (const f of [...files(REG, /\.tsx?$/), ...files('dev/recipe', /\.tsx?$/)]) {
    const src = stripComments(read(f));
    assert.doesNotMatch(src, /@\/lib\/supabase|@supabase\/|\.rpc\s*\(|\.from\s*\(\s*['"]|storefront_template_|plantilla_permitida|functions\/v1/, `${f}: sin acceso al servidor`);
    if (f !== 'dev/recipe/guard.ts') assert.doesNotMatch(src, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/, `${f}: sin pedidos de red`);
    assert.doesNotMatch(src, /settings\.template|storefront_config|localStorage|sessionStorage|document\.cookie/, `${f}: no guarda ni lee la plantilla de una tienda`);
  }
  // La entrada de desarrollo sigue bajo la guarda de escrituras, primero y siempre (C15 · EN-2 lo exige entero).
  const firstLine = stripComments(read('dev/recipe/RecipeDevApp.tsx')).split('\n').map((l) => l.trim()).find((l) => l.startsWith('import'));
  assert.equal(firstLine, "import './guard';");
  // No hay SQL ni funciones del servidor en esta etapa.
  assert.deepEqual(files('supabase', /\.sql$/).filter((f) => /catalog|registro|a8/i.test(f)), []);
});

// ── RG-13 ─────────────────────────────────────────────────────────────────────
test('C16 · RG-13: los borradores quedan fuera de `src/`; la entrada de prueba de Atelier 2 sólo existe en `dev/`', async () => {
  // El id y el catálogo de prueba no aparecen en nada que entre a un build publicado.
  const produccion = [...files('src', /\.(tsx?|css|json)$/), 'index.html', 'vite.config.ts', 'vercel.json', ...files('api', /\.(ts|js|mjs)$/)];
  for (const f of produccion) {
    const src = read(f);
    assert.doesNotMatch(src, /['"`]atelier-2['"`]/, `${f}: nombra la entrada de prueba`);
    assert.doesNotMatch(src, /DEV_CATALOG|DEV_RECIPE_LOADERS|DEV_RECIPE_REF|devCatalog/, `${f}: nombra el catálogo de prueba`);
  }
  // Atelier 2 no está en ningún registro de la tienda.
  assert.ok(!C.TEMPLATE_CATALOG.some((e) => e.recipe === 'atelier2' || /atelier-?2/.test(e.id)));
  assert.ok(!Object.keys(R.RECIPE_LOADERS).includes('atelier2'));
  assert.doesNotMatch(read('src/lib/storeTemplates.ts'), /atelier2/);
  // Registro cerrado: no basta con añadir otra receta al lado de Mostrador.
  // La variante apagada ha de desaparecer del JS empaquetado, no sólo del menú.
  const registrySource = stripComments(read(RECIPES_FILE));
  assert.deepEqual([...registrySource.matchAll(/import\s*\(\s*'([^']+)'\s*\)/g)].map((m) => m[1]),
    ['../mostrador/recipe','../galeria/recipe']);
  assert.equal([...registrySource.matchAll(/import\s*\(/g)].length, 2, 'ningún otro import() en la tabla');
  const active = await load('recipes-pilot', "export * from './src/templates/registry/recipes.ts';", true);
  assert.deepEqual(Object.keys(active.RECIPE_LOADERS), ['mostrador']);
  assert.deepEqual(Object.keys(active.PILOT_LOADERS), ['galeria']);
  const ref = { id:'galeria', version:1 };
  assert.equal(active.resolvePilot(ref).entry, active.gallery);
  assert.equal(active.resolveRecipe(ref), null);
  for (const invalid of [null, {...ref,version:2}, {...ref,version:'1'}, {...ref,id:'desconocida'},
    {...ref,id:'mostrador'}, {...ref,id:'atelier-2'}, {...ref,id:'constructor'}]) {
    assert.equal(active.resolvePilot(invalid), null, JSON.stringify(invalid));
  }
  for (const [storeType,outfits,allowed] of [
    ['retail','no-usa',true], ['retail','usa',false], ['retail','leyendo',false],
    ['retail','sin-verificar',false], ['wholesale','no-usa',false], [null,'no-usa',false],
  ]) {
    assert.equal(G.recipeGate(active.gallery, {storeType,uses:{mayorista:G.mayoristaUse(storeType),outfits}}).mount, allowed);
  }
  for (const value of ['0','true','1']) {
    const {outputFiles} = await build({
      entryPoints:[resolve(repoRoot,RECIPES_FILE)], bundle:true, write:false, format:'esm',
      external:['../mostrador/recipe','../galeria/recipe'], minify:true,
      define:{'import.meta.env.VITE_DESIGN_PILOT':JSON.stringify(value)},
    });
    const js = outputFiles[0].text;
    assert.ok(js.includes('../mostrador/recipe'));
    assert.equal(js.includes('../galeria/recipe'), value === '1');
    assert.ok(!js.includes('../atelier2/recipe'));
  }
  const prod = norm(read('src/RecipeStoreApp.tsx'));
  assert.ok(prod.includes("const pilot = import.meta.env.VITE_DESIGN_PILOT === '1' ? resolvePilot(templateRef) : null;"));
  assert.ok(prod.includes('return pilot ? <PilotCheck registered={pilot} fallback={fallback} /> : <>{fallback}</>;'));
  assert.ok(prod.includes("if (!companyId || !storeKey || storeType !== 'retail') return <>{fallback}</>;"));
  assert.ok(prod.includes('const key = JSON.stringify([companyId, storeKey, storeType]);'));
  assert.ok(prod.includes('if (allowed?.key !== key) return <LoadingScreen />;'));
  assert.ok(prod.includes('return allowed.value ? <GatedRecipe registered={registered} fallback={fallback} /> : <>{fallback}</>;'));
  assert.ok(prod.includes("supabase.rpc('storefront_design_galeria', { p_company_id:companyId, p_store_key:storeKey, p_preview:channel?.handshakeComplete === true, })"));
  assert.ok(prod.includes('result(!error && data === true), () => result(false)'));
  // El catálogo de prueba vive en dev/ y sólo lo usa el montaje de desarrollo.
  // H7: Mostrador V2 se suma al catálogo de prueba (sólo desarrollo); el montaje sigue con Atelier 2 por defecto.
  assert.deepEqual(D.DEV_CATALOG.map((e) => `${e.id}@${e.version}`), ['atelier-2@1', 'mostrador@1']);
  // H9/L1: Mostrador está en el catálogo de la tienda sólo con las versiones publicadas (RG-3).
  assert.deepEqual(C.TEMPLATE_CATALOG.filter((e) => e.recipe === 'mostrador' || /mostrador/.test(e.id)).map((e) => `${e.id}@${e.version}:${e.status}`), PUBLICADAS.map((p) => p.split(':').slice(0, 2).join(':')));
  assert.deepEqual(D.DEV_RECIPE_REF, { id: 'atelier-2', version: 1 });
  const usan = [...files('src', /\.tsx?$/), ...files('dev', /\.tsx?$/)].filter((f) => f !== DEV_CATALOG_FILE && /devCatalog/.test(stripComments(read(f))));
  assert.deepEqual(usan, [MOUNT_FILE]);
  // El montaje hace el camino del registro: no trae la receta por su cuenta.
  const mount = norm(read(MOUNT_FILE));
  assert.match(mount, /const registered = resolveRecipe\(DEV_RECIPE_REF, DEV_CATALOG, DEV_RECIPE_LOADERS\);/);
  assert.match(mount, /const recipePromise = registered \? registered\.load\(\) : Promise\.reject\(/);
  assert.match(mount, /const recipe = use\(recipePromise\);/);
  assert.match(mount, /<RecipeApp recipe=\{recipe\}/);
  assert.doesNotMatch(mount, /atelier2Recipe|templates\/atelier2/, 'el montaje no nombra la receta: la encuentra por el registro');
  // El id de prueba no choca con el registro de las v1.
  assert.doesNotMatch(read('src/lib/storeTemplates.ts'), /id: 'atelier-2'/);
});

// ── Tamaño (informe) ──────────────────────────────────────────────────────────
test('C16 · informe: tamaño del catálogo', () => {
  const gz = (s) => gzipSync(Buffer.from(s)).length;
  const rows = [
    { que: 'catalog.ts (fuente, gzip)', bytes: gz(read(CATALOG_FILE)) },
    { que: 'catálogo de la tienda (entradas, gzip)', bytes: C.TEMPLATE_CATALOG.length ? gz(JSON.stringify(C.TEMPLATE_CATALOG)) : 0 },
    { que: 'entrada de prueba de Atelier 2 (JSON, gzip)', bytes: gz(JSON.stringify(D.DEV_CATALOG)) },
    { que: '30 entradas como la de prueba (JSON, gzip, por entrada)', bytes: Math.round(gz(JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ ...DEV, id: `plantilla-${i}`, recipe: `plantilla${i}`, identity: { ...DEV.identity, name: `Plantilla ${i}` } })))) / 30) },
  ];
  report('C16 · tamaño del catálogo', table(rows, ['que', 'bytes']));
  // Regla para cuando haya plantillas: hasta 150 B gzip por entrada en promedio.
  if (C.TEMPLATE_CATALOG.length >= 5) assert.ok(gz(JSON.stringify(C.TEMPLATE_CATALOG)) / C.TEMPLATE_CATALOG.length <= 150, 'más de 150 B gzip por plantilla en promedio');
});
