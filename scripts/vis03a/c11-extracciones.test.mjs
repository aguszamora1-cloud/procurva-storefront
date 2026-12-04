/**
 * VIS-03.A · C11 · Extracciones al núcleo: mismo resultado que la base.
 *
 * Cada vez que lógica de Atelier 2 pasa a src/templates/core (A.2 en adelante), el
 * archivo de Atelier 2 queda como reexportación. Esta prueba empaqueta la versión
 * del commit base (BASE, lib.mjs) y la actual, las corre con los mismos datos y
 * exige resultados idénticos, incluido el orden de las claves (el orden de las
 * variables CSS llega al atributo style).
 *
 * ESTRICTA. Sin git (copia suelta) falla: no hay contra qué comparar.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { BASE, git, gitShow, hasGit, repoRoot } from './lib.mjs';

const WORK = mkdtempSync(resolve(tmpdir(), 'vis03a-c11-'));
process.on('exit', () => rmSync(WORK, { recursive: true, force: true }));

async function bundle(name, contents, resolveDir) {
  const outfile = resolve(WORK, `${name}.mjs`);
  await build({
    stdin: { contents, resolveDir, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    alias: { '@': resolve(repoRoot, 'src') },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

/** La versión del commit base de un archivo de plantillas, empaquetada con la lib actual. */
async function baseModule(path) {
  const dest = resolve(WORK, 'base', path);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, gitShow(BASE, path));
  return bundle(`base-${path.replace(/\W+/g, '-')}`, `export * from ${JSON.stringify(dest.split('\\').join('/'))};`, WORK);
}
const currentModule = (path) => bundle(`now-${path.replace(/\W+/g, '-')}`, `export * from './${path}';`, repoRoot);

// ── Datos ─────────────────────────────────────────────────────────────────────
const pal = (colorPrimary, colorSecondary, colorAccent, colorBackground, colorText, headerBackground = null) => ({ colorPrimary, colorSecondary, colorAccent, colorBackground, colorText, headerBackground });
function palettes() {
  const out = [
    pal('#ff0000', '#f5f5f5', '#16a34a', '#ffffff', '#000000'),
    pal('#2fa9e6', '#000000', '#16a34a', '#030303', '#ffffff'),
    pal('#ffff00', '#fffde7', '#ffeb3b', '#fffff0', '#9e9e9e'),
    pal('#333333', '#777777', '#16a34a', '#808080', '#707070'),
    pal('#000000', '#ffffff', '#000000', '#ffffff', '#ffffff'),
    pal('#000000', '#f5f5f5', '#16a34a', '#ffffff', '#111111', '#1e3a8a'),
    pal('#000000', '#f5f5f5', '#16a34a', '#111111', '#eeeeee', '#fafafa'),
    // Bordes: hex corto, mayúsculas, inválidos, vacíos y encabezado vacío.
    pal('#F00', '#FFF', '#0A0', '#FFFFFF', '#000'),
    pal('rojo', '#f5f5f5', '', '#ffffff', 'zzz'),
    pal('#ff0000', 'nada', '#16a34a', '', '#000000', ''),
    pal('#ff0000', '#f5f5f5', '#16a34a', '#ffffff', '#000000', undefined),
  ];
  for (const seed0 of [7, 11, 2026]) {
    let seed = seed0;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const hex = () => `#${Array.from({ length: 3 }, () => Math.floor(rnd() * 256).toString(16).padStart(2, '0')).join('')}`;
    for (let i = 0; i < 600; i++) out.push(pal(hex(), hex(), hex(), hex(), hex(), rnd() < 0.2 ? hex() : null));
  }
  return out;
}

// ── Extracciones registradas ─────────────────────────────────────────────────
const EXTRACTIONS = [
  {
    etapa: 'A.2',
    archivo: 'src/templates/atelier2/colors.ts',
    nucleo: 'src/templates/core/palette/colors.ts',
    casos(M) {
      const ps = palettes();
      const out = [M.AA, M.SOFT, M.SOFT_MIN];
      for (const p of ps) {
        out.push(Object.entries(M.atelier2Vars(p)), M.atelier2Colors(p));
        out.push(M.newsletterButton(p.colorPrimary, p.colorSecondary, p.colorText));
        out.push(M.shiftTo(p.colorText, [p.colorBackground, p.colorSecondary], 4.6), M.shiftTo(p.colorPrimary, [p.colorBackground], 3.1));
        out.push(M.readableOn(p.colorText, p.colorBackground), M.readableOn(p.colorAccent, p.colorBackground, [p.colorSecondary]));
        out.push(M.softSurface(p.colorText, p.colorBackground));
      }
      return out;
    },
  },
  {
    etapa: 'A.2',
    archivo: 'src/templates/atelier2/facts.ts',
    nucleo: 'src/templates/core/facts/facts.ts',
    casos(M) {
      const out = [M.trustBadgesBacked()];
      // Cuotas: todas las combinaciones de número, explícito y texto de tarjeta.
      for (const installmentsCount of [-1, 0, 1, 2, 3, 6, 12, NaN])
        for (const installmentsExplicit of [true, false, undefined])
          for (const cardPaymentText of ['', '   ', 'Hasta 6 cuotas', undefined])
            out.push(M.installmentsBacked({ installmentsCount, installmentsExplicit, cardPaymentText }));
      // Promesa de envío: prendida/apagada, título explícito o de fábrica, espacios.
      for (const shippingPromiseEnabled of [true, false, undefined])
        for (const shippingPromiseTitle of ['', '  ', 'Envío rápido', '  Llega mañana  '])
          for (const shippingPromiseTitleExplicit of [true, false, undefined])
            for (const shippingPromiseSubtitle of ['', '   ', 'A todo el país', '  CABA en 24 h '])
              out.push(M.shippingPromiseLines({ shippingPromiseEnabled, shippingPromiseTitle, shippingPromiseTitleExplicit, shippingPromiseSubtitle }));
      return out;
    },
  },
];

test('C11 · hay git y el commit base', () => {
  assert.ok(hasGit(), 'C11 necesita git: compara contra el commit base');
  assert.doesNotThrow(() => git(['cat-file', '-e', `${BASE}^{commit}`]));
});

for (const x of EXTRACTIONS) {
  test(`C11 · ${x.etapa} · ${x.archivo}: mismas exportaciones y mismos resultados que en la base`, async () => {
    const [before, now] = [await baseModule(x.archivo), await currentModule(x.archivo)];
    assert.deepEqual(Object.keys(now).sort(), Object.keys(before).sort(), 'mismas exportaciones');
    const a = x.casos(before);
    const b = x.casos(now);
    assert.equal(b.length, a.length);
    const diffs = [];
    for (let i = 0; i < a.length && diffs.length < 5; i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) diffs.push(`caso ${i}: ${JSON.stringify(a[i]).slice(0, 160)} ≠ ${JSON.stringify(b[i]).slice(0, 160)}`);
    assert.deepEqual(diffs, [], `${a.length} casos`);
  });
  test(`C11 · ${x.etapa} · la lógica está en ${x.nucleo} y ${x.archivo} sólo la reexporta`, async () => {
    const { read } = await import('./lib.mjs');
    const kit = read(x.archivo);
    assert.match(kit, new RegExp(`from '\\.\\./${x.nucleo.replace('src/templates/', '').replace(/\.ts$/, '').replace(/\//g, '\\/')}'`));
    assert.ok(read(x.nucleo).length > kit.length, 'el núcleo tiene la lógica');
  });
}

test('C11 · la lib de contraste que usan las dos versiones es la de la base', () => {
  // Si lib/contrast o lib/theme cambian, la comparación de arriba ya no aísla la extracción.
  assert.equal(git(['diff', '--name-only', BASE, '--', 'src/lib/contrast.ts', 'src/lib/theme.ts']).trim(), '');
});
