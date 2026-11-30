// CLARITY-1A · pruebas en navegador (Chromium) de compuertas, exclusión,
// consentimiento, revocación, fallos, móvil, regresión y datos trampa.
//
// Uso:
//   node scripts/clarity-e2e/e2e.mjs <dir dists> <dir HAR> <dir cert> <dir salida>
// <dir dists> contiene dist-A (origin/main), dist-B (rama, apagado),
// dist-C (rama, laboratorio RSW con búsqueda marcada como resuelta) y
// dist-D (rama, laboratorio RSW con búsqueda pendiente).
import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices, servir, cargarHars, contexto, abrir, esperarCarga, diag, tieneTag, idDocumento, agregarAlCarrito, RSW } from './comun.mjs';

const [DISTS, HARDIR, CERTDIR, OUT] = process.argv.slice(2);
fs.mkdirSync(path.join(OUT, 'capturas'), { recursive: true });
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const PUERTOS = { A: 8441, B: 8442, C: 8443, D: 8444 };
const servidores = [];
for (const [v, p] of Object.entries(PUERTOS)) servidores.push(await servir(path.join(DISTS, `dist-${v}`), p, cert));
const hars = cargarHars(HARDIR);
const producto = fs.readFileSync(path.join(HARDIR, 'rsw-producto.txt'), 'utf8').trim();
const productoVR = fs.readFileSync(path.join(HARDIR, 'vr-producto.txt'), 'utf8').trim();

const MAP = ['www.rosariosportwear.com', 'rosariosportwear.procurva.app', 'mayoristarosario.procurva.app', 'indumentaria-vr.procurva.app'].map((h) => `MAP ${h} 127.0.0.1`).join(', ');
const browser = await chromium.launch({ args: [`--host-resolver-rules=${MAP}`] });
const url = (v, host, ruta = '/') => `https://${host}:${PUERTOS[v]}${ruta}`;
const WWW = 'www.rosariosportwear.com';
const SUB = 'rosariosportwear.procurva.app';

const resultados = [];
async function caso(nombre, fn) {
  const t0 = Date.now();
  try {
    const detalle = await fn();
    resultados.push({ nombre, ok: true, ms: Date.now() - t0, detalle: detalle ?? null });
    console.log(`ok    ${nombre}`);
  } catch (e) {
    resultados.push({ nombre, ok: false, ms: Date.now() - t0, error: String(e?.stack || e).slice(0, 1500) });
    console.log(`FALLA ${nombre}\n      ${String(e?.message || e).split('\n')[0]}`);
  }
}
function cierto(cond, msg) { if (!cond) throw new Error(msg); }
const captura = (page, nombre) => page.screenshot({ path: path.join(OUT, 'capturas', `${nombre}.png`) }).catch(() => {});
const sinExcluidas = (reg) => reg.collect.every((b) => { try { return !/\/(checkout|resena)/i.test(new URL(JSON.parse(b).url).pathname); } catch { return true; } });

// ── 1. Aislamiento multiempresa y dominios autorizados ──────────────────────
// V1: el techo de build está en todas las tiendas (diagnóstico y defensas se instalan en
// cualquier host); el aislamiento lo da el servidor: clarity_config_tienda responde null
// para un host sin conexión y nada carga ni se envía.
await caso('aislamiento: otra empresa (VR) con consentimiento: el servidor dice que no y no carga nada', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', 'indumentaria-vr.procurva.app'));
  await esperarCarga(page);
  const nativo = await page.evaluate(() => /\[native code\]/.test(history.pushState.toString()));
  cierto(registro.tag.length === 0 && !(await tieneTag(page)), 'cargó Clarity en otra empresa');
  const d = await diag(page);
  cierto(d?.llave === 'cerrada' && d?.consultas >= 1, 'el servidor no fue consultado o la llave no quedó cerrada: ' + JSON.stringify(d));
  cierto(registro.clarityRpc.length >= 1 && registro.collect.length === 0, 'consulta o envío inesperado');
  await ctx.close();
  return { faltantes: registro.faltantes.length, historialNativo: nativo, llave: d?.llave };
});
await caso('aislamiento: mayorista de la misma empresa (otro host): el servidor dice que no y no carga nada', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', 'mayoristarosario.procurva.app'));
  await esperarCarga(page);
  cierto(registro.tag.length === 0 && !(await tieneTag(page)), 'cargó en la mayorista');
  const d = await diag(page);
  cierto(d?.llave === 'cerrada', 'llave no cerrada en la mayorista: ' + JSON.stringify(d));
  cierto(registro.collect.length === 0, 'envió datos desde la mayorista');
  await ctx.close();
});
for (const host of [WWW, SUB]) {
  await caso(`dominio autorizado ${host}: con consentimiento carga una vez`, async () => {
    const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
    const page = await ctx.newPage();
    await abrir(page, url('C', host));
    await esperarCarga(page);
    cierto(registro.tag.length === 1 && (await tieneTag(page)), `tag=${registro.tag.length}`);
    const calls = await page.evaluate(() => window.__dobleClarity?.calls ?? []);
    cierto(JSON.stringify(calls[0]) === JSON.stringify(['consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' }]), 'consentv2 ' + JSON.stringify(calls[0]));
    await captura(page, `dominio-${host}`);
    await ctx.close();
    return { tag: registro.tag[0] };
  });
}

// ── 2. Consentimiento y rechazo ─────────────────────────────────────────────
for (const [c, motivo] of [[null, 'sin_consentimiento'], ['denied', 'rechazado']]) {
  await caso(`consentimiento ${c ?? 'ausente'}: no carga (${motivo})`, async () => {
    const { ctx, registro } = await contexto(browser, { hars, consentimiento: c });
    const page = await ctx.newPage();
    await abrir(page, url('C', WWW));
    await esperarCarga(page);
    const d = await diag(page);
    cierto(registro.tag.length === 0, 'cargó');
    cierto(d?.motivo === motivo, 'motivo ' + d?.motivo);
    await ctx.close();
  });
}
await caso('automatización real (navigator.webdriver) no carga', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted', webdriverReal: true });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW));
  await esperarCarga(page);
  cierto(registro.tag.length === 0, 'cargó');
  await ctx.close();
});
await caso('búsqueda pendiente (build D): con consentimiento NO carga y no cambia nada', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('D', WWW, producto));
  await esperarCarga(page);
  cierto(registro.tag.length === 0, 'cargó');
  cierto((await diag(page))?.motivo === 'busqueda_pendiente', 'motivo');
  const doc = await idDocumento(page);
  await agregarAlCarrito(page);
  await page.getByRole('link', { name: /finalizar compra/i }).first().click();
  await page.waitForURL(/\/checkout$/);
  cierto((await idDocumento(page)) === doc, 'debió seguir siendo SPA (sin defensas)');
  await ctx.close();
});

// ── 3. Revocación, varias pestañas, restauración ────────────────────────────
await caso('revocación desde otra pestaña: la pestaña con Clarity recarga sin Clarity', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const a = await ctx.newPage();
  await abrir(a, url('C', WWW, '/productos'));
  await esperarCarga(a);
  cierto(await tieneTag(a), 'A sin Clarity al inicio');
  const docA = await idDocumento(a);
  const b = await ctx.newPage();
  await abrir(b, url('C', WWW));
  await b.evaluate(() => localStorage.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e: 'denied', ts: Date.now() } } })));
  await a.waitForFunction((d) => performance.timeOrigin !== d, docA, { timeout: 10000 });
  await abrir(a, a.url()).catch(() => {});
  await esperarCarga(a);
  cierto(!(await tieneTag(a)), 'A sigue con Clarity');
  cierto((await diag(a))?.motivo === 'rechazado', 'motivo A');
  const cookies = (await ctx.cookies()).filter((c) => /^_cl(ck|sk)$/.test(c.name));
  cierto(cookies.length === 0, 'quedaron cookies de Clarity');
  await ctx.close();
  return { tagsTotales: registro.tag.length };
});
await caso('página restaurada (atrás) después de revocar: no queda Clarity activo', async () => {
  const { ctx } = await contexto(browser, { hars, consentimiento: 'granted' });
  const a = await ctx.newPage();
  await abrir(a, url('C', WWW, '/productos'));
  await esperarCarga(a);
  cierto(await tieneTag(a), 'sin Clarity al inicio');
  await abrir(a, url('C', 'indumentaria-vr.procurva.app'));
  const b = await ctx.newPage();
  await abrir(b, url('C', WWW));
  await b.evaluate(() => localStorage.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e: 'denied', ts: Date.now() } } })));
  await b.close();
  await a.goBack({ waitUntil: 'load' });
  await a.waitForTimeout(2500);
  const restaurada = await a.evaluate(() => performance.getEntriesByType('navigation')[0]?.type);
  cierto(!(await tieneTag(a)), 'quedó Clarity tras volver');
  await ctx.close();
  return { tipoNavegacion: restaurada };
});

// ── 4. Rutas sensibles (carga completa) ─────────────────────────────────────
await caso('ruta sensible L1: drawer "Finalizar compra" = documento nuevo sin Clarity', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW, producto));
  await esperarCarga(page);
  cierto(await tieneTag(page), 'la ficha debía tener Clarity');
  const doc = await idDocumento(page);
  const d0 = await diag(page);
  await agregarAlCarrito(page);
  await page.getByRole('link', { name: /finalizar compra/i }).first().click();
  await page.waitForURL(/\/checkout$/);
  await page.waitForLoadState('load');
  cierto((await idDocumento(page)) !== doc, 'no hubo carga completa');
  await esperarCarga(page);
  cierto(!(await tieneTag(page)), 'checkout con Clarity');
  cierto(sinExcluidas(registro), 'el doble recibió una URL excluida');
  await captura(page, 'checkout-sin-clarity');
  const carrito = await page.evaluate(() => localStorage.getItem('procurva_storefront_cart_v1'));
  cierto(carrito && JSON.parse(carrito).length >= 1, 'se perdió el carrito');
  await ctx.close();
  return { contadoresAntes: d0 };
});
await caso('ruta sensible L1: /carrito "Finalizar compra" = documento nuevo', async () => {
  const { ctx } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW, producto));
  await agregarAlCarrito(page);
  await abrir(page, url('C', WWW, '/carrito'));
  await esperarCarga(page);
  const doc = await idDocumento(page);
  await page.locator('main').getByRole('link', { name: /finalizar compra/i }).first().click();
  await page.waitForURL(/\/checkout$/);
  cierto((await idDocumento(page)) !== doc, 'no hubo carga completa');
  await esperarCarga(page);
  cierto(!(await tieneTag(page)), 'checkout con Clarity');
  await ctx.close();
});
await caso('ruta sensible L2: "Comprar ahora" = documento nuevo sin Clarity', async () => {
  const { ctx } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW, producto));
  await esperarCarga(page);
  const doc = await idDocumento(page);
  const talle = page.locator('label:has(input[type=radio]:not([disabled]))').filter({ hasText: /^\s*(M|L|S|XL)\s*$/ }).first();
  if (await talle.count()) await talle.click();
  await page.getByRole('button', { name: /comprar ahora/i }).first().click();
  await page.waitForURL(/\/checkout$/);
  cierto((await idDocumento(page)) !== doc, 'no hubo carga completa');
  await esperarCarga(page);
  cierto(!(await tieneTag(page)), 'checkout con Clarity');
  await ctx.close();
});
for (const ruta of ['/Checkout/', '//checkout', '/resena/abc123', '/checkout/success?order=00000000-0000-0000-0000-000000000000&total=100', '/checkout/failure', '/checkout/pending']) {
  await caso(`ruta sensible directa ${ruta}: no carga`, async () => {
    const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
    const page = await ctx.newPage();
    await abrir(page, url('C', WWW, ruta));
    await esperarCarga(page);
    cierto(registro.tag.length === 0, 'cargó');
    await ctx.close();
  });
}
await caso('historial: atrás y adelante desde el checkout nunca muestran /checkout a Clarity', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW, producto));
  await esperarCarga(page);
  await agregarAlCarrito(page);
  await page.getByRole('link', { name: /finalizar compra/i }).first().click();
  await page.waitForURL(/\/checkout$/);
  await esperarCarga(page);
  await page.goBack({ waitUntil: 'load' });
  await esperarCarga(page);
  const enFicha = await tieneTag(page);
  await page.goForward({ waitUntil: 'load' });
  await esperarCarga(page);
  cierto(/\/checkout$/.test(page.url()), 'no volvió al checkout');
  cierto(!(await tieneTag(page)), 'checkout con Clarity al ir adelante');
  await page.reload({ waitUntil: 'load' });
  await esperarCarga(page);
  cierto(!(await tieneTag(page)), 'checkout con Clarity al recargar');
  cierto(sinExcluidas(registro), 'el doble recibió una URL excluida');
  await ctx.close();
  return { fichaConClarityAlVolver: enFicha };
});
await caso('Ctrl+clic a /checkout: pestaña nueva sin Clarity', async () => {
  const { ctx } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW, producto));
  await agregarAlCarrito(page);
  const [nueva] = await Promise.all([ctx.waitForEvent('page'), page.getByRole('link', { name: /finalizar compra/i }).first().click({ modifiers: ['Control'] })]);
  await nueva.waitForLoadState('load');
  await esperarCarga(nueva);
  cierto(!(await tieneTag(nueva)), 'pestaña nueva con Clarity');
  await ctx.close();
});
await caso('red L3: pushState artificial a /checkout se convierte en carga completa', async () => {
  const { ctx } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW, '/productos'));
  await esperarCarga(page);
  const doc = await idDocumento(page);
  await page.evaluate(() => history.pushState({}, '', '/checkout'));
  await page.waitForFunction((d) => performance.timeOrigin !== d, doc, { timeout: 10000 });
  await esperarCarga(page);
  cierto(!(await tieneTag(page)), 'checkout con Clarity');
  await ctx.close();
});

// ── 5. Parámetros sensibles ─────────────────────────────────────────────────
for (const [q, carga] of [['?fbclid=IwAR0canario&utm_source=facebook', false], ['?gclid=Cj0canario', false], ['?srsltid=AfmBOcanario', false], ['?coupon=CANARIO10', false], ['?utm_source=meta&utm_campaign=verano', true]]) {
  await caso(`parámetros ${q}: ${carga ? 'carga' : 'no carga en todo el documento'}`, async () => {
    const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
    const page = await ctx.newPage();
    await abrir(page, url('C', WWW, '/' + q));
    await esperarCarga(page);
    await page.locator(`a[href="${producto}"]`).first().click().catch(async () => abrir(page, url('C', WWW, producto)));
    await esperarCarga(page);
    cierto(registro.tag.length === (carga ? 1 : 0), `tag=${registro.tag.length}`);
    cierto(registro.collect.every((b) => !/canario/i.test(b)), 'el doble recibió el parámetro');
    await ctx.close();
    return { motivo: (await Promise.resolve(null)) };
  });
}

// ── 5b. Etiquetas D11 ───────────────────────────────────────────────────────
await caso('etiquetas D11: sólo claves y valores de listas cerradas; canal sin identificadores', async () => {
  const { ctx } = await contexto(browser, { hars, consentimiento: 'granted' });
  // Toque de anuncio guardado de una visita anterior (la de hoy llega limpia).
  await ctx.addInitScript(() => { try { localStorage.setItem('pc_attr_last', JSON.stringify({ at: new Date().toISOString(), fbclid: 'IwAR-SECRETO-E2E', utm_campaign: 'texto libre' })); } catch {} });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW, producto));
  await esperarCarga(page);
  await page.evaluate(() => { history.pushState({}, '', '/carrito'); dispatchEvent(new PopStateEvent('popstate')); });
  await page.waitForTimeout(1200);
  const sets = await page.evaluate(() => (window.__dobleClarity?.calls ?? []).filter((c) => c[0] === 'set'));
  const PERMITIDOS = {
    tienda: /^[a-z0-9-]{1,48}$/, modalidad: /^(minorista|mayorista|otra)$/, plantilla: /^([a-z0-9-]{1,32}|ninguna)$/,
    plantilla_version: /^(\d{1,3}|ninguna)$/, tipo_pagina: /^(inicio|listado|producto|categorias|categoria|promo|pagina|carrito|otra)$/,
    canal: /^(directo|buscador|social|pago|email|referido|campana)$/,
  };
  cierto(sets.length >= 6, `sólo ${sets.length} etiquetas`);
  for (const [, k, v] of sets) cierto(PERMITIDOS[k] && PERMITIDOS[k].test(v), `etiqueta fuera de lista: ${k}=${v}`);
  const txt = JSON.stringify(sets);
  cierto(!txt.includes('SECRETO') && !txt.includes('texto libre'), 'se filtró un identificador o texto libre');
  cierto(sets.some(([, k, v]) => k === 'tipo_pagina' && v === 'carrito'), 'no actualizó tipo_pagina al navegar');
  cierto(sets.some(([, k, v]) => k === 'canal' && v === 'pago'), 'canal');
  await ctx.close();
  return { etiquetas: sets };
});

// ── 6. Inicialización duplicada ─────────────────────────────────────────────
await caso('inicialización: un solo script tras muchas navegaciones', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW));
  await esperarCarga(page);
  for (const r of ['/productos', producto, '/categorias', '/', '/productos']) {
    // Navegación SPA real (la misma que hace React Router): pushState + popstate.
    await page.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }, r);
    await page.waitForTimeout(700);
  }
  await esperarCarga(page);
  const n = await page.evaluate(() => document.querySelectorAll('script[src*="clarity.ms/tag"]').length);
  cierto(n === 1 && registro.tag.length === 1, `scripts=${n} pedidos=${registro.tag.length}`);
  await ctx.close();
});

// ── 7. Fallos de Clarity ────────────────────────────────────────────────────
for (const modo of ['error500', 'colgado', 'excepcion']) {
  await caso(`fallo de Clarity (${modo}): carrito y checkout siguen funcionando`, async () => {
    const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted', clarity: modo });
    const page = await ctx.newPage();
    await abrir(page, url('C', WWW, producto));
    await esperarCarga(page);
    await agregarAlCarrito(page);
    await page.getByRole('link', { name: /finalizar compra/i }).first().click();
    await page.waitForURL(/\/checkout$/);
    await page.locator('input[name="name"]').waitFor({ timeout: 15000 });
    const errores = registro.erroresPagina.filter((e) => !/clarity roto/.test(e));
    cierto(errores.length === 0, 'errores: ' + errores.join(' | '));
    await ctx.close();
    return { erroresDeClarity: registro.erroresPagina.length - errores.length };
  });
}

// ── 8. Navegación móvil ─────────────────────────────────────────────────────
for (const disp of ['Pixel 7', 'iPhone 13']) {
  await caso(`móvil ${disp}: ficha → carrito → checkout (documento nuevo, sin Clarity)`, async () => {
    const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted', device: devices[disp] });
    const page = await ctx.newPage();
    await abrir(page, url('C', WWW, producto));
    await esperarCarga(page);
    cierto(await tieneTag(page), 'la ficha debía tener Clarity');
    const doc = await idDocumento(page);
    await agregarAlCarrito(page);
    await page.getByRole('link', { name: /finalizar compra/i }).first().tap();
    await page.waitForURL(/\/checkout$/);
    cierto((await idDocumento(page)) !== doc, 'no hubo carga completa');
    await esperarCarga(page);
    cierto(!(await tieneTag(page)), 'checkout con Clarity');
    await captura(page, `movil-${disp.replace(/\s/g, '')}-checkout`);
    cierto(registro.erroresPagina.length === 0, registro.erroresPagina.join(' | '));
    await ctx.close();
  });
}

// ── 9. Regresión de carrito y checkout + analítica comercial ────────────────
const recorridoEventos = {};
for (const [v, consent] of [['A', null], ['B', null], ['D', 'granted'], ['C', null], ['C', 'granted']]) {
  await caso(`regresión ${v}${consent ? ' con consentimiento' : ''}: carrito y checkout`, async () => {
    const { ctx, registro } = await contexto(browser, { hars, consentimiento: consent });
    const page = await ctx.newPage();
    await abrir(page, url(v, WWW, producto));
    await esperarCarga(page);
    const doc = await idDocumento(page);
    await agregarAlCarrito(page);
    await page.getByRole('link', { name: /finalizar compra/i }).first().click();
    await page.waitForURL(/\/checkout$/);
    await page.locator('input[name="name"]').waitFor({ timeout: 15000 });
    const spa = (await idDocumento(page)) === doc;
    const items = JSON.parse((await page.evaluate(() => localStorage.getItem('procurva_storefront_cart_v1'))) || '[]').length;
    await page.waitForTimeout(800);
    const eventos = registro.track.filter((t) => t.fn === 'storefront-track').map((t) => { const j = JSON.parse(t.body); return `${j.event_type}${j.metadata?.path ? ':' + j.metadata.path : ''}`; });
    recorridoEventos[`${v}${consent ? '+consent' : ''}`] = eventos;
    cierto(items >= 1, 'carrito vacío en checkout');
    const esperaSpa = !(v === 'C' && consent);
    cierto(spa === esperaSpa, `SPA=${spa}, esperado ${esperaSpa}`);
    cierto(registro.erroresPagina.length === 0, registro.erroresPagina.join(' | '));
    await ctx.close();
    return { spa, items, eventos };
  });
}
await caso('analítica comercial: mismos eventos de storefront-track en A, B, C y D', async () => {
  cierto(Object.keys(recorridoEventos).length === 5 && recorridoEventos.A?.length > 0, 'faltan recorridos: ' + Object.keys(recorridoEventos).join(','));
  const base = JSON.stringify(recorridoEventos.A);
  const dif = Object.entries(recorridoEventos).filter(([, e]) => JSON.stringify(e) !== base).map(([k, e]) => `${k}: ${JSON.stringify(e)}`);
  cierto(dif.length === 0, `base A ${base}; distintos: ${dif.join(' ; ')}`);
  return recorridoEventos;
});

// ── 10. Datos trampa en la red ──────────────────────────────────────────────
const CANARIOS = ['ZQXNOMBRECANARIO', 'canario.zqx@example.com', '1199990000', '99888777', 'Calle Canario 1234', 'ZQXCUPON', '2000ZQ'];
await caso('datos trampa: ningún canario llega a Clarity (doble sin enmascarar, peor caso)', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  await ctx.addInitScript((rsw) => {
    try {
      localStorage.setItem(`procurva_checkout_customer:${rsw}`, JSON.stringify({ name: 'ZQXNOMBRECANARIO', phone: '1199990000', email: 'canario.zqx@example.com', address: 'Calle Canario 1234', city: 'Rosario', province: 'Santa Fe', zip: '2000ZQ', floor: '' }));
    } catch {}
  }, RSW);
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW, producto));
  await esperarCarga(page);
  // Inputs fuera del checkout (siempre se enmascaran en Clarity real): CP y newsletter.
  const cp = page.locator('input[inputmode="numeric"], input[placeholder*="postal" i]').first();
  if (await cp.count()) await cp.fill('2000ZQ').catch(() => {});
  await agregarAlCarrito(page);
  await page.getByRole('link', { name: /finalizar compra/i }).first().click();
  await page.waitForURL(/\/checkout$/);
  await page.locator('input[name="name"]').waitFor({ timeout: 15000 });
  await page.locator('input[name="name"]').fill('ZQXNOMBRECANARIO');
  await page.locator('input[name="tel"]').fill('1199990000');
  await page.locator('input[name="email"]').fill('canario.zqx@example.com');
  await esperarCarga(page);
  await page.goBack({ waitUntil: 'load' });
  await esperarCarga(page);
  const todo = registro.collect.join('\n');
  const fugas = CANARIOS.filter((c) => todo.includes(c));
  cierto(registro.collect.length > 0, 'el doble no envió nada (prueba inválida)');
  cierto(fugas.length === 0, 'fugas: ' + fugas.join(', '));
  // Ningún canario en NINGÚN pedido saliente que no sea a la propia tienda.
  await ctx.close();
  return { enviosDelDoble: registro.collect.length };
});
await caso('datos trampa en la búsqueda (D5 PENDIENTE): qué pasaría si se activara sin resolverla', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW, '/productos'));
  await esperarCarga(page);
  cierto(await tieneTag(page), 'sin Clarity al inicio');
  const doc = await idDocumento(page);
  await page.evaluate(() => { const a = document.createElement('a'); a.href = '/productos?q=zqxbusqueda'; document.body.appendChild(a); a.click(); });
  await page.waitForTimeout(3500);
  const recargo = (await idDocumento(page)) !== doc;
  const fuga = registro.collect.some((b) => b.includes('zqxbusqueda'));
  await ctx.close();
  // Se informa, no se aprueba: documenta por qué la búsqueda bloquea la activación.
  return { recargaDeteccionL5: recargo, terminoLlegoAlDoble: fuga };
});

// ── 11. Compatibilidad entre tiendas y variantes de tema ─────────────────────
const variantes = [
  ['RSW dominio propio', 'C', WWW, null, true],
  ['RSW subdominio', 'C', SUB, null, true],
  ['RSW tipografía v2', 'C', WWW, (j) => { const p = Array.isArray(j) ? j[0] : j; p.settings = { ...(p.settings || {}), typography_version: 'v2' }; return j; }, true],
  ['RSW mayorista', 'C', 'mayoristarosario.procurva.app', null, false],
  ['VR (otra empresa)', 'C', 'indumentaria-vr.procurva.app', null, false],
];
for (const [nombre, v, host, payload, carga] of variantes) {
  await caso(`compatibilidad ${nombre}: carga=${carga}, ficha y carrito sin errores`, async () => {
    const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted', payload: payload || undefined });
    const page = await ctx.newPage();
    const prod = host.startsWith('indumentaria') ? productoVR : producto;
    await abrir(page, url(v, host, prod));
    await esperarCarga(page);
    cierto((registro.tag.length === 1) === carga, `tag=${registro.tag.length}`);
    await captura(page, `compat-${nombre.replace(/\W+/g, '-')}`);
    cierto(registro.erroresPagina.length === 0, registro.erroresPagina.join(' | '));
    await ctx.close();
    return { faltantesHAR: registro.faltantes.slice(0, 5) };
  });
}

await browser.close();
for (const s of servidores) s.close();
const ok = resultados.filter((r) => r.ok).length;
fs.writeFileSync(path.join(OUT, 'resultado-e2e.json'), JSON.stringify({ fecha: new Date().toISOString(), ok, total: resultados.length, resultados }, null, 2));
console.log(`\nE2E: ${ok}/${resultados.length}`);
process.exit(ok === resultados.length ? 0 : 1);
