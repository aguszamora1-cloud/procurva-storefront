// Controles específicos del grupo B de template-fin0 (PR #50–#58 sin pruebas propias).
// Corre con: node --test scripts/vis03a/piloto/huellas/controles-grupo-b.test.mjs
// No es parte de ninguna batería: es la evidencia de la revisión del 14/12/2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const CACHE = resolve(repoRoot, 'node_modules/.cache/controles-grupo-b');
mkdirSync(CACHE, { recursive: true });
const outfile = resolve(CACHE, `m-${process.pid}.mjs`);
await build({
  stdin: {
    contents: `
      export { packCartLines } from './src/lib/packs.ts';
      export { mapItems } from './src/lib/orders.ts';
      export { applyListablePrice } from './src/lib/productFilter.ts';
      export { resolveChristmasSnow } from './src/lib/christmasSnow.ts';
      export { needsCashOriginal } from './src/lib/cartCashLine.ts';
      export * as cartCombos from './src/lib/cartCombos.ts';
      export { packCanComplete } from './src/lib/complementarios.ts';
    `,
    resolveDir: repoRoot, loader: 'ts', sourcefile: 'grupo-b.entry.ts',
  },
  bundle: true, platform: 'node', format: 'esm', outfile, packages: 'external',
  alias: { '@': resolve(repoRoot, 'src') }, define: { 'import.meta.env': '{"VITE_SUPABASE_URL":"https://x.supabase.co","VITE_SUPABASE_ANON_KEY":"x"}' },
  logLevel: 'silent',
});
const M = await import(pathToFileURL(outfile).href);
const read = (p) => readFileSync(resolve(repoRoot, p), 'utf8');

// Consulta falsa: registra los filtros que se le aplican.
const fakeQuery = () => { const calls = []; const q = new Proxy({}, { get: (_, k) => k === 'calls' ? calls : (...a) => (calls.push([k, ...a]), q) }); return q; };

test('#53 · minorista: el filtro de precio sigue siendo retail_price > 0 y nada más', () => {
  for (const t of ['retail', null, undefined, 'otro']) {
    assert.deepEqual(M.applyListablePrice(fakeQuery(), t).calls, [['gt', 'retail_price', 0]], String(t));
  }
});

test('#53 · mayorista: precio mayorista > 0 o venta solo por pack', () => {
  assert.deepEqual(M.applyListablePrice(fakeQuery(), 'wholesale').calls, [['or', 'wholesale_price.gt.0,pack_only_sale.is.true']]);
});

test('#53 · useProducts y useHeaderNav aplican el mismo filtro (no queda un .gt(priceCol) suelto)', () => {
  for (const f of ['src/hooks/useProducts.ts', 'src/components/header/useHeaderNav.ts']) {
    const s = read(f);
    assert.match(s, /applyListablePrice\(/, f);
    assert.doesNotMatch(s, /\.gt\(priceCol/, f);
  }
  const codigo = read('src/lib/productFilter.ts').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(codigo.split('export function applyListablePrice')[0], /\.or\(/, 'applyProductFilter no usa .or()');
});

const PACK = (over = {}) => ({ id: 'p1', name: 'Surtido x6', pack_type: 'mixed_models', total_units: 6, items: [], ...over });
const PRODUCT = { id: 'prod1', name: 'Vitrina', images: [], product_variants: [] };

test('#51 · pack de modelos surtidos: una sola línea, sin variante real, cantidad = prendas × packs', () => {
  let lines;
  try {
    lines = M.packCartLines(PRODUCT, PACK(), 3, 1000, 'img.jpg');
  } catch (e) {
    // Firma distinta: lo leemos del fuente para no inventar argumentos.
    assert.fail(`packCartLines cambió de firma: ${e.message}`);
  }
  const mixed = lines.filter((l) => l.packMixed);
  assert.equal(mixed.length, 1, 'una línea');
  assert.equal(mixed[0].qty, 18);
  assert.equal(mixed[0].variant_id, 'mix-p1', 'clave sintética solo para el carrito');
  const [item] = M.mapItems(mixed, 'card');
  assert.equal(item.variant_id, null, 'al pedido y al control de stock viaja SIN variante');
});

test('#51 · la línea surtida no entra en combos ni en la recuperación de precio contado', () => {
  const line = { source: 'pack', packMixed: true, variant_id: 'mix-p1', product_id: 'prod1', qty: 6, unit_price: 100 };
  assert.match(read('src/lib/cartCombos.ts'), /!it\.packMixed/, 'combos la excluyen');
  assert.match(read('src/lib/cartCashLine.ts'), /it\.source == null &&/, 'contado: solo líneas sueltas');
  assert.equal(M.needsCashOriginal(line), false, 'contado: la línea surtida no se recupera');
});

test('#51 · los otros tipos de pack no cambian (la rama nueva solo se toma con mixed_models)', () => {
  const s = read('src/lib/packs.ts');
  const i = s.indexOf("if (pack.pack_type === 'mixed_models')");
  assert.ok(i > 0);
  assert.ok(i < s.indexOf("if (pack.pack_type === 'no_distribution' || pack.items.length === 0)"), 'va antes y sale con return');
  assert.match(read('src/context/WholesalePricingContext.tsx'), /p\.pack_type !== 'no_distribution' && p\.pack_type !== 'mixed_models' && items\.length === 0/);
});

test('#56 · nieve apagada por defecto; fecha inválida = apagada; sin fecha = prendida sin fin', () => {
  for (const [en, until, exp] of [
    [undefined, undefined, undefined], [false, '2026-12-25', undefined], ['true', '2026-12-25', undefined],
    [true, 'mañana', undefined], [true, '2026-02-30', undefined], [true, '', null], [true, null, null],
  ]) assert.equal(M.resolveChristmasSnow(en, until), exp, `${en} ${until}`);
  // Hasta el último instante del día en Argentina (UTC−3).
  assert.equal(M.resolveChristmasSnow(true, '2026-12-25'), Date.parse('2026-12-26T03:00:00.000Z'));
});

test('#56/#57/#58 · la nieve no tapa ni bloquea: sin clics, oculta a lectores, respeta reducir movimiento', () => {
  const css = read('src/components/home/christmasSnow.css');
  assert.match(css, /\.christmas-snow \{[^}]*pointer-events: none;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.christmas-snow \{ display: none; \}/);
  const selectores = [...css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{[\s\S]*?\}\s*\}/, '').matchAll(/([^{}]+)\{/g)]
    .map((m) => m[1].trim()).filter((x) => !x.startsWith('@'));
  assert.ok(selectores.length >= 4, 'lee las reglas');
  for (const sel of selectores) assert.match(sel, /^\.christmas-snow\b/, `regla suelta: ${sel}`);
  const tsx = read('src/components/home/ChristmasSnow.tsx');
  assert.match(tsx, /aria-hidden="true"/);
  assert.match(tsx, /return useSnowActive\(\) \? <SnowOverlay \/> : null;/, 'apagada no pinta nada');
  assert.match(tsx, /: children;/, 'banner sin nieve = el mismo banner, sin envoltorio');
});

test('#52/#55 · producto destacado: solo con la sección configurada y solo productos del catálogo de la tienda', () => {
  const node = read('src/components/home/customSectionNode.tsx');
  assert.match(node, /case 'featured_product':\s*return <CustomFeaturedProductSection section=\{cs\} \/>;/);
  const sec = read('src/components/home/CustomFeaturedProductSection.tsx');
  assert.match(sec, /featuredProductItems\(c\)\.filter\(\(it\) => listed\.has\(it\.product_id\)\)/, 'filtra por la lista de useProducts');
  assert.match(sec, /if \(listLoading \|\| items\.length === 0\) return null;/);
  assert.match(sec, /lazy\(\(\) =>\s*import\('@\/components\/WholesalePurchasePanel'\)/, 'el panel mayorista no pesa en minorista');
  // 25/12/2026: en minorista se compra ahí mismo, con las mismas piezas que la ficha.
  assert.match(sec, /lazy\(\(\) =>\s*import\('@\/components\/home\/FeaturedRetailPanel'\)/, 'el panel minorista tampoco pesa si no hay destacado');
  const panel = read('src/components/home/FeaturedRetailPanel.tsx');
  for (const pieza of ['buildSingleCartItem(', 'useTierPurchase(', 'usePurchaseOptions(', '<ColorSelector', '<SizeSelector']) assert.ok(panel.includes(pieza), `usa ${pieza}`);
  assert.doesNotMatch(panel, /trackViewContent|product_view/, 'verlo en el inicio no cuenta como visita a la ficha');
});

test('#54 · «pack» en vez de «bulto» solo cambia el texto de cantidad libre', () => {
  const s = read('src/lib/packs.ts');
  assert.match(s, /default:\s*\/\/[^\n]*\n[^\n]*\n\s*return \{ one: 'pack', many: 'packs' \};/);
  assert.match(s, /const CAT_ORDER: Record<PackCategory, number> = \{ half_dozen: 0, dozen: 1, bulto: 2 \};/, 'la categoría interna no cambia');
});
