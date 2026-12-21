import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = resolve('.');
const original = (path) => execFileSync('git', ['show', '71ce704:' + path], {encoding:'utf8'}).replace(/\r\n/g, '\n');
const caseId = '00000000-0000-4000-8000-000000000001';
const uuid = '11111111-1111-4111-8111-111111111111';
const text = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

async function load(base, modules) {
  mkdirSync('node_modules/.cache/pilot-checks', { recursive: true });
  const outfile = resolve(
    'node_modules/.cache/pilot-checks',
    'branch-' + process.pid + '.mjs',
  );
  await build({
    stdin: {
      contents: modules.map((p) => "export * from './src/" + p + "';").join('\n'),
      resolveDir: base,
      loader: 'ts',
    },
    bundle: true,
    packages: 'external',
    platform: 'node',
    format: 'esm',
    outfile,
    alias: { '@': resolve(base, 'src') },
    external: ['../galeria/recipe', '../mostrador/recipe'],
    define: { 'import.meta.env': JSON.stringify({ VITE_DESIGN_PILOT:'1' }) },
  });
  return import(pathToFileURL(outfile).href);
}
const registry = ['templates/registry/recipes', 'templates/registry/catalog', 'templates/registry/gate'];
const branch = await load(root, [
  ...registry,
  'lib/previewChannel',
  'lib/writeGuard',
  'design/collection',
  'design/focus',
  'design/approval',
  'design/match',
  'design/published',
  'design/profiles',
  'design/visual',
  'templates/core/home/customProducts',
]);

const retail = { id: 'galeria', version: 1 };

test('Registro y catálogo públicos no resuelven la receta de piloto', () => {
  assert.match(original('src/templates/registry/recipes.ts'), /const PILOT_LOADERS: RecipeLoaders = \{\};/);
  const m = branch;
  assert.deepEqual(m.PILOT_CATALOG, [m.gallery]);
  assert.deepEqual(Object.keys(m.PILOT_LOADERS), ['galeria']);
  assert.deepEqual(m.catalogErrors([...m.TEMPLATE_CATALOG, ...m.PILOT_CATALOG]), []);
  assert.equal(m.catalogVisibility(m.gallery, { esPiloto: true, actual: null }), 'elegible');
  assert.equal(m.isOfferedToEveryone(m.gallery), false);
  const usage = outfits => ({ storeType:'retail', uses:{ mayorista:'no-usa', outfits } });
  assert.equal(m.recipeGate(m.gallery, usage('no-usa')).mount, true);
  assert.equal(m.recipeGate(m.gallery, usage('leyendo')).block, 'verificando');
  assert.equal(m.recipeGate(m.gallery, usage('sin-verificar')).block, 'sin-verificar');
  for (const ref of [null, {...retail,version:'1'}, {...retail,id:'mostrador'}, {...retail,id:'atelier-2'}]) {
    assert.equal(m.resolvePilot(ref), null);
  }
  {
    assert.equal(m.findCatalogEntry(retail), null);
    assert.equal(m.resolveRecipe(retail), null);
    assert.equal(m.catalogVisibility(m.gallery, { esPiloto: false, actual: null }), 'oculta');
    assert.equal(m.gallery.stores.join(), 'retail');
    assert.deepEqual(m.catalogEntryErrors(m.gallery), []);
    assert.equal(m.recipeGate(m.gallery, { storeType: 'wholesale', uses: {} }).mount, false);
    assert.equal(
      m.recipeGate(m.gallery, { storeType: 'retail', uses: { mayorista: 'no-usa', outfits: 'usa' } }).mount,
      false,
    );
  }
  assert.equal(branch.resolvePilot(retail).entry, branch.gallery);
  assert.equal(branch.resolvePilot({ ...retail, version: 2 }), null);
});
test('Contrato integrado conserva exclusivamente imports diferidos exactos', () => {
  const src = text('src/templates/registry/recipes.ts').replace(/\/\*[^]*?\*\//g, '');
  assert.deepEqual(
    [...src.matchAll(/import\('([^']+)'\)/g)].map((m) => m[1]),
    ['../mostrador/recipe', '../galeria/recipe'],
  );
  assert.equal((src.match(/import\s*\(/g) ?? []).length, 2);
  assert.equal((src.match(/from\s+['"]\.\.\/(?:mostrador|galeria)\//g) ?? []).length, 0);
});
test('Canal de vista previa deniega origen, ventana, canal, documento, tienda y empresa incorrectos', () => {
  const origin = 'https://procurva.app',
    parent = { postMessage() {} };
  let receive;
  const win = {
    parent,
    addEventListener(name, fn) {
      receive = fn;
    },
    removeEventListener() {},
  };
  const ch = branch.createPreviewChannel({ win, marked: true, origins: [origin], timeoutMs: 500 });
  ch.start();
  const id = { companyId: caseId, storeKey: 'retail', slug: 'marca' };
  ch.setIdentity(id);
  const channel = 'a'.repeat(32),
    doc = ch.doc;
  const packet = { origin, source: parent, data: { type: 'pc:compare/1', doc, channel, ...id } };
  const send = (data) => receive({ ...packet, data: { ns: 'procurva.preview', v: 1, channel, ...data } });
  send({ type: 'hello', expect: id });
  assert.equal(ch.acceptsDesign(packet), false);
  send({ type: 'ack', doc });
  assert.equal(ch.acceptsDesign(packet), true);
  for (const k of ['doc', 'channel', 'companyId', 'storeKey'])
    assert.equal(ch.acceptsDesign({ ...packet, data: { ...packet.data, [k]: 'otro' } }), false);
  assert.equal(ch.acceptsDesign({ ...packet, source: {} }), false);
  assert.equal(ch.acceptsDesign({ ...packet, origin: 'https://example.org' }), false);
  send({ type: 'hello', expect: id, channel: 'b'.repeat(32) });
  assert.equal(ch.acceptsDesign(packet), false);
  ch.stop();
});
test('La nueva lectura de permiso no habilita escrituras', () => {
  const rpc = (name) => branch.blockedReason('POST', 'https://example.org/rest/v1/rpc/' + name);
  assert.equal(rpc('storefront_design_galeria'), null);
  for (const n of ['storefront_design_write', 'storefront_design_read', 'create_order']) assert.ok(rpc(n));
});
test('Sólo campos visuales y filas de la tienda autorizada', () => {
  const base = {
    company_id: caseId,
    catalog_type: 'retail',
    page_context: 'home',
    is_visible: true,
    id: uuid,
    content: {},
  };
  const input = {
    settings: {
      template: retail,
      stock: 1,
      mp_cuenta_price_mode: 'card',
      transfer_account: 'X',
      color_primary: '#333333',
      min_order_amount: 1,
    },
    sections: [
      base,
      { ...base, company_id: uuid },
      { ...base, catalog_type: 'wholesale' },
      { ...base, is_visible: false },
      { ...base, id: 'a' },
    ],
    banners: [{ company_id: caseId, store_key: 'wholesale', image_url: 'A' }],
  };
  const value = branch.visualDraft(input, caseId, 'retail', 'retail');
  assert.deepEqual(value.sections, [base]);
  assert.deepEqual(value.banners, []);
  for (const k of ['stock', 'transfer_account', 'mp_cuenta_price_mode', 'min_order_amount'])
    assert.equal(k in value.settings, false);
  assert.equal(value.settings.color_primary, '#333333');
  assert.equal(branch.visualDraft(input, caseId, 'wholesale', 'wholesale'), null);
  assert.equal(
    branch.visualDraft({ settings: { template: { ...retail, version: 3 } } }, caseId, 'retail', 'retail'),
    null,
  );
});
test('Colecciones conservan orden, variantes y disponibilidad del catálogo sin inventar filas', () => {
  const rows = [
    { id: 'A', stock: 0 },
    { id: 'B', variant_color: 'Azul' },
    { id: 'B', variant_color: 'Rojo' },
    { id: 'C' },
  ];
  const manual = (product_ids) => branch.collectionRows(rows, { source: 'manual', product_ids }, () => null);
  assert.deepEqual(manual(['B', 'borrado', 'A', 'B', 'privado']), [rows[1], rows[2], rows[0]]);
  assert.deepEqual(manual([]), []);
  assert.deepEqual(manual([...Array(48).fill('X'), 'A']), []);
  assert.deepEqual(
    branch.collectionRows(rows, { source: 'offers' }, (p) => (p.id === 'C' ? {} : null)),
    [rows[3]],
  );
  assert.deepEqual(
    branch.collectionRows(rows, { source: 'offers' }, () => null),
    [],
  );
  assert.deepEqual(
    branch.collectionRows(rows, {}, () => null),
    rows,
  );
});
test('Categoría, marca y segmento siguen usando el plan compartido', () => {
  const row = { id: 'A', category: 'Lino', categories: ['Lino'], brand: 'Azul', segment: 'Mujer' };
  for (const [source, value] of [
    ['category', 'lino'],
    ['brand', 'azul'],
    ['segment', 'mujer'],
  ]) {
    const c = { source, value, display_mode: 'carousel' };
    const plan = branch.customProductsPlan(
      branch.collectionRows([row, { id: 'B' }], c, () => null),
      c,
      'retail',
      'grid',
    );
    assert.deepEqual(plan.products, [row]);
    assert.equal(plan.display, 'carousel');
  }
});
test('Foco por imagen y dispositivo, sin pisar datos históricos', () => {
  const config = { bannerFocus: { a: { desktop: 'top', mobile: 'right' } } };
  assert.equal(branch.bannerPosition({ id: 'a' }, config, true), 'right');
  assert.equal(branch.bannerPosition({ id: 'a' }, config, false), 'top');
  assert.equal(branch.bannerPosition({ id: 'a', focus: { mobile: 'bad' } }, config, true), undefined);
  assert.equal(branch.bannerPosition({ id: 'b' }, config, false), undefined);
});
test('Ocho perfiles, logo aparte y herencia de la plantilla', () => {
  const ref = { id: 'mostrador', version: 2 };
  assert.equal(branch.profiles.length, 8);
  assert.deepEqual(branch.resolveType(retail, null).fonts, ['Jost', 'Manrope']);
  assert.equal(branch.resolveType(ref, null).heading.family, 'Hanken Grotesk');
  assert.equal(branch.resolveType(null, null).override, false);
  for (const profile of branch.profiles) {
    const pref = { schema: 1, mode: 'preset', preset: profile.id };
    assert.equal(branch.resolveType(ref, pref).heading.family, profile.heading);
    assert.equal(branch.resolveType(retail, pref).body.family, profile.body);
  }
  assert.equal(branch.readPreference({ schema: 1, mode: 'preset', preset: 'unknown' }), null);
});
test('Espejos con rutas relativas sin soporte para worktree', () => {
  const erp = process.env.PROCURVA2_DIR;
  if (!erp) throw Error('Definir PROCURVA2_DIR');
  const descriptor = text(resolve(erp, 'components/catalog/editor/explorer/design.ts'));
  for (const [k,v] of Object.entries({ id: branch.gallery.id, version: branch.gallery.version,
    name: branch.gallery.identity.name, description: branch.gallery.identity.description,
    ...branch.gallery.identity.thumb })) {
    assert.ok(descriptor.includes(k + ': ' + (typeof v === 'string' ? "'" + v + "'" : v)), k);
  }
  for (const [file, mirror] of [
    ['lib/colorHelper.ts', 'utils/colorHelper.ts'],

    ['components/QuantityTierSelector.tsx', 'components/catalog/shared/QuantityTierSelector.tsx'],
    ['design/profiles.ts', 'components/catalog/editor/typeProfiles.ts'],
  ])
    assert.equal(text('src/' + file), text(resolve(erp, mirror)), file);
  // productLayout no es un espejo byte a byte. Ejecutar la prueba original sin modificar,
  // con ambas copias bajo la disposición de carpetas que exige el script.
  const paths = [
    [resolve('scripts/check-product-layout-mirror.mjs'), 'store/scripts/check-product-layout-mirror.mjs'],
    [resolve('src/lib/productLayout.ts'), 'store/src/lib/productLayout.ts'],
    [
      resolve(erp, 'components/catalog/editor/productLayout.ts'),
      'ProCurva/procurva2/components/catalog/editor/productLayout.ts',
    ],
  ];
  const base = resolve('node_modules/.cache/pilot-checks/layout');
  for (const [source, target] of paths) {
    mkdirSync(dirname(resolve(base, target)), { recursive: true });
    copyFileSync(source, resolve(base, target));
  }
  assert.match(execFileSync(process.execPath, [resolve(base, paths[0][1])], { encoding: 'utf8' }), /OK/);
});

test('Overrides de presentación no reordenan las escalas ni escriben en el catálogo', () => {
  const store = { company_id: caseId, store_type: 'retail', store_key: 'retail', settings: {} };
  assert.equal(branch.publishedVisual(store), undefined);
  const order = [{ category_name: 'B' }, { category_name: 'A' }];
  const next = { ...store, settings: { design_category_order: order, design_banners: [] } };
  assert.deepEqual(branch.publishedVisual(next), { settings: {}, categories: order, banners: [] });
  assert.equal(
    branch.publishedVisual({
      ...store,
      settings: { design_category_order: [{ category_name: 'B', store_key: 'wholesale' }] },
    }),
    undefined,
  );
  assert.equal(branch.publishedVisual({ ...store, settings: { design_banners: [{}] } }), undefined);
  assert.equal(
    text('src/context/CategoryTiersContext.tsx'),
    original('src/context/CategoryTiersContext.tsx'),
  );
});

test('Publicación y vista previa exigen permiso afirmativo por objeto, empresa y tienda', async () => {
  const store = { company_id: caseId, store_type: 'retail', store_key: 'retail', settings: {} };
  assert.equal(branch.hasVisualSettings(store), false);
  assert.equal(branch.hasVisualSettings({ ...store, settings: { typography_preference: {} } }), true);
  let calls = 0;
  const accept = async (c, k) => {
    calls++;
    return c === caseId && k === 'retail';
  };
  assert.equal(await branch.checkApproval(store, accept), true);
  assert.equal(await branch.checkApproval(store, accept), true);
  assert.equal(calls, 1);
  assert.equal(await branch.checkApproval({ ...store, company_id: uuid }, accept), false);
  assert.equal(await branch.checkApproval({ ...store, store_key: 'wholesale' }, accept), false);
  assert.equal(
    await branch.checkApproval({ ...store }, async () => {
      throw Error('offline');
    }),
    false,
  );
  assert.equal(await branch.checkApproval({ ...store }, async () => 1), false);
});
test('Foto sólo móvil participa en la portada de celular', () => {
  const b = { id: 'a', image_url: '', image_url_mobile: '/foto', active: true };
  assert.deepEqual(branch.publishedVisual({ settings: { design_banners: [b] } }).banners, [b]);
  assert.deepEqual(branch.visualDraft({ settings: {}, banners: [b] }, caseId, 'retail', 'retail').banners, [b]);
});

test('ACK sólo para el montaje pedido, jamás para Classic de respaldo', () => {
  const classic = { template: null },
    gallery = { template: null, templateRef: retail };
  const most = { id: 'mostrador', version: 2 };
  assert.equal(branch.matchesSurface(null, classic, null), true);
  assert.equal(branch.matchesSurface(null, gallery, null), false);
  assert.equal(branch.matchesSurface(retail, gallery, null), false);
  assert.equal(branch.matchesSurface(retail, gallery, 'mostrador'), false);
  assert.equal(branch.matchesSurface({ ...retail, version: 2 }, gallery, 'galeria'), false);
  assert.equal(branch.matchesSurface(retail, gallery, 'galeria'), true);
  assert.equal(branch.matchesSurface(most, { templateRef: most }, 'mostrador'), true);
  assert.equal(branch.matchesSurface(most, classic, null), false);
  assert.equal(branch.matchesSurface(undefined, classic, null), false);
  assert.equal(
    branch.visualDraft({ settings: { color_accent: '#123456', accent_color: '#123456' } }, caseId, 'retail', 'retail')
      .settings.accent_color,
    '#123456',
  );
});

import { verifyDesign } from './ensayo-diseno.mjs';
test('Aporte exacto del diseñador sobre main, incluyendo los 15 archivos compartidos y el host', verifyDesign);

import { runInNewContext } from 'node:vm';

test('La comparación corta mutaciones y beacons desde el arranque aun con las plantillas apagadas', async () => {
  for (const [apps, pilot, frame, search, blocked] of [
    ['0','1',true,'?pc_preview=1&comparar=1',true],
    ['1','1',true,'?pc_preview=1&comparar=1&pc_template=galeria@1',true],
    ['1','0',true,'?pc_preview=1&pc_template=mostrador@2',true],
    ['0','0',true,'?pc_preview=1&comparar=1',false],
    ['0','1',true,'?pc_preview=1',false],
    ['1','1',false,'?pc_preview=1&comparar=1',false],
  ]) {
    const result = await build({
      entryPoints: ['src/lib/templatePreviewGuard.ts'],
      alias: { '@': resolve('src') },
      bundle: true, write: false, platform: 'browser', format: 'iife',
      define: { 'import.meta.env': JSON.stringify({VITE_TEMPLATE_APPS:apps,VITE_DESIGN_PILOT:pilot}) },
    });
    const events = [];
    const window = {location:{search},fetch:async () => { events.push('request'); return 'OK'; }};
    window.parent = frame ? {} : window;
    const navigator = { sendBeacon() { events.push('beacon'); } };
    runInNewContext(result.outputFiles[0].text,{window,navigator,URL,URLSearchParams,Request,console:{info(){}}});
    const call = (name) => window.fetch('https://mock.invalid/rest/v1/rpc/'+name,{method:'POST'});
    assert.equal(await call('storefront_design_enabled'),'OK');
    if (blocked) {
      await assert.rejects(call('storefront_design_write'), /bloqueada/);
      await assert.rejects(call('create_order'), /bloqueada/);
    } else assert.equal(await call('create_order'),'OK');
    navigator.sendBeacon('https://mock.invalid/analytics');
    assert.deepEqual(events,blocked ? ['request'] : ['request','request','beacon']);
  }
});

test('Sin piloto no se puede resolver Galería ni con id y versión correctos', async () => {
  const result = await build({
    entryPoints:['src/templates/registry/recipes.ts'], bundle:true,format:'iife',globalName:'Registry',
    write:false,external:['../galeria/recipe','../mostrador/recipe'],
    define:{'import.meta.env':JSON.stringify({VITE_DESIGN_PILOT:'0',VITE_TEMPLATE_APPS:'1'})}
  });
  const context = {};
  runInNewContext(result.outputFiles[0].text, context);
  assert.equal(context.Registry.resolvePilot(retail), null);
  assert.equal(context.Registry.resolveRecipe(retail), null);
  assert.equal(context.Registry.resolveRecipe({id:'mostrador',version:2}).entry.id,'mostrador');
});
