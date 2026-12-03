// node --test scripts/foto-contrato.test.mjs   (VIS-02 F2)
//
// 1. Casos del contrato de imágenes v1, compartidos con el ERP. scripts/contratos/imagenes-v1.casos.json es una copia
//    sin modificar de `contratos/imagenes-v1/casos.json` del repositorio exterior: la huella lo comprueba.
// 2. Índice público de la Tienda (src/lib/fotoIndice.ts): §4.1 y §6 del contrato.
// 3. Con la bandera apagada, StoreImage pinta lo mismo que antes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { estaCubierta, leerIndice, resolverFoto, srcsetDe } from '../src/lib/fotoContrato.ts';
import {
  ESPERA_MAXIMA_MS, VIGENCIA_MS, _reiniciar, asegurarIndice, consultarIndice, urlDelIndice,
} from '../src/lib/fotoIndice.ts';

const HUELLA = 'c524bb1afdda4515876c43bdb7587fdff6ffd3d83406f93574f551541997be02';
const crudo = readFileSync(new URL('./contratos/imagenes-v1.casos.json', import.meta.url), 'utf8').replace(/\r/g, '');
const datos = JSON.parse(crudo);
const empresaDe = (k) => (k === 'A' ? datos.empresaA : k === 'B' ? datos.empresaB : null);

// ------------------------------------------------------------------ 1. contrato
test('el archivo de casos es la copia exacta del contrato (revisión 1)', () => {
  assert.equal(createHash('sha256').update(crudo, 'utf8').digest('hex'), HUELLA);
  assert.equal(datos.contrato, 'imagenes-v1');
  assert.equal(datos.casos.length, 30);
  assert.equal(datos.manifiestosInvalidos.length, 9);
});

for (const m of datos.manifiestosInvalidos) {
  test(`índice inválido · ${m.id}: ${m.motivo}`, () => assert.equal(leerIndice(m.manifiesto, m.empresa), null));
}

for (const c of datos.casos) {
  test(`${c.id}: ${c.descripcion}`, () => {
    const empresa = empresaDe(c.empresa);
    const indice = c.manifiesto && empresa ? leerIndice(datos.manifiestos[c.manifiesto], empresa) : null;
    const r = resolverFoto(c.url, { origen: datos.origen, empresa, indice });
    assert.equal(r.src, c.url, 'src es siempre el original');
    assert.deepEqual(
      { ancho: r.ancho, alto: r.alto, color: r.color, variantes: r.variantes.map((v) => [v.ancho, v.url]) },
      { ancho: c.espera.ancho, alto: c.espera.alto, color: c.espera.color, variantes: c.espera.variantes },
    );
    for (const v of r.variantes) assert.ok(v.ancho < r.ancho, 'ninguna copia es tan ancha como el original');
    if ('srcset' in c) assert.equal(srcsetDe(r), c.srcset);
    if (r.variantes.length === 0) assert.equal(srcsetDe(r), undefined);
  });
}

test('el lector de la Tienda es la misma lógica que el del ERP (sólo cambia la cabecera)', () => {
  const tienda = readFileSync(new URL('../src/lib/fotoContrato.ts', import.meta.url), 'utf8').replace(/\r/g, '');
  const cuerpo = tienda.slice(tienda.indexOf('export const VERSION_DE_INDICE'));
  // Huella del cuerpo de procurva2/lib/fotoContrato.ts en main (03/12/2026, PR #257). Si el ERP cambia su lector,
  // esta copia se actualiza en el mismo ciclo.
  assert.equal(createHash('sha256').update(cuerpo).digest('hex'), '605ffde36da2d7738d7c2258948a19963cc70555c200d3f1aab4d5c566407a56');
});

// ------------------------------------------------------------------ 2. índice público
const O = 'https://ejemplo.supabase.co';
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const foto = (e, n) => `${O}/storage/v1/object/public/logos/${e}/product-images/${n}`;
const indiceDe = (e) => ({
  v: 1, empresa: e, gen: '2026-12-03T00:00:00Z',
  img: { [`logos/${e}/product-images/vieja.jpg`]: [1200, 1600, 'jpg', 'w', [160, 320, 480, 640, 960], 'c8b6a4'] },
});
const respuesta = (status, cuerpo) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => cuerpo });
const esperarMicro = () => new Promise((r) => setTimeout(r, 0));

test('la dirección del índice público es la del contrato (§4.1)', () => {
  assert.equal(urlDelIndice(O, A.toUpperCase()), `${O}/storage/v1/object/public/company-logos/${A}/_img/v1.json`);
});

test('sin pedir todavía: hay que esperar; sin empresa: nunca', () => {
  _reiniciar();
  assert.deepEqual(consultarIndice(A), { indice: null, esperar: true });
  assert.deepEqual(consultarIndice(null), { indice: null, esperar: false });
});

test('404: «sin índice», no se espera más y no se vuelve a pedir antes de 5 minutos', async () => {
  _reiniciar();
  let pedidos = 0;
  let t = 1000;
  const pedir = () => { pedidos += 1; return respuesta(404, null); };
  asegurarIndice(O, A, pedir, () => t);
  await esperarMicro();
  assert.deepEqual(consultarIndice(A), { indice: null, esperar: false });
  t += VIGENCIA_MS - 1;
  asegurarIndice(O, A, pedir, () => t);
  assert.equal(pedidos, 1);
  t += 2;
  asegurarIndice(O, A, pedir, () => t);
  assert.equal(pedidos, 2);
});

test('índice válido: la foto vieja resuelve a sus copias de `_v`', async () => {
  _reiniciar();
  asegurarIndice(O, A, () => respuesta(200, indiceDe(A)));
  await esperarMicro();
  const { indice, esperar } = consultarIndice(A);
  assert.equal(esperar, false);
  const r = resolverFoto(foto(A, 'vieja.jpg'), { origen: O, empresa: A, indice });
  assert.deepEqual(r.variantes.map((v) => v.ancho), [160, 320, 480, 640, 960]);
  assert.equal(r.variantes[1].url, `${O}/storage/v1/object/public/logos/${A}/product-images/_v/vieja.jpg__320.webp`);
});

test('un índice de otra empresa se descarta entero', async () => {
  _reiniciar();
  asegurarIndice(O, A, () => respuesta(200, indiceDe(B)));
  await esperarMicro();
  assert.deepEqual(consultarIndice(A), { indice: null, esperar: false });
});

test('JSON roto: «sin índice»', async () => {
  _reiniciar();
  asegurarIndice(O, A, () => Promise.resolve({ ok: true, status: 200, json: async () => { throw new Error('x'); } }));
  await esperarMicro();
  assert.deepEqual(consultarIndice(A), { indice: null, esperar: false });
});

test('falla de red con un índice previo: se conserva el anterior', async () => {
  _reiniciar();
  let t = 0;
  asegurarIndice(O, A, () => respuesta(200, indiceDe(A)), () => t);
  await esperarMicro();
  t += VIGENCIA_MS + 1;
  asegurarIndice(O, A, () => Promise.reject(new Error('red')), () => t);
  await esperarMicro();
  assert.equal(consultarIndice(A).indice.size, 1);
});

test('falla de red sin índice previo: «sin índice»', async () => {
  _reiniciar();
  asegurarIndice(O, A, () => Promise.reject(new Error('red')));
  await esperarMicro();
  assert.deepEqual(consultarIndice(A), { indice: null, esperar: false });
});

test(`índice lento: pasados ${ESPERA_MAXIMA_MS} ms se deja de esperar (originales)`, async () => {
  _reiniciar();
  asegurarIndice(O, A, () => new Promise(() => {}));
  assert.equal(consultarIndice(A).esperar, true);
  await new Promise((r) => setTimeout(r, ESPERA_MAXIMA_MS + 50));
  assert.deepEqual(consultarIndice(A), { indice: null, esperar: false });
});

test('sin origen de Supabase no se pide nada', () => {
  _reiniciar();
  let pedidos = 0;
  asegurarIndice('', A, () => { pedidos += 1; return respuesta(404, null); });
  assert.equal(pedidos, 0);
});

test('fotos fuera del contrato (Tienda Nube, otra empresa) no esperan el índice', () => {
  assert.equal(estaCubierta('https://acdn.mitiendanube.com/stores/1/products/x-1024-1024.webp', { origen: O, empresa: A }), false);
  assert.equal(estaCubierta(foto(B, 'x.jpg'), { origen: O, empresa: A }), false);
  assert.equal(estaCubierta(foto(A, 'x.jpg'), { origen: O, empresa: A }), true);
});

// ------------------------------------------------------------------ 3. bandera apagada
test('la bandera sólo se prende con el valor exacto «on»', () => {
  const fuente = readFileSync(new URL('../src/lib/fotoBandera.ts', import.meta.url), 'utf8');
  assert.match(fuente, /import\.meta\.env\.VITE_IMG_VARIANTS === 'on'/);
});

test('con la bandera apagada StoreImage usa el componente de siempre y no pide el índice', () => {
  const img = readFileSync(new URL('../src/components/StoreImage.tsx', import.meta.url), 'utf8');
  assert.match(img, /VARIANTES_DE_FOTOS \? <StoreImageConVariantes \{\.\.\.props\} \/> : <StoreImageClasica \{\.\.\.props\} \/>/);
  const clasica = img.slice(img.indexOf('function StoreImageClasica'), img.indexOf('function StoreImageConVariantes'));
  assert.doesNotMatch(clasica, /useFotoResuelta|srcSet|sizes=/);
  const prov = readFileSync(new URL('../src/context/StoreProvider.tsx', import.meta.url), 'utf8');
  assert.match(prov, /if \(VARIANTES_DE_FOTOS\) asegurarIndice\(/);
});
