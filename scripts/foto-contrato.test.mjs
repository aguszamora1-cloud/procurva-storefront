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
  ESPERA_MAXIMA_MS, REINTENTO_ERROR_MS, VIGENCIA_MS, _reiniciar, asegurarIndice, consultarIndice, resultadoDe, urlDelIndice,
} from '../src/lib/fotoIndice.ts';
import { tamanoDeTarjeta } from '../src/lib/fotoTamanos.ts';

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

// Avisos de consola capturados (sin ensuciar la salida de las pruebas).
const conAvisos = async (f) => {
  const avisos = [];
  const original = console.warn;
  console.warn = (...a) => avisos.push(a);
  try { await f(); } finally { console.warn = original; }
  return avisos;
};

test('400 con NoSuchKey (así responde Storage a un archivo inexistente): «sin índice», sin aviso, 5 minutos', async () => {
  _reiniciar();
  let pedidos = 0;
  let t = 1000;
  const pedir = () => { pedidos += 1; return respuesta(400, { statusCode: '404', error: 'not_found', message: 'Object not found', code: 'NoSuchKey' }); };
  const avisos = await conAvisos(async () => {
    asegurarIndice(O, A, pedir, () => t);
    await esperarMicro();
  });
  assert.deepEqual(consultarIndice(A), { indice: null, esperar: false });
  assert.deepEqual(resultadoDe(A), { tipo: 'sin-indice' });
  assert.equal(avisos.length, 0);
  t += REINTENTO_ERROR_MS + 1;
  asegurarIndice(O, A, pedir, () => t);
  assert.equal(pedidos, 1, '«sin índice» no se reintenta antes de la vigencia normal');
});

test('400 con NoSuchBucket (configuración rota): es un ERROR, se avisa una vez y se reintenta a los 60 s', async () => {
  _reiniciar();
  let pedidos = 0;
  let t = 1000;
  const pedir = () => { pedidos += 1; return respuesta(400, { statusCode: '404', error: 'Bucket not found', code: 'NoSuchBucket' }); };
  const avisos = await conAvisos(async () => {
    asegurarIndice(O, A, pedir, () => t);
    await esperarMicro();
    t += REINTENTO_ERROR_MS - 1;
    asegurarIndice(O, A, pedir, () => t);
    assert.equal(pedidos, 1);
    t += 2;
    asegurarIndice(O, A, pedir, () => t);
    await esperarMicro();
  });
  assert.equal(pedidos, 2);
  assert.deepEqual(resultadoDe(A), { tipo: 'error', motivo: 'estado', estado: 400, codigo: 'NoSuchBucket' });
  assert.equal(avisos.length, 1, 'el mismo error se avisa una sola vez');
  assert.deepEqual(consultarIndice(A), { indice: null, esperar: false });
});

test('403 o 500 con un índice previo: ERROR, se conserva el anterior y se avisa', async () => {
  for (const estado of [403, 500]) {
    _reiniciar();
    let t = 0;
    asegurarIndice(O, A, () => respuesta(200, indiceDe(A)), () => t);
    await esperarMicro();
    t += VIGENCIA_MS + 1;
    const avisos = await conAvisos(async () => {
      asegurarIndice(O, A, () => respuesta(estado, { code: 'x' }), () => t);
      await esperarMicro();
    });
    assert.equal(consultarIndice(A).indice.size, 1);
    assert.equal(resultadoDe(A).tipo, 'error');
    assert.equal(avisos.length, 1);
  }
});

test('un índice de otra empresa es un ERROR de contenido (no «sin índice»)', async () => {
  _reiniciar();
  const avisos = await conAvisos(async () => {
    asegurarIndice(O, A, () => respuesta(200, indiceDe(B)));
    await esperarMicro();
  });
  assert.deepEqual(resultadoDe(A), { tipo: 'error', motivo: 'contenido', estado: 200 });
  assert.equal(avisos.length, 1);
});

test('JSON roto: ERROR, originales', async () => {
  _reiniciar();
  const avisos = await conAvisos(async () => {
    asegurarIndice(O, A, () => Promise.resolve({ ok: true, status: 200, json: async () => { throw new Error('x'); } }));
    await esperarMicro();
  });
  assert.deepEqual(consultarIndice(A), { indice: null, esperar: false });
  assert.equal(resultadoDe(A).motivo, 'json');
  assert.equal(avisos.length, 1);
});

test('falla de red con un índice previo: se conserva el anterior', async () => {
  _reiniciar();
  let t = 0;
  asegurarIndice(O, A, () => respuesta(200, indiceDe(A)), () => t);
  await esperarMicro();
  t += VIGENCIA_MS + 1;
  await conAvisos(async () => {
    asegurarIndice(O, A, () => Promise.reject(new Error('red')), () => t);
    await esperarMicro();
  });
  assert.equal(consultarIndice(A).indice.size, 1);
});

test('falla de red sin índice previo: originales, ERROR de red (se reintenta a los 60 s)', async () => {
  _reiniciar();
  await conAvisos(async () => {
    asegurarIndice(O, A, () => Promise.reject(new Error('red')));
    await esperarMicro();
  });
  assert.deepEqual(consultarIndice(A), { indice: null, esperar: false });
  assert.deepEqual(resultadoDe(A), { tipo: 'error', motivo: 'red' });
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

test('con la bandera apagada la grilla precarga como siempre (new Image con la URL de transformedSrc)', () => {
  const g = readFileSync(new URL('../src/components/ProductGrid.tsx', import.meta.url), 'utf8').replace(/\r/g, '');
  // F2.1 sólo cambia la precarga con la bandera prendida: adelanta la misma <img> de la tarjeta, sin pedido aparte.
  assert.match(g, /if \(VARIANTES_DE_FOTOS\) \{[\s\S]*?img\.loading = 'eager';[\s\S]*?continue;[\s\S]*?\}\n\s*const url = mainImage\(products\[idx\]\);\n\s*if \(url\) \{\n\s*const img = new Image\(\);\n\s*img\.src = transformedSrc\(url, \{ width: 500 \}\);/);
});

// ------------------------------------------------------------------ 4. F2.1: ancho real de las tarjetas (`sizes`)
// Las fórmulas copian medidas del CSS de cada grilla. Si cambia el CSS, esta prueba avisa que hay que revisarlas.
const fuente = (r) => readFileSync(new URL(`../src/${r}`, import.meta.url), 'utf8');
test('portada: px-6, 2 columnas con gap-2 y 4 con gap-5; en carrusel, 46 % en celular', () => {
  const s = fuente('components/home/ProductsSection.tsx');
  assert.match(s, /className="mx-auto max-w-none px-6 py-8 md:py-16"/);
  assert.match(s, /grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-5/);
  assert.match(s, /basis-\[46%\] lg:basis-\[calc\(\(100%_-_60px\)_\/_4\)\]/);
  assert.equal(tamanoDeTarjeta('ancho-completo'), '(min-width: 1024px) calc((100vw - 108px) / 4), calc((100vw - 56px) / 2)');
  assert.equal(tamanoDeTarjeta('ancho-completo', 'carousel'), '(min-width: 1024px) calc((100vw - 108px) / 4), calc((100vw - 48px) * 0.46)');
});
test('listado: misma grilla más la barra de filtros w-64 y gap-8', () => {
  const s = fuente('pages/ProductList.tsx');
  assert.match(s, /<div className="mx-auto max-w-none px-6 py-10 md:py-14">/);
  assert.match(s, /<div className="flex gap-8">/);
  assert.match(s, /<aside className="hidden w-64 shrink-0 lg:block">/);
  assert.match(s, /<ProductGrid products=\{sorted\} grilla="listado" \/>/);
  assert.equal(tamanoDeTarjeta('listado'), '(min-width: 1024px) calc((100vw - 396px) / 4), calc((100vw - 56px) / 2)');
});
test('relacionados y recomendados: px-6 md:px-10 lg:px-16', () => {
  for (const r of ['components/RelatedProducts.tsx', 'components/RecommendedProducts.tsx']) {
    assert.match(fuente(r), /border-t border-line px-6 py-12 md:px-10 md:py-16 lg:px-16/);
  }
  assert.match(tamanoDeTarjeta('relacionados'), /^\(min-width: 1024px\) calc\(\(100vw - 188px\) \/ 4\), \(min-width: 768px\) calc\(\(100vw - 88px\) \/ 2\), /);
});
test('con la bandera apagada StoreImage descarta `sizes` (las tarjetas pintan lo mismo que antes)', () => {
  const img = fuente('components/StoreImage.tsx');
  assert.match(img, /sizes: _sizes,/);
});
