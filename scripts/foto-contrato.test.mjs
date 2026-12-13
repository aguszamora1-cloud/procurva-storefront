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
import { tamanoDeTarjeta, escalarSizes, factorDeCobertura, tamanoDeCategoria, tamanoDeEditorial, tamanoDeIndiceDeCategorias, TAMANO_MINIATURA, TAMANO_OTROS_COLORES } from '../src/lib/fotoTamanos.ts';

const HUELLA = 'c524bb1afdda4515876c43bdb7587fdff6ffd3d83406f93574f551541997be02';
// Revisión 3 (scripts/vis/contrato/casos-r3.json de procurva2, 12/12/2026).
const HUELLA_R3 = '3c2430cf96e7970c5e84599cfa704d749fb0bb1d0a370329ba9394b44085e73a';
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

// Revisión 3 (VIS-02 AUTOMÁTICO): la Tienda lee con la revisión 3. Los casos de la revisión 1/2 dan lo mismo, salvo
// los que el archivo de la revisión 3 declara (`cambianEnRevision3`); además, sus propios casos.
const crudoR3 = readFileSync(new URL('./contratos/imagenes-v1.casos-r3.json', import.meta.url), 'utf8').replace(/\r/g, '');
const r3 = JSON.parse(crudoR3);

for (const c of datos.casos) {
  test(`${c.id}: ${c.descripcion}`, () => {
    const empresa = empresaDe(c.empresa);
    const indice = c.manifiesto && empresa ? leerIndice(datos.manifiestos[c.manifiesto], empresa) : null;
    const r = resolverFoto(c.url, { origen: datos.origen, empresa, indice });
    assert.equal(r.src, c.url, 'src es siempre el original');
    const espera = r3.cambianEnRevision3[c.id] ?? c.espera;
    assert.deepEqual(
      { ancho: r.ancho, alto: r.alto, color: r.color, variantes: r.variantes.map((v) => [v.ancho, v.url]) },
      { ancho: espera.ancho, alto: espera.alto, color: espera.color, variantes: espera.variantes },
    );
    for (const v of r.variantes) assert.ok(v.ancho < r.ancho, 'ninguna copia es tan ancha como el original');
    if ('srcset' in c) assert.equal(srcsetDe(r), c.srcset);
    if (r.variantes.length === 0) assert.equal(srcsetDe(r), undefined);
  });
}

for (const c of r3.casos) {
  test(`revisión 3 · ${c.id}: ${c.descripcion}`, () => {
    const r = resolverFoto(c.url, { origen: r3.origen, empresa: r3.empresaA, indice: leerIndice(r3.manifiestoA, r3.empresaA) });
    assert.deepEqual(
      { ancho: r.ancho, alto: r.alto, color: r.color, variantes: r.variantes.map((v) => [v.ancho, v.url]) },
      { ancho: c.espera.ancho, alto: c.espera.alto, color: c.espera.color, variantes: c.espera.variantes },
    );
  });
}

test('el archivo de la revisión 3 es la copia exacta del contrato', () => {
  assert.equal(createHash('sha256').update(crudoR3, 'utf8').digest('hex'), HUELLA_R3);
  assert.equal(r3.revision, 3);
});

test('el lector de la Tienda es la misma lógica que el del ERP salvo la cabecera y la revisión 3', () => {
  const tienda = readFileSync(new URL('../src/lib/fotoContrato.ts', import.meta.url), 'utf8').replace(/\r/g, '');
  // Se deshacen las dos diferencias de la revisión 3 (bucket product-images y la marca que cede el ancho del índice).
  let cuerpo = tienda.slice(tienda.indexOf('export const VERSION_DE_INDICE'));
  const r3a = `// Revisión 3 (sólo la Tienda): también \`product-images/{empresa}/…\` (fotos de la sincronización con Tiendanube y del
// agente de WhatsApp). Sin entrada en el índice, esas fotos siguen mostrando el original.
const BUCKETS: readonly string[] = ['logos', 'company-logos', 'product-images'];`;
  const r3b = `    // La marca manda en las medidas y, para un mismo ancho, se usa su archivo, SALVO que el índice declare ese ancho
    // (contrato revisión 3, sólo la Tienda): el índice lo declara únicamente cuando la copia de la marca no llegó a la
    // calidad r4 (SSIM ≥ 0,98) y la copia r4 en \`_v\` ya está verificada. El lector del ERP (Ads Studio) sigue con la regla v1.`;
  assert.ok(cuerpo.includes(r3a) && cuerpo.includes(r3b) && cuerpo.includes(' && !entrada?.[4].includes(a)'), 'las diferencias de la revisión 3 están donde se espera');
  cuerpo = cuerpo.split(r3a).join(`const BUCKETS: readonly string[] = ['logos', 'company-logos'];`)
    .split(r3b).join('    // La marca manda: sus medidas reemplazan a las del índice y, para un mismo ancho, se usa su archivo.')
    .split(' && !entrada?.[4].includes(a)').join('');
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
  // F2.2: el carrusel declara el ancho de la grilla (46 % de 100vw − 48 px es menor que (100vw − 56 px) / 2 a partir
  // de 40 px de ancho: nunca queda blando) para que una foto en carrusel y en grilla baje un solo archivo.
  assert.equal(tamanoDeTarjeta('ancho-completo', 'carousel'), tamanoDeTarjeta('ancho-completo'));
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

// ------------------------------------------------------------------ 5. F2.2: categorías, miniaturas y object-cover
test('object-cover: una foto más ancha que su caja agranda `sizes` en la misma proporción, tramo por tramo', () => {
  assert.equal(factorDeCobertura(900, 1200, 3 / 4), 1); // 3:4 en caja 3:4: justo
  assert.equal(factorDeCobertura(1000, 1500, 3 / 4), 1); // más angosta que la caja: se escala por el ancho
  assert.ok(Math.abs(factorDeCobertura(1000, 1000, 3 / 4) - 4 / 3) < 1e-9); // cuadrada en 3:4: 1,33 veces el ancho
  assert.equal(factorDeCobertura(undefined, 1000, 3 / 4), 1);
  assert.equal(escalarSizes('96px', 1), '96px');
  assert.equal(escalarSizes('(min-width: 1024px) calc((100vw - 396px) / 4), calc((100vw - 56px) / 2)', 4 / 3),
    '(min-width: 1024px) calc(calc((100vw - 396px) / 4) * 1.34), calc(calc((100vw - 56px) / 2) * 1.34)');
  assert.equal(escalarSizes('(min-width: 1200px) 620px, (min-width: 768px) 54vw, 100vw', 1.2),
    '(min-width: 1200px) calc(620px * 1.2), (min-width: 768px) calc(54vw * 1.2), calc(100vw * 1.2)');
});
test('tarjetas de categoría: px-6, gap-3, 2 en celular y 2/3/4 desde tablet; carrusel 46 %; círculo 72/96 px', () => {
  const s = fuente('components/home/CategoriesSection.tsx');
  assert.match(s, /<section className="mx-auto max-w-none px-6 py-8 md:py-16">/);
  assert.match(s, /<div className=\{`grid gap-3 \$\{COLS_CLASS\[categoriesSection\.columns\]\}`\}>/);
  assert.match(s, /4: 'grid-cols-2 md:grid-cols-4'/);
  assert.match(s, /4: 'basis-\[46%\] md:basis-\[calc\(\(100%_-_36px\)_\/_4\)\]'/);
  assert.match(s, /w-\[72px\] shrink-0 flex-col items-center gap-2 md:w-24/);
  // Mismo ancho que la tarjeta de producto de la portada (una foto, un archivo); 2 y 3 columnas, su ancho real.
  assert.equal(tamanoDeCategoria('overlay', 'grid', 4), tamanoDeTarjeta('ancho-completo'));
  assert.equal(tamanoDeCategoria('circle', 'grid', 2), tamanoDeTarjeta('ancho-completo'));
  assert.equal(tamanoDeCategoria('below', 'carousel', 3), '(min-width: 768px) calc((100vw - 72px) / 3), calc((100vw - 56px) / 2)');
  assert.equal(tamanoDeCategoria('full', 'grid', 2), '(min-width: 768px) calc((100vw - 60px) / 2), calc((100vw - 56px) / 2)');
  // La foto propia de la categoría (portada) nunca usa copias.
  assert.match(s, /const sizesFoto = cat\.imageUrl\s+\? undefined\s+: tamanoDeCategoria\(/);
  // La sección personalizada pasa sus columnas por contexto (su render queda literal, ver category-layouts.test.mjs).
  assert.match(fuente('components/home/customSectionNode.tsx'), /<GrillaDeCategorias\.Provider value=\{\{ modo: 'grid', columnas: n === 2 \|\| n === 3 \|\| n === 4 \? n : 3 \}\}>/);
});
test('editorial: sólo las tarjetas chicas usan copias; franjas y grandes, el original', () => {
  const e = fuente('components/home/CategoryEditorial.tsx');
  assert.match(e, /<div className="grid grid-cols-2 gap-3 md:grid-cols-6">/);
  assert.match(e, /sizes=\{grande \? undefined : tamanoDeEditorial\(slot\.mobile, slot\.desktop\)\}/);
  assert.doesNotMatch(fuente('components/home/CategoryStripes.tsx'), /sizes=/);
  assert.equal(tamanoDeEditorial('half', 'third'), '(min-width: 768px) calc((100vw - 72px) / 3), calc((100vw - 60px) / 2)');
  assert.match(fuente('components/home/CategoryFeatureTile.tsx'), /const conCopias = VARIANTES_DE_FOTOS && !!sizes && !cat\.imageUrl;/);
});
test('página de categorías: px-6, gap-2 y gap-5 desde 1024 px', () => {
  assert.match(fuente('pages/CategoriesIndex.tsx'), /<div className=\{`grid gap-2 lg:gap-5 \$\{categoryGridCols\(categories\.length\)\}`\}>/);
  assert.equal(tamanoDeIndiceDeCategorias(8), '(min-width: 1024px) calc((100vw - 108px) / 4), (min-width: 768px) calc((100vw - 72px) / 4), calc((100vw - 56px) / 2)');
});
test('miniaturas: todas declaran el mismo ancho y la de la foto inicial de la ficha, el de la principal', () => {
  assert.equal(TAMANO_MINIATURA, '96px');
  for (const r of ['components/CartDrawer.tsx', 'pages/Cart.tsx', 'components/OutfitForProductBlock.tsx']) assert.match(fuente(r), /sizes=\{TAMANO_MINIATURA\}/);
  for (const r of ['components/OtherColorsBlock.tsx', 'components/ComplementaryBlock.tsx', 'components/OrderBumpOffer.tsx']) assert.match(fuente(r), /<FotoMiniatura[\s>]/);
  const galeria = fuente('components/ProductGallery.tsx');
  assert.match(galeria, /sizes=\{comoPrincipal\(item\.src\) \? TAMANO_PRINCIPAL : TAMANO_MINIATURA\}/);
  assert.match(galeria, /proporcionCaja=\{comoPrincipal\(item\.src\) \? 3 \/ 4 : 80 \/ 96\}/);
  // Bandera apagada: sólo la foto inicial (como siempre). Prendida: toda foto que fue la principal antes de las miniaturas.
  assert.match(galeria, /VARIANTES_DE_FOTOS \? fotosPrincipales\.current\.has\(src\) : src === primeraFoto\.current/);
  assert.match(galeria, /if \(VARIANTES_DE_FOTOS && principalMontable && !ajustandoIndice && !miniaturasListas && active && !activeIsVideo\) fotosPrincipales\.current\.add\(active\.src\);/);
  // Bandera prendida: la principal se monta un render después y el índice del color se toma en el render (sin foto 0 cancelada).
  assert.match(galeria, /useState\(!VARIANTES_DE_FOTOS\);\r?\n\s+useEffect\(\(\) => \{\r?\n\s+if \(!principalMontable\) setPrincipalMontable\(true\);/);
  assert.match(galeria, /active && !principalMontable \? null : active \?/);
  assert.match(galeria, /if \(!VARIANTES_DE_FOTOS && typeof activeIndex === 'number'\) setIdx\(activeIndex\);/);
  assert.match(TAMANO_OTROS_COLORES, /^\(min-width: 1200px\) 230px/);
});
test('con la bandera apagada FotoMiniatura es el mismo <img> de siempre', () => {
  assert.match(fuente('components/FotoMiniatura.tsx'), /if \(!VARIANTES_DE_FOTOS\) return <img src=\{src\} alt=\{alt\} \{\.\.\.rest\} \/>;/);
});
