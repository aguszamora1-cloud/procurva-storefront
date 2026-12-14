#!/usr/bin/env node
/**
 * COSTO-INFRA I4 · Pedidos del catálogo por página, con Supabase simulado.
 *
 *   BASE=http://127.0.0.1:5302 [BASE_REF=http://127.0.0.1:5301] [OUT=archivo.json] node e2e/pedido-unico/medir.mjs
 *
 * Cuenta los pedidos a la LISTA del catálogo (GET /rest/v1/products con
 * catalog_visible=eq.true, lo que pide useProducts) y sus bytes crudos (el mock
 * no comprime), aparte de la lectura de la ficha (products?id=eq.…, useProduct),
 * en tres recorridos:
 *   inicio       carga de /
 *   inicioConSecciones  carga de / con 2 secciones de productos y 1 de categorías
 *   ficha        carga directa de /producto/:id
 *   navegacion   / → categoría → ficha → agregar al carrito → /carrito (sin recargar)
 * y verifica sin errores de página. Datos sintéticos (240 productos, 8 variantes
 * cada uno); nunca contra producción. Sirve igual contra `vite` que contra el
 * build, pero en `vite` StrictMode duplica efectos: medir sobre `vite preview`.
 */
import fs from 'node:fs';
import { chromium, installMock, datos, PRODUCTOS, COMPANY, quieto, check, cerrar } from '../combos/comun.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:5302';
const BASE_REF = process.env.BASE_REF || '';
const OUT = process.env.OUT || '';

// Catálogo sintético mediano: 240 productos × 8 variantes (4 talles × 2 colores).
const CATS = ['Remeras', 'Pantalones', 'Buzos', 'Camperas', 'Shorts', 'Accesorios'];
const uuid = (n, pre) => `${pre}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const sinteticos = Array.from({ length: 240 }, (_, i) => {
  const base = PRODUCTOS[i % PRODUCTOS.length];
  const id = uuid(i + 1, 'aaaaaaaa');
  return {
    ...base,
    id,
    name: `Prenda ${i + 1}`,
    categories: [CATS[i % CATS.length]],
    created_at: `2026-11-${String(1 + (i % 28)).padStart(2, '0')}T12:00:00-03:00`,
    product_variants: ['S', 'M', 'L', 'XL'].flatMap((size, j) =>
      ['Negro', 'Blanco'].map((color, k) => ({ id: uuid(i * 10 + j * 2 + k + 1, 'bbbbbbbb'), company_id: COMPANY, size, color, stock: (i + j + k) % 5, price: null, sku: null, image_url: null })),
    ),
  };
});
const DATOS = { combos: [], productos: [...PRODUCTOS, ...sinteticos] };
const PRODUCTO = 'a[href^="/producto/"]';

// Inicio con 3 secciones propias que leen el catálogo (2 de productos y 1 de categorías).
const sec = (i, section_type, content) => ({ id: uuid(i, 'dddddddd'), company_id: COMPANY, catalog_type: 'retail', section_type, label: null, content, is_visible: true, page_context: 'home', position: i, created_at: '2026-11-0' + i + 'T12:00:00-03:00' });
const SECCIONES = [
  sec(1, 'products', { heading: 'Remeras', source: 'category', value: 'Remeras', max_items: 8 }),
  sec(2, 'products', { heading: 'Buzos', source: 'category', value: 'Buzos', max_items: 8 }),
  sec(3, 'categories', { heading: 'Categorías' }),
];

const browser = await chromium.launch();

async function abrir(base, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await installMock(ctx, datos({ ...DATOS, ...extra }), { base });
  const page = await ctx.newPage();
  const lista = [];
  const ficha = [];
  const menu = []; // menú del encabezado (useHeaderNav): consulta propia, fuera de alcance
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('response', async (r) => {
    const u = r.url();
    if (r.request().method() !== 'GET' || !u.includes('/rest/v1/products?')) return;
    const bytes = (await r.body().catch(() => Buffer.alloc(0))).length;
    const sel = decodeURIComponent(new URL(u).searchParams.get('select') ?? '');
    if (u.includes('catalog_visible=eq.true') && sel.includes('product_variants(')) lista.push({ bytes, url: page.url() });
    else if (u.includes('catalog_visible=eq.true')) menu.push({ bytes });
    else if (/[?&]id=eq\./.test(u)) ficha.push({ bytes });
  });
  return { ctx, page, lista, ficha, menu, errores };
}

const resumen = (s) => ({
  pedidosCatalogo: s.lista.length,
  mbCatalogo: +(s.lista.reduce((a, x) => a + x.bytes, 0) / 1e6).toFixed(3),
  pedidosMenu: s.menu.length,
  pedidosFicha: s.ficha.length,
  mbFicha: +(s.ficha.reduce((a, x) => a + x.bytes, 0) / 1e6).toFixed(3),
  porPagina: s.lista.reduce((m, x) => ((m[new URL(x.url).pathname.replace(/\/producto\/.*/, '/producto/:id').replace(/\/categoria\/.*/, '/categoria/:x')] = (m[new URL(x.url).pathname.replace(/\/producto\/.*/, '/producto/:id').replace(/\/categoria\/.*/, '/categoria/:x')] ?? 0) + 1), m), {}),
  errores: s.errores,
});

async function irSPA(page, path) {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

async function recorridos(base) {
  const out = {};
  // inicio
  {
    const s = await abrir(base);
    await s.page.goto(`${base}/`);
    await s.page.locator(PRODUCTO).first().waitFor({ state: 'visible', timeout: 20000 });
    await quieto(s.page, 1500);
    out.inicio = resumen(s);
    await s.ctx.close();
  }
  // inicio con secciones propias
  {
    const s = await abrir(base, { tablas: { catalog_custom_sections: SECCIONES } });
    await s.page.goto(`${base}/`);
    await s.page.locator(PRODUCTO).first().waitFor({ state: 'visible', timeout: 20000 });
    await quieto(s.page, 1500);
    out.inicioConSecciones = resumen(s);
    await s.ctx.close();
  }
  // ficha (carga directa)
  {
    const s = await abrir(base);
    await s.page.goto(`${base}/producto/${PRODUCTOS[0].id}`);
    await s.page.getByRole('heading', { name: PRODUCTOS[0].name }).first().waitFor({ timeout: 20000 }).catch(() => {});
    await quieto(s.page, 1500);
    out.ficha = resumen(s);
    await s.ctx.close();
  }
  // navegación inicio → categoría → ficha → agregar → /carrito
  {
    const s = await abrir(base);
    await s.page.goto(`${base}/`);
    await s.page.locator(PRODUCTO).first().waitFor({ state: 'visible', timeout: 20000 });
    await quieto(s.page, 800);
    await irSPA(s.page, '/categoria/Remeras');
    await s.page.locator(PRODUCTO).first().waitFor({ state: 'visible', timeout: 20000 });
    await quieto(s.page, 800);
    await irSPA(s.page, `/producto/${PRODUCTOS[0].id}`);
    await s.page.getByRole('heading', { name: PRODUCTOS[0].name }).first().waitFor({ timeout: 20000 }).catch(() => {});
    await quieto(s.page, 800);
    const agregar = s.page.getByRole('button', { name: /agregar al carrito/i }).first();
    const agrego = await agregar.click({ timeout: 5000 }).then(() => true).catch(() => false);
    await quieto(s.page, 800);
    await irSPA(s.page, '/carrito');
    await quieto(s.page, 1200);
    out.navegacion = { ...resumen(s), agregoAlCarrito: agrego };
    await s.ctx.close();
  }
  return out;
}

const res = { fecha: new Date().toISOString(), catalogo: { productos: DATOS.productos.length, variantesPorProducto: 8 }, rama: await recorridos(BASE) };
if (BASE_REF) res.referencia = await recorridos(BASE_REF);

for (const [k, v] of Object.entries(res.rama)) {
  check(`[${k}] sin errores de página`, v.errores.length === 0, v.errores.join(' | '));
  if (res.referencia) {
    const r = res.referencia[k];
    console.log(`MEDIDA ${k}: catálogo ${r.pedidosCatalogo} → ${v.pedidosCatalogo} pedidos · ${r.mbCatalogo} → ${v.mbCatalogo} MB crudos · ficha ${r.pedidosFicha} → ${v.pedidosFicha} · por página antes ${JSON.stringify(r.porPagina)} después ${JSON.stringify(v.porPagina)}`);
    check(`[${k}] no pide MÁS catálogo que la referencia`, v.pedidosCatalogo <= r.pedidosCatalogo, `${r.pedidosCatalogo} → ${v.pedidosCatalogo}`);
  } else {
    console.log(`MEDIDA ${k}: ${JSON.stringify(v)}`);
  }
}
check('[inicio] un solo pedido de catálogo', res.rama.inicio.pedidosCatalogo === 1, `${res.rama.inicio.pedidosCatalogo}`);
check('[inicioConSecciones] un solo pedido de catálogo', res.rama.inicioConSecciones.pedidosCatalogo === 1, `${res.rama.inicioConSecciones.pedidosCatalogo}`);
check('[ficha] un solo pedido de catálogo', res.rama.ficha.pedidosCatalogo === 1, `${res.rama.ficha.pedidosCatalogo}`);
{
  const pp = res.rama.navegacion.porPagina;
  check('[navegacion] categoría y ficha dentro del TTL: cero pedidos de catálogo', !pp['/categoria/:x'] && !pp['/producto/:id'], JSON.stringify(pp));
  check('[navegacion] agregar / abrir el carrito relee el catálogo UNA vez', res.rama.navegacion.agregoAlCarrito && res.rama.navegacion.pedidosCatalogo === 2, `${res.rama.navegacion.pedidosCatalogo} pedidos en total`);
}

// ── Frescura en el navegador (solo la rama): ocultar productos y volver a la pestaña ──
async function frescura(base) {
  const productos = DATOS.productos.map((x) => ({ ...x }));
  const s = await abrir(base, { productos });
  await s.page.clock.install();
  await s.page.goto(`${base}/categoria/Remeras`);
  await s.page.locator(PRODUCTO).first().waitFor({ state: 'visible', timeout: 20000 });
  await quieto(s.page, 800);
  const antes = await s.page.locator(PRODUCTO).count();
  const pedidosAntes = s.lista.length;
  // El comercio oculta todas las remeras.
  for (const x of productos) if (x.categories.includes('Remeras')) x.catalog_visible = false;
  // Dentro del TTL, volver a la pestaña no pide.
  await s.page.clock.fastForward(10_000);
  await s.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await quieto(s.page, 600);
  const pedidosDentro = s.lista.length;
  // Vencido el TTL, volver a la pestaña revalida y las remeras desaparecen.
  await s.page.clock.fastForward(25_000);
  await s.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
  await quieto(s.page, 1200);
  const despues = await s.page.locator(PRODUCTO).count();
  const pedidosFuera = s.lista.length;
  await s.ctx.close();
  return { antes, despues, pedidosAntes, pedidosDentro, pedidosFuera, errores: s.errores };
}
const fr = await frescura(BASE);
res.frescura = fr;
console.log(`MEDIDA frescura: ${JSON.stringify(fr)}`);
check('[frescura] dentro del TTL volver a la pestaña no pide', fr.pedidosDentro === fr.pedidosAntes, `${fr.pedidosAntes} -> ${fr.pedidosDentro}`);
check('[frescura] vencido el TTL, focus + visibilitychange = UN pedido', fr.pedidosFuera === fr.pedidosAntes + 1, `${fr.pedidosAntes} -> ${fr.pedidosFuera}`);
check('[frescura] los productos ocultados desaparecen al revalidar', fr.antes > 0 && fr.despues === 0, `${fr.antes} -> ${fr.despues} tarjetas`);
if (OUT) fs.writeFileSync(OUT, JSON.stringify(res, null, 2));
await cerrar(browser);
