/**
 * VIS-03.A · C3 · Aislamiento de las plantillas.
 *
 * ESTRICTO (vale hoy y tiene que seguir valiendo con el núcleo y las recetas):
 *  1. Classic sólo toca src/templates por dos puntos conocidos: la carga diferida
 *     de TemplateApp (App.tsx) y la función pura merchantPurchaseSteps
 *     (components/PurchaseFlow.tsx → templates/shared/storeFacts). Nunca importa
 *     core/, parts/ ni recipes/ (así el build de Classic no los arrastra).
 *  2. El carrito directo (useCart( / CartContext) sólo en shared/commerce.ts
 *     (usePdp.add), shared/ui.tsx (useCartView) y el montaje TemplateApp (proveedor).
 *     parts/ y recipes/ no pueden ni importar contextos.
 *  3. Ninguna plantilla importa el cliente de Supabase ni escribe datos.
 *  4. No hay imports entre kits ni entre recetas.
 *  5. Plantillas sin emojis en la interfaz (regla del proyecto).
 *
 *  6. El CSS de cada kit está acotado a su prefijo (.at- .a2 .di- .mo- .tpl-):
 *     ningún selector de primer nivel alcanza a Classic ni a otra plantilla.
 *     (Atelier 2 además tiene su propia prueba, más fina.)
 *  7. El núcleo (core/) no tiene CSS, no depende de kits, piezas, recetas ni hosts,
 *     y no usa nombres ni prefijos de ninguna plantilla.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { files, importsOf, read, rel, repoRoot, report, stripComments, table } from './lib.mjs';

const TPL_FILES = files('src/templates', /\.tsx?$/);

// H9 (14/12/2026, con OK de Agus): el montaje de producción src/RecipeStoreApp.tsx
// (junto a App.tsx, fuera de src/templates por P3.3/PV-3) llega al host y al registro;
// App.tsx lo carga sólo en diferido y nadie más lo importa.
test('C3.1 · Classic sólo entra a src/templates por TemplateApp (diferido), RecipeStoreApp (diferido), storeFacts (puro) y el catálogo (vista previa, puro)', () => {
  const found = [];
  for (const f of files('src', /\.tsx?$/)) {
    if (f.startsWith('src/templates/')) continue;
    for (const spec of importsOf(read(f))) if (/^@\/templates\/|^(\.\.?\/)+templates\//.test(spec)) found.push(`${f} → ${spec}`);
  }
  assert.deepEqual(found.sort(), [
    'src/App.tsx → @/templates/TemplateApp',
    'src/RecipeStoreApp.tsx → @/templates/host/RecipeApp',
    'src/RecipeStoreApp.tsx → @/templates/registry/gate',
    'src/RecipeStoreApp.tsx → @/templates/registry/recipes',
    'src/RecipeStoreApp.tsx → @/templates/shared/recipe',
    'src/components/PurchaseFlow.tsx → @/templates/shared/storeFacts',
    // L2: la vista previa del diseñador y su guarda, sólo el catálogo (datos puros), detrás del interruptor.
    'src/lib/templatePreview.ts → @/templates/registry/catalog',
    'src/lib/templatePreviewGuard.ts → @/templates/registry/catalog',
  ]);
  assert.match(read('src/App.tsx'), /lazy\(\(\) => import\('@\/templates\/TemplateApp'\)/, 'TemplateApp sólo con carga diferida');
  assert.match(read('src/App.tsx'), /\? lazy\(\(\) => import\('@\/RecipeStoreApp'\)/, 'RecipeStoreApp sólo con carga diferida y detrás del interruptor');
  const toMount = [];
  for (const g of files('src', /\.tsx?$/)) if (/\bfrom\s+['"][^'"]*\/RecipeStoreApp['"]/.test(stripComments(read(g)))) toMount.push(g);
  assert.deepEqual(toMount, [], 'nadie importa RecipeStoreApp en forma estática');
});

test('C3.2 · el carrito directo sólo en commerce.ts, ui.tsx y el montaje', () => {
  // A.7b: el host de recetas es el otro montaje; importa CartContext sólo para el proveedor.
  const allowed = new Set(['src/templates/shared/commerce.ts', 'src/templates/shared/ui.tsx', 'src/templates/TemplateApp.tsx', 'src/templates/host/RecipeApp.tsx']);
  assert.doesNotMatch(stripComments(read('src/templates/host/RecipeApp.tsx')), /\buseCart\s*\(/, 'el host de recetas monta el proveedor del carrito, no lo usa');
  const bad = [];
  for (const f of TPL_FILES) {
    const src = stripComments(read(f));
    const uses = /\buseCart\s*\(/.test(src) || importsOf(src).includes('@/context/CartContext');
    if (uses && !allowed.has(f)) bad.push(f);
    if (/^src\/templates\/(parts|recipes)\//.test(f) && importsOf(src).some((s) => s.startsWith('@/context/'))) bad.push(`${f} (piezas y recetas no importan contextos)`);
  }
  assert.deepEqual(bad, []);
});

test('C3.3 · ninguna plantilla importa Supabase ni escribe datos', () => {
  const bad = [];
  for (const f of TPL_FILES) {
    const src = stripComments(read(f));
    if (importsOf(src).some((s) => s === '@/lib/supabase' || s.startsWith('@supabase/'))) bad.push(`${f}: importa Supabase`);
    if (/\.from\(\s*['"][\w_]+['"]\s*\)\s*\.(insert|upsert|update|delete)\s*\(|\.rpc\s*\(/.test(src)) bad.push(`${f}: escritura o rpc`);
  }
  assert.deepEqual(bad, []);
});

test('C3.4 · sin imports entre kits ni entre recetas', () => {
  const kitOf = (p) => (p.match(/^src\/templates\/([^/]+)\//) || [])[1];
  const neutral = new Set(['shared', 'core', 'parts', undefined]);
  const bad = [];
  for (const f of TPL_FILES) {
    const own = kitOf(f);
    if (neutral.has(own) || f === 'src/templates/TemplateApp.tsx') continue;
    for (const spec of importsOf(read(f))) {
      const m = spec.match(/^\.\.\/([^/]+)\//) || spec.match(/^@\/templates\/([^/]+)\//);
      // VIS-03 · H9 (aprobado por Agus 14/12): la tabla de recetas de la tienda baja cada receta
      // publicada con import() diferido (C16 RG-7/RG-13 exigen que sea el único import de una
      // plantilla y que no haya estáticos). Única excepción: ese archivo y '../<kit>/recipe'.
      const recipeLoader = f === 'src/templates/registry/recipes.ts' && /^\.\.\/[a-z0-9]+\/recipe$/.test(spec)
        && read(f).includes(`() => import('${spec}')`);
      if (m && !neutral.has(m[1]) && m[1] !== own && !/^TemplateApp/.test(m[1]) && !recipeLoader) bad.push(`${f} → ${spec}`);
    }
    if (f.startsWith('src/templates/recipes/')) {
      for (const spec of importsOf(read(f))) if (/recipes\/(?!.*\/definition$)/.test(spec) && !spec.startsWith('./')) bad.push(`${f} → ${spec}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('C3.5 · plantillas sin emojis en la interfaz', () => {
  const bad = [];
  for (const f of TPL_FILES) {
    const src = stripComments(read(f)).replace(/[©®™]/g, '');
    if (/\p{Extended_Pictographic}/u.test(src)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

/** Selectores de nivel superior (sin entrar a @media/@supports) de un CSS. */
function topSelectors(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const re = /([^{};]*)\{/g;
  let m;
  while ((m = re.exec(css))) {
    const head = m[1].trim();
    if (!head || head.startsWith('@') || /^(from|to|\d+%)$/.test(head)) continue;
    out.push(...head.split(/,(?![^(]*\))/).map((s) => s.trim()).filter(Boolean));
  }
  return out;
}

/**
 * Selectores de shared.css que trajo main #62 (combos, 14/12/2026), acotados por
 * atributos de los componentes de combos en vez del prefijo .tpl-. shared.css sólo
 * se carga dentro de las plantillas (TemplateApp y el host de recetas), no en
 * Classic. Lista cerrada: cualquier otro selector sin prefijo sigue fallando.
 */
const COMBOS_SHARED = new Set([
  '[data-purchase-options] button[data-combo-hint]',
  '[data-purchase-options] button[data-combo-hint]::before',
  '[data-combo-suggestion] button',
  '[data-combo-picker] button',
]);

/**
 * LEG B0 + B1 (15/12/2026): la pieza legal común del pie (components/legal/PieLegal) se viste
 * en el CSS de cada kit con su variante, `.pc-legal--<kit>` (la pone PieLegal según la plantilla;
 * test:legal exige que exista). Sólo la variante del MISMO kit; cualquier otro selector sin el
 * prefijo sigue fallando.
 */
const legPie = (kit, s) => new RegExp(`^\\.pc-legal--${kit}(?![\\w-])`).test(s);

test('C3 · informe: alcance del CSS por kit', () => {
  const prefixes = { atelier: /\.at-|\.tpl-atelier\b/, atelier2: /\.a2(?![\w-])|\.a2-|\.tpl-atelier2\b/, distrito: /\.di-|\.tpl-distrito\b/, momentum: /\.mo-|\.tpl-momentum\b/, mostrador: /\.ms(?![\w-])|\.ms-|\.tpl-mostrador\b/, shared: /\.tpl-/ };
  const rows = [];
  for (const [kit, re] of Object.entries(prefixes)) {
    for (const f of files(`src/templates/${kit}`, /\.css$/)) {
      const sels = topSelectors(read(f));
      const loose = sels.filter((s) => !re.test(s) && !/^:root|^html|^body/.test(s) && !(kit === 'shared' && COMBOS_SHARED.has(s)) && !legPie(kit, s));
      rows.push({ archivo: f, selectores: sels.length, sin_prefijo: loose.length, ejemplo: loose[0] ?? '' });
    }
  }
  report('C3 · alcance del CSS (selectores de primer nivel sin el prefijo del kit)', table(rows, ['archivo', 'selectores', 'sin_prefijo', 'ejemplo']));
  // Al 03/12/2026 todos los CSS de plantillas están acotados: queda como regla estricta.
  assert.deepEqual(rows.filter((r) => r.sin_prefijo > 0).map((r) => `${r.archivo}: ${r.ejemplo}`), []);
});

test('C3.7 · el núcleo (core/) no tiene estilos ni decisiones de una plantilla', () => {
  const bad = [];
  for (const f of files('src/templates/core', /./)) {
    if (!/\.tsx?$/.test(f)) { bad.push(`${f}: el núcleo sólo tiene .ts/.tsx (sin CSS ni recursos)`); continue; }
    const src = stripComments(read(f));
    for (const spec of importsOf(src)) {
      if (/\.css$/.test(spec)) bad.push(`${f} → ${spec} (CSS)`);
      // Ruta real del import (aunque el archivo todavía no exista): sólo puede quedar en core/ o shared/.
      const target = spec.startsWith('.') ? rel(resolve(repoRoot, dirname(f), spec)) : spec.startsWith('@/') ? `src/${spec.slice(2)}` : null;
      if (target?.startsWith('src/templates/') && !/^src\/templates\/(core|shared)\//.test(target)) bad.push(`${f} → ${spec} (el núcleo no depende de kits, piezas, recetas ni hosts)`);
    }
    if (/--a2-|--ms-|['"`.\s]a2-[a-z]|['"`.\s](at|di|mo|ms)-[a-z]|tpl-(atelier|distrito|momentum|mostrador)/.test(src)) bad.push(`${f}: nombre o prefijo de una plantilla`);
  }
  assert.deepEqual(bad, []);
});
