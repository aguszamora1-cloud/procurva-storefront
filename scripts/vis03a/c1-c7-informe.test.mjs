/**
 * VIS-03.A · C1 (registro) y C7 (accesibilidad) en modo INFORME (A.1).
 *
 * C1: estado del registro de las v1 (storeTemplates.ts). A.8 (D-A8-1) NO lo amplió al esquema 4: las
 *     plantillas nuevas van a un catálogo aparte (src/templates/registry, contrato C16).
 *     Estricto ya: cada versión del registro tiene su huella en el lock y nada
 *     del registro nombra una receta todavía.
 * C7: qué kits tienen prueba de contraste AA en paletas y reglas de 44 px.
 *     Estricto ya: la prueba de Atelier 2 conserva el barrido de 600 paletas al
 *     azar + las reales, y sus reglas de 44 px (no se puede reducir cobertura).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { files, read, report, table } from './lib.mjs';

const REG = read('src/lib/storeTemplates.ts');
const LOCK = JSON.parse(read('scripts/store-templates.lock.json')).versions;

test('C1 · cada versión registrada tiene huella en el lock', () => {
  const entries = [...REG.matchAll(/\{ id: '([a-z0-9-]+)', version: (\d+),/g)].map((m) => `${m[1]}@${m[2]}`);
  assert.ok(entries.length >= 3);
  for (const e of entries) assert.ok(LOCK[e], `${e} sin huella en el lock`);
});

test('C1 · informe: esquema del registro y recetas', () => {
  const schema = Number((REG.match(/export const STORE_TEMPLATES_SCHEMA = (\d+);/) || [])[1]);
  const kits = (REG.match(/export const APP_KITS = \[([^\]]*)\]/) || [])[1];
  const recipe = /components\.recipe|TemplateRecipeComponent/.test(REG);
  assert.equal(recipe, false, 'el registro de las v1 no nombra recetas: van al catálogo aparte (A.8, D-A8-1, contrato C16)');
  report('C1 · registro', table([{ esquema: schema, kits: kits?.replace(/\s+/g, ' '), recetas: recipe ? 'sí' : 'no (catálogo aparte, C16)', recetas_dir: files('src/templates/recipes').length ? 'sí' : 'no (A.10)', lock: Object.keys(LOCK).join(', ') }], ['esquema', 'kits', 'recetas', 'recetas_dir', 'lock']));
});

test('C7 · la prueba de Atelier 2 conserva su cobertura (paletas y 44 px)', () => {
  const t = read('scripts/template-atelier2.test.mjs');
  assert.match(t, /for \(let i = 0; i < 600; i\+\+\) PALETTES\[`azar \$\{i\}`\]/, '600 paletas al azar');
  assert.match(t, /4,5:1/);
  assert.match(t, /min-width: 44px/);
  assert.match(t, /min-height: 44px/);
});

test('C7 · informe: accesibilidad por kit', () => {
  const tests = files('scripts', /\.test\.mjs$/).map((f) => [f, read(f)]);
  const rows = ['atelier', 'atelier2', 'distrito', 'momentum'].map((kit) => {
    const css = files(`src/templates/${kit}`, /\.css$/).map(read).join('\n');
    const has44 = /min-(height|width):\s*44px/.test(css);
    const covered = tests.filter(([, s]) => new RegExp(`templates/${kit}/`).test(s) && /contrast|4,5:1|AA/.test(s)).map(([f]) => f);
    return { kit, reglas_44px: has44 ? 'sí' : 'no', prueba_contraste: covered.join(' ') || 'no' };
  });
  report('C7 · accesibilidad', table(rows, ['kit', 'reglas_44px', 'prueba_contraste']));
});
