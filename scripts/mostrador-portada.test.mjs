/**
 * Portada de Mostrador: la conexión no cambia la composición ni corre la página.
 * Reglas de `sizes` (mostrador/photoSizes.ts) contra las medidas de mostrador.css, y el contrato
 * entre la portada, las medidas declaradas y el primer pintado.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mediaFit } from '../src/templates/core/media/fit.ts';

// '@/' es el alias de src/ (vite y tsconfig); node no lo conoce.
registerHooks({ resolve: (s, c, next) => next(s.startsWith('@/') ? new URL(`../src/${s.slice(2)}.ts`, import.meta.url).href : s, c) });
const { heroPhotoSizes, bannerPhotoSizes, PLATE_TOP, STRIP_TOP, COVER_BOX } = await import('../src/templates/mostrador/photoSizes.ts');

const read = (f) => readFileSync(fileURLToPath(new URL(`../src/templates/mostrador/${f}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const css = read('mostrador.css').replace(/\/\*[\s\S]*?\*\//g, '');
const home = read('Home.tsx');
const photos = read('usePhotos.ts');

/** Valor en px de un `sizes` para una pantalla (sólo las funciones que usa photoSizes). */
function pxOf(sizes, vw, vh) {
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of sizes) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  parts.push(cur.trim());
  for (const p of parts) {
    const m = /^\(max-width: (\d+)px\) (.*)$/.exec(p);
    if (m && vw > Number(m[1])) continue;
    const js = (m ? m[2] : p).replace(/([\d.]+)vw/g, (_, n) => `${(n * vw) / 100}`).replace(/([\d.]+)vh/g, (_, n) => `${(n * vh) / 100}`).replace(/([\d.]+)px/g, '$1')
      .replace(/\bcalc\(/g, '(').replace(/\bmin\(/g, 'Math.min(').replace(/\bmax\(/g, 'Math.max(');
    return Function(`return ${js}`)();
  }
  throw new Error('sin tramo');
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 2, `${msg}: ${a} ≈ ${b}`);
const V = { w: 556, h: 741 }, BIG = { w: 1920, h: 1080 }, SMALL = { w: 640, h: 360 }, TALL = { w: 1500, h: 2000 };

test('pleno: todo el ancho; con texto, lo que la foto ocupa al cubrir la caja', () => {
  assert.equal(heroPhotoSizes('pleno', BIG), '100vw');
  assert.equal(pxOf(heroPhotoSizes('pleno', BIG, { cover: true }), 1440, 900), 1440, 'más alta que la caja: el ancho');
  near(pxOf(heroPhotoSizes('pleno', BIG, { cover: true }), 390, 844), 390 * 1.78, 'caja cuadrada en celular');
  near(pxOf(heroPhotoSizes('pleno', { w: 1920, h: 600 }, { cover: true }), 1440, 900), 1440 * 1.46, 'más ancha que la caja');
});

test('pleno con medidas mezcladas: las demás no piden más de 1,25 veces su original', () => {
  assert.equal(pxOf(heroPhotoSizes('pleno', SMALL, { first: BIG, index: 1, count: 2 }), 1440, 900), 800);
});

test('lámina: nunca más que el original, ni que el alto o la columna disponibles', () => {
  assert.equal(pxOf(heroPhotoSizes('lamina', SMALL), 1440, 900), 640);
  near(pxOf(heroPhotoSizes('lamina', TALL), 1440, 900), 648 * 0.75, 'tope de alto');
  near(pxOf(heroPhotoSizes('lamina', BIG, { first: V, index: 1, count: 2 }), 1440, 900), 777, 'ancho de la columna');
  assert.equal(pxOf(heroPhotoSizes('lamina', { w: 280, h: 350 }), 390, 844), 280);
});

test('tira: el ancho de la celda, y más si la foto es más ancha que la celda', () => {
  near(pxOf(heroPhotoSizes('tira', V, { count: 3 }), 1440, 900), 477, 'tres');
  near(pxOf(heroPhotoSizes('tira', V, { count: 5 }), 1440, 900), 477, 'más de tres');
  near(pxOf(heroPhotoSizes('tira', TALL, { count: 2 }), 1440, 900), 702 * 0.75, 'dos grandes: tope de alto');
  near(pxOf(heroPhotoSizes('tira', V, { count: 3 }), 390, 844), 390 * 0.82, 'celular');
  near(pxOf(heroPhotoSizes('tira', { w: 500, h: 500 }, { first: V, index: 1, count: 3 }), 1440, 900), 477 * 1.34, 'cuadrada en celda vertical');
});

test('tira de un banner del comercio: sin el tope de alto de la portada, y de a dos en celular', () => {
  near(pxOf(heroPhotoSizes('tira', TALL, { count: 2, own: true }), 1440, 900), 718, 'escritorio');
  near(pxOf(heroPhotoSizes('tira', TALL, { count: 2, own: true }), 390, 844), 193, 'celular, dos');
  near(pxOf(heroPhotoSizes('tira', V, { count: 3, own: true }), 390, 844), 320, 'celular, tres');
});

test('banner del comercio: a lo ancho de la grilla, o su tamaño real', () => {
  assert.equal(pxOf(bannerPhotoSizes('pleno', BIG), 1440, 900), 1376);
  assert.equal(pxOf(bannerPhotoSizes('lamina', SMALL), 1440, 900), 640);
});

test('las medidas de photoSizes son las de mostrador.css', () => {
  assert.ok(css.includes(`--ms-plate-top: ${PLATE_TOP};`));
  assert.ok(css.includes(`--ms-strip-top: calc(${STRIP_TOP} * (var(--ms-nat-r, 4 / 5)))`));
  assert.ok(css.includes(`.ms-hero__stack--cover { aspect-ratio: ${COVER_BOX.desktop}; }`));
  assert.ok(css.includes(`.ms-hero__stack--cover, .ms-hero__stack[data-wait] { aspect-ratio: ${COVER_BOX.mobile}; }`));
  assert.match(css, /\.ms-hero--lamina \{ display: grid; grid-template-columns: minmax\(300px, 5fr\) minmax\(0, 7fr\);/, '7/12 = 58,4vw');
  assert.ok(css.includes('grid-auto-columns: 82%;'));
});

test('la composición no depende de si la medida vino declarada o de la foto', () => {
  for (const s of [V, BIG, SMALL, TALL]) for (const w of [390, 820, 1440]) assert.equal(mediaFit({ ...s }, 2, w, [s]), mediaFit(s, 2, w, [s]));
  // La declarada manda; la leída de la foto no se toma con srcset (informa `sizes`, no el original).
  assert.match(photos, /const size = \(src: string\) => declared\(src\)\.size \?\? seen\[src\];/);
  assert.match(photos, /if \(!img\.srcset\) note\(/);
  assert.match(photos, /if \(!img\.srcset && img\.naturalWidth > 0\)/);
});

test('mientras falta la medida: espacio reservado; a la vista, el alto se conserva', () => {
  assert.match(home, /const shown = !isLoading && photos\.settled;/);
  assert.match(home, /const held = useHeldHeight\(sectionRef, !shown\);/);
  assert.match(css, /\.ms-hero\[data-reserved\] \.ms-hero__img, \.ms-hero\[data-reserved\] \.ms-hero__box, \.ms-hero\[data-reserved\] \.ms-hero__dots \{ visibility: hidden; \}/);
  for (const k of ['img', 'lamina', 'tira']) assert.ok(css.includes(`.ms-hero--${k}[data-held]`), k);
});

test('con medidas declaradas no se pide una foto antes de elegir la composición', () => {
  assert.match(home, /const early = photos\.declared && !\(shown && frame\.fit\);/);
  assert.match(home, /\(early \? \[\] : slides\)\.map/);
});

test('el primer pintado no queda esperando una foto que falló', () => {
  assert.match(home, /const ready = shown && \(slides\.length === 0 \|\| photos\.loaded\(slides\[0\]\.image\) \|\| photos\.failed\(slides\[0\]\.image\)\);/);
  assert.match(home, /onError=\{\(i\) => onPhotoError\(slides\[i\]\)\}/, 'Tira avisa la falla');
});
