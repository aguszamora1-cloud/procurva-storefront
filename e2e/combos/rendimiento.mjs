#!/usr/bin/env node
/**
 * COMBOS de productos · rendimiento en el navegador, con Supabase simulado.
 *
 *   BASE=http://127.0.0.1:5253 [BASE_REF=http://127.0.0.1:5252] node e2e/combos/rendimiento.mjs
 *
 * Qué se comprueba (sirve igual contra `vite` que contra el build):
 *
 *  N1  tienda SIN combos: una sola consulta a `ecommerce_combos` en todo el
 *      recorrido (inicio → ficha → carrito → checkout) y NI UN pedido del motor,
 *      del selector ni de la página del combo;
 *  N2  tabla sin crear: lo mismo, sin errores a la vista;
 *  N3  tienda CON combos: una sola consulta; el motor baja recién después de esa
 *      respuesta; el selector no baja hasta que el carrito tiene algo que sugerir;
 *  N4  la lectura de combos NO frena los productos: con la respuesta demorada 3 s
 *      la grilla se ve mucho antes;
 *  N5  el carrito con un combo aplicado y la sugerencia se pintan sin errores.
 *
 * Y se mide (mediana de 5 cargas, informativo): tiempo hasta el primer producto
 * a la vista en la rama con y sin combos y, si se pasa BASE_REF, en el código de
 * referencia (main).
 */
import {
  chromium, installMock, MOCK_URL, VIEWPORTS, K_CART, combo, linea, datos, check, cerrar, quieto, aLaVista,
} from './comun.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:5253';
const BASE_REF = process.env.BASE_REF || '';
const browser = await chromium.launch();

/** Módulos que sólo hacen falta cuando hay combos (nombre de archivo en vite y en el build). */
const PESADO = /cartCombos|comboPromotions|comboTexts|ComboGroupPicker|ComboSuggestionList|ComboPage|comboPick/;
const MOTOR = /cartCombos|comboPromotions/;
const SELECTOR = /ComboGroupPicker|ComboSuggestionList/;
const PRODUCTO = 'a[href^="/producto/"]';

async function abrir(base, d, { carrito = null, demoraCombos = 0 } = {}) {
  const ctx = await browser.newContext(VIEWPORTS.escritorio);
  await installMock(ctx, datos(d), { base });
  if (carrito) {
    await ctx.addInitScript(
      ([k, cart]) => {
        if (sessionStorage.getItem('sembrado')) return;
        sessionStorage.setItem('sembrado', '1');
        localStorage.setItem(k, cart);
      },
      [K_CART, JSON.stringify(carrito)],
    );
  }
  const page = await ctx.newPage();
  const pedidos = [];
  const errores = [];
  const t0 = Date.now();
  page.on('request', (r) => pedidos.push({ url: r.url(), method: r.method(), t: Date.now() - t0 }));
  page.on('pageerror', (e) => errores.push(e.message));
  let respuestaCombos = null;
  if (demoraCombos) {
    // Va delante del simulador: demora la respuesta y después la deja seguir.
    await page.route(`${MOCK_URL}/rest/v1/ecommerce_combos**`, async (route) => {
      await new Promise((r) => setTimeout(r, demoraCombos));
      respuestaCombos = Date.now() - t0;
      await route.fallback();
    });
  }
  const consultas = (tabla = 'ecommerce_combos') => pedidos.filter((p) => p.method === 'GET' && p.url.includes(`/rest/v1/${tabla}?`));
  const pesados = (re = PESADO) => pedidos.filter((p) => p.url.startsWith(base) && re.test(p.url.split('?')[0]));
  // Con `vite` (desarrollo) React corre cada efecto dos veces (StrictMode): ahí la
  // «única» lectura son dos pedidos seguidos, igual que la de promociones. En el
  // build es una.
  const unaLectura = () => {
    const esperadas = pedidos.some((p) => p.url.includes('/@vite/client')) ? 2 : 1;
    const n = consultas().length;
    return { ok: n === esperadas && n === consultas('ecommerce_promotions').length, detalle: `${n} pedido(s) de combos · ${consultas('ecommerce_promotions').length} de promociones · esperados ${esperadas}${esperadas === 2 ? ' (desarrollo: StrictMode duplica los efectos)' : ''}` };
  };
  return { ctx, page, pedidos, errores, consultas, pesados, unaLectura, t0, respuestaCombos: () => respuestaCombos };
}

/** Recorrido de compra: inicio → ficha (navegación interna) → carrito → checkout. */
async function recorrer(s, base) {
  await s.page.goto(`${base}/`);
  await s.page.locator(PRODUCTO).first().waitFor({ state: 'visible', timeout: 20000 });
  await quieto(s.page, 500);
  await s.page.locator(PRODUCTO).first().click();
  await s.page.waitForURL(/\/producto\//, { timeout: 15000 });
  await quieto(s.page, 500);
  // Sin recargar la página: el proveedor de combos sigue siendo el mismo.
  await s.page.evaluate(() => {
    window.history.pushState({}, '', '/carrito');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await quieto(s.page, 500);
  await s.page.evaluate(() => {
    window.history.pushState({}, '', '/checkout');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await quieto(s.page, 700);
}

// ── N1 / N2: sin combos ───────────────────────────────────────────────────────
for (const [id, d, nombre] of [
  ['N1', { combos: [] }, 'tienda sin combos'],
  ['N2', { sinTabla: true }, 'tabla de combos sin crear'],
]) {
  const s = await abrir(BASE, d, { carrito: [linea.remera(1), linea.short(1)] });
  await recorrer(s, BASE);
  check(`[${id}] ${nombre}: UNA lectura de ecommerce_combos en todo el recorrido`, s.unaLectura().ok, s.unaLectura().detalle);
  check(`[${id}] ${nombre}: no se descarga el motor, el selector ni la página del combo`, s.pesados().length === 0, s.pesados().map((p) => p.url.split('/').pop()).join(', ') || '0 pedidos');
  check(`[${id}] ${nombre}: sin errores de página`, s.errores.length === 0, s.errores.join(' | '));
  await s.ctx.close();
}

// ── N3: con combos ────────────────────────────────────────────────────────────
{
  const s = await abrir(BASE, {}, {});
  await recorrer(s, BASE);
  const q = s.consultas();
  const motor = s.pesados(MOTOR);
  check('[N3] tienda con combos: UNA lectura de ecommerce_combos en todo el recorrido', s.unaLectura().ok, s.unaLectura().detalle);
  check('[N3] el motor se descarga, y recién después de pedir los combos', motor.length >= 1 && motor.every((m) => m.t >= q[0].t), `consulta a los ${q[0]?.t} ms · motor a los ${motor[0]?.t} ms`);
  check('[N3] carrito vacío: el selector de prendas no se descarga', s.pesados(SELECTOR).length === 0, `${s.pesados(SELECTOR).length} pedidos`);
  check('[N3] sin errores de página', s.errores.length === 0, s.errores.join(' | '));
  await s.ctx.close();
}

// ── N4: la lectura de combos no frena los productos ───────────────────────────
{
  const DEMORA = 3000;
  const s = await abrir(BASE, {}, { demoraCombos: DEMORA });
  await s.page.goto(`${BASE}/`);
  await s.page.locator(PRODUCTO).first().waitFor({ state: 'visible', timeout: 20000 });
  const productos = Date.now() - s.t0;
  const yaRespondio = s.respuestaCombos();
  check('[N4] combos demorados 3 s: los productos se ven ANTES de que respondan los combos', yaRespondio === null, `productos a los ${productos} ms · combos ${yaRespondio === null ? 'todavía sin responder' : `a los ${yaRespondio} ms`}`);
  await s.page.goto(`${BASE}/producto/${(await s.page.locator(PRODUCTO).first().getAttribute('href')).split('/').pop()}`).catch(() => {});
  await s.page.waitForTimeout(DEMORA + 1500);
  check('[N4] sin errores de página', s.errores.length === 0, s.errores.join(' | '));
  await s.ctx.close();
}

// ── N5: carrito con combo y sugerencia ────────────────────────────────────────
{
  const s = await abrir(BASE, {}, { carrito: [linea.remera(2), linea.short(1)] });
  await s.page.goto(`${BASE}/carrito`);
  await s.page.locator('[data-combo-savings]').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  await quieto(s.page, 600);
  const ahorro = await aLaVista(s.page.locator('[data-combo-savings]'));
  const sugerencia = await aLaVista(s.page.locator('[data-combo-suggestion]'));
  check('[N5] 2 remeras + 1 short: el carrito muestra el ahorro del combo', ahorro.length >= 1, ahorro[0] ?? '');
  check('[N5] falta un short para el segundo combo: aparece la sugerencia (y recién ahí baja la lista)', sugerencia.length >= 1 && s.pesados(/ComboSuggestionList/).length >= 1, `${(sugerencia[0] ?? '').slice(0, 90)} · ${s.pesados(/ComboSuggestionList/).length} pedido(s) de la lista`);
  check('[N5] una sola lectura de ecommerce_combos y sin errores', s.unaLectura().ok && s.errores.length === 0, `${s.unaLectura().detalle} ${s.errores.join(' | ')}`);
  await s.ctx.close();
}

// ── Medición: tiempo hasta el primer producto a la vista ──────────────────────
async function medir(base, d, veces = 5) {
  const ms = [];
  for (let i = 0; i < veces; i++) {
    const s = await abrir(base, d, {});
    const t = Date.now();
    await s.page.goto(`${base}/`);
    await s.page.locator(PRODUCTO).first().waitFor({ state: 'visible', timeout: 20000 });
    ms.push(Date.now() - t);
    await s.ctx.close();
  }
  ms.sort((a, b) => a - b);
  return { mediana: ms[Math.floor(ms.length / 2)], todas: ms };
}
await medir(BASE, { combos: [] }, 2); // calentamiento
const sin = await medir(BASE, { combos: [] });
const con = await medir(BASE, {});
const muchos = await medir(BASE, { combos: Array.from({ length: 40 }, (_, i) => combo({ id: `cccccccc-0000-4000-8000-${String(100 + i).padStart(12, '0')}`, slug: `combo-${i}`, name: `Combo ${i}` })) });
console.log(`\nMEDIDA primer producto a la vista (ms, mediana de 5) · rama sin combos ${sin.mediana} [${sin.todas}] · rama con 1 combo ${con.mediana} [${con.todas}] · rama con 40 combos ${muchos.mediana} [${muchos.todas}]`);
if (BASE_REF) {
  await medir(BASE_REF, { combos: [] }, 2);
  const ref = await medir(BASE_REF, { combos: [] });
  console.log(`MEDIDA primer producto a la vista (ms, mediana de 5) · código de referencia ${ref.mediana} [${ref.todas}]`);
}

await cerrar(browser);
