// CLARITY V1 · atribución publicitaria, cupones y buscador con Clarity ACTIVO.
//
// Decisión V1: NO se limpia la URL (no hay history.replaceState sobre parámetros). La
// protección equivalente a los 50 parámetros del panel es del CÓDIGO: un documento cuya
// URL o referrer tuvo un parámetro sensible (fbclid, gclid, ttclid, utm_term, q, coupon…)
// nunca carga Clarity, y con Clarity cargado una URL sensible pasa a carga completa
// (rutas.ts + navegacionSegura.ts). Por eso Meta, Google y TikTok reciben exactamente lo
// mismo que sin Clarity. Esta suite lo comprueba contra main (A) con el build V1 (C) y
// consentimiento:
//   · la URL queda intacta (los píxeles y la CAPI leen la misma);
//   · la atribución propia (pc_attr_last / pc_attr_first: utm_* y click-ids) es idéntica;
//   · storefront-track recibe los mismos eventos con la misma atribución;
//   · ?coupon= y ?q= siguen funcionando igual (y no cargan Clarity);
//   · costo de cobertura: el documento de aterrizaje con click-id no se graba; el
//     siguiente documento limpio (otra visita) sí.
//
// Uso: node scripts/clarity-e2e/atribucion.mjs <dir dists> <dir HAR> <dir cert> <dir salida>
import fs from 'node:fs';
import path from 'node:path';
import { chromium, servir, cargarHars, contexto, abrir, esperarCarga, tieneTag } from './comun.mjs';

const [DISTS, HARDIR, CERTDIR, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const PUERTOS = { A: 8451, C: 8453 };
const servidores = [];
for (const [v, p] of Object.entries(PUERTOS)) servidores.push(await servir(path.join(DISTS, `dist-${v}`), p, cert));
const hars = cargarHars(HARDIR);
const producto = fs.readFileSync(path.join(HARDIR, 'rsw-producto.txt'), 'utf8').trim();
const MAP = ['www.rosariosportwear.com', 'rosariosportwear.procurva.app'].map((h) => `MAP ${h} 127.0.0.1`).join(', ');
const browser = await chromium.launch({ args: [`--host-resolver-rules=${MAP}`] });
const url = (v, ruta = '/') => `https://www.rosariosportwear.com:${PUERTOS[v]}${ruta}`;

const resultados = [];
async function caso(nombre, fn) {
  try {
    const d = await fn();
    resultados.push({ nombre, ok: true, detalle: d ?? null });
    console.log(`ok    ${nombre}`);
  } catch (e) {
    resultados.push({ nombre, ok: false, error: String(e?.stack || e).slice(0, 1500) });
    console.log(`FALLA ${nombre}\n      ${String(e?.message || e).split('\n')[0]}`);
  }
}
const cierto = (c, m) => { if (!c) throw new Error(m); };
const sinAt = (t) => { if (!t) return t; const { at, ...resto } = t; return resto; };

/** Visita una URL de aterrizaje y devuelve lo que ven los píxeles y la atribución propia. */
async function visita(v, ruta, { consent = 'granted', despues } = {}) {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: v === 'C' ? consent : null });
  const page = await ctx.newPage();
  await abrir(page, url(v, ruta));
  await esperarCarga(page);
  const urlInicial = await page.evaluate(() => location.pathname + location.search + location.hash);
  const attr = await page.evaluate(() => ({
    last: JSON.parse(localStorage.getItem('pc_attr_last') || 'null'),
    first: JSON.parse(localStorage.getItem('pc_attr_first') || 'null'),
  }));
  const extra = despues ? await despues(page) : null;
  const eventos = registro.track.filter((t) => t.fn === 'storefront-track').map((t) => {
    try { const j = JSON.parse(t.body); return { tipo: j.event_type, attr: j.metadata?.attribution ?? j.attribution ?? null, utm: j.utm_source ?? j.metadata?.utm_source ?? null }; } catch { return null; }
  });
  const res = { urlInicial, attr, eventos, tag: registro.tag.length, tieneTag: await tieneTag(page), errores: registro.erroresPagina.slice(), extra };
  await ctx.close();
  return res;
}

const ANUNCIOS = [
  ['Meta', '/?fbclid=IwAR0canarioZQX&utm_source=facebook&utm_medium=paid&utm_campaign=verano'],
  ['Google', '/?gclid=Cj0canarioZQX&utm_source=google&utm_medium=cpc&utm_campaign=marca'],
  ['Google (wbraid)', '/?wbraid=canarioZQX&utm_source=google&utm_medium=cpc'],
  ['TikTok', '/?ttclid=E.C.P.canarioZQX&utm_source=tiktok&utm_medium=paid'],
  ['UTM con texto libre', '/?utm_source=ig&utm_term=buzo%20negro&utm_content=historia'],
];

for (const [nombre, ruta] of ANUNCIOS) {
  await caso(`atribución ${nombre}: misma URL, misma atribución propia y mismos eventos que main`, async () => {
    const a = await visita('A', ruta);
    const c = await visita('C', ruta);
    cierto(a.urlInicial === ruta && c.urlInicial === ruta, `URL modificada: A=${a.urlInicial} C=${c.urlInicial}`);
    cierto(JSON.stringify(sinAt(a.attr.last)) === JSON.stringify(sinAt(c.attr.last)), `pc_attr_last distinto: A=${JSON.stringify(a.attr.last)} C=${JSON.stringify(c.attr.last)}`);
    cierto(JSON.stringify(sinAt(a.attr.first)) === JSON.stringify(sinAt(c.attr.first)), 'pc_attr_first distinto');
    cierto(a.attr.last !== null, 'main no guardó atribución: la prueba no mide nada');
    cierto(JSON.stringify(a.eventos) === JSON.stringify(c.eventos), `eventos distintos: A=${JSON.stringify(a.eventos)} C=${JSON.stringify(c.eventos)}`);
    cierto(c.tag === 0 && !c.tieneTag, 'cargó Clarity en un documento con parámetros sensibles');
    cierto(a.errores.length === 0 && c.errores.length === 0, [...a.errores, ...c.errores].join(' | '));
    return { atribucion: sinAt(c.attr.last), eventos: c.eventos.length, clarity: 'no carga en el aterrizaje (cobertura)' };
  });
}

await caso('atribución: utm sin texto libre (source/medium/campaign) SÍ graba y la atribución es igual', async () => {
  const ruta = '/?utm_source=meta&utm_medium=paid&utm_campaign=verano';
  const a = await visita('A', ruta);
  const c = await visita('C', ruta);
  cierto(c.urlInicial === ruta, 'URL modificada');
  cierto(JSON.stringify(sinAt(a.attr.last)) === JSON.stringify(sinAt(c.attr.last)), 'atribución distinta');
  cierto(c.tag === 1, `Clarity no cargó: tag=${c.tag}`);
  return { atribucion: sinAt(c.attr.last) };
});

await caso('cobertura: tras aterrizar con fbclid, una visita nueva limpia sí graba y conserva la atribución del anuncio', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', '/?fbclid=IwAR0canarioZQX&utm_source=facebook'));
  await esperarCarga(page);
  cierto(registro.tag.length === 0, 'grabó el aterrizaje con fbclid');
  const p2 = await ctx.newPage(); // otra pestaña / visita posterior, sin parámetros
  await abrir(p2, url('C', producto));
  await esperarCarga(p2);
  const attr = await p2.evaluate(() => JSON.parse(localStorage.getItem('pc_attr_last') || 'null'));
  cierto(registro.tag.length === 1, `la visita limpia no grabó: tag=${registro.tag.length}`);
  cierto(attr?.fbclid === 'IwAR0canarioZQX', 'se perdió el click-id guardado para la CAPI');
  cierto(registro.collect.every((b) => !/canarioZQX/.test(b)), 'el click-id llegó a Clarity');
  await ctx.close();
});

await caso('cupón por link (?coupon=): misma URL y mismo comportamiento que main; no carga Clarity', async () => {
  const leer = (p) => p.evaluate(() => ({ url: location.search, claves: Object.keys(localStorage).filter((k) => /coupon|cupon/i.test(k)).sort(), valores: Object.keys(localStorage).filter((k) => /coupon|cupon/i.test(k)).sort().map((k) => localStorage.getItem(k)) }));
  const a = await visita('A', '/?coupon=CANARIO10', { despues: leer });
  const c = await visita('C', '/?coupon=CANARIO10', { despues: leer });
  cierto(JSON.stringify(a.extra) === JSON.stringify(c.extra), `distinto: A=${JSON.stringify(a.extra)} C=${JSON.stringify(c.extra)}`);
  cierto(c.tag === 0, 'cargó Clarity con ?coupon=');
  return { a: a.extra, c: c.extra };
});

await caso('buscador (?q=): misma URL y mismos resultados en pantalla que main; no carga Clarity', async () => {
  const leer = async (p) => { await p.waitForTimeout(1200); return p.evaluate(() => ({ url: location.pathname + location.search, productos: document.querySelectorAll('a[href*="/producto"]').length })); };
  const a = await visita('A', '/productos?q=buzo', { despues: leer });
  const c = await visita('C', '/productos?q=buzo', { despues: leer });
  cierto(JSON.stringify(a.extra) === JSON.stringify(c.extra), `distinto: A=${JSON.stringify(a.extra)} C=${JSON.stringify(c.extra)}`);
  cierto(c.tag === 0, 'cargó Clarity con ?q=');
  return { a: a.extra, c: c.extra };
});

await caso('ruta de checkout: con Clarity presente se entra por carga completa (nunca graba el checkout)', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', producto));
  await esperarCarga(page);
  cierto(registro.tag.length === 1, 'Clarity no cargó en la ficha');
  await page.evaluate(() => history.pushState({}, '', '/checkout'));
  await page.waitForTimeout(1500);
  cierto(!(await tieneTag(page)), 'el checkout quedó en el documento con Clarity');
  await ctx.close();
});

await caso('máscara global: <body data-clarity-mask="true"> está puesto ANTES de que exista el tag', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  await ctx.addInitScript(() => {
    window.__ordenMascara = [];
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) {
        if (n.tagName === 'SCRIPT' && /clarity\.ms\/tag\//.test(n.src || '')) window.__ordenMascara.push({ tag: true, mascara: document.body?.getAttribute('data-clarity-mask') ?? null });
      }
    }).observe(document, { childList: true, subtree: true });
  });
  const page = await ctx.newPage();
  await abrir(page, url('C', producto));
  await esperarCarga(page);
  const orden = await page.evaluate(() => window.__ordenMascara);
  const final = await page.evaluate(() => document.body.getAttribute('data-clarity-mask'));
  cierto(registro.tag.length === 1 && orden.length === 1, `tag=${registro.tag.length} orden=${JSON.stringify(orden)}`);
  cierto(orden[0].mascara === 'true' && final === 'true', 'la máscara no estaba en <body> al insertar el tag: ' + JSON.stringify({ orden, final }));
  await ctx.close();
  return { alInsertarElTag: orden[0].mascara, alFinal: final };
});

await caso('máscara: sin Clarity (rechazo o host sin conexión) el <body> queda como en main', async () => {
  const { ctx } = await contexto(browser, { hars, consentimiento: 'denied' });
  const page = await ctx.newPage();
  await abrir(page, url('C', producto));
  await esperarCarga(page);
  const m = await page.evaluate(() => document.body.getAttribute('data-clarity-mask'));
  cierto(m === null, 'puso la máscara sin cargar Clarity: ' + m);
  await ctx.close();
});

// Cobertura de una visita que llega desde un anuncio (la URL original se conserva, decisión V1).
// Se mide cada camino posible después del aterrizaje con ?fbclid=; en todos, el click-id nunca
// llega a Clarity y la atribución guardada para la CAPI queda intacta.
await caso('cobertura detallada de una visita desde un anuncio (fbclid)', async () => {
  const det = {};
  const fbclid = '/?fbclid=IwAR0canarioZQX&utm_source=facebook&utm_medium=paid';
  const nuevo = async () => { const x = await contexto(browser, { hars, consentimiento: 'granted' }); return { ...x, page: await x.ctx.newPage() }; };
  // 1) aterrizaje + navegación interna (SPA) a otra página segura
  {
    const { ctx, registro, page } = await nuevo();
    await abrir(page, url('C', fbclid)); await esperarCarga(page);
    await page.locator(`a[href="${producto}"]`).first().click().catch(async () => { await page.evaluate((r) => { history.pushState({}, '', r); dispatchEvent(new PopStateEvent('popstate')); }, producto); });
    await page.waitForTimeout(2500);
    det.spaMismaVisita = { ruta: await page.evaluate(() => location.pathname), clarity: registro.tag.length > 0 };
    // 2) la persona recarga la página segura (F5): documento nuevo, URL limpia, referrer original
    await page.reload({ waitUntil: 'load' }); await esperarCarga(page);
    det.recargaEnPaginaSegura = { clarity: registro.tag.length > 0, referrer: await page.evaluate(() => document.referrer) };
    // 2b) desde ese documento con Clarity, «Atrás» hacia la URL del aterrizaje (con fbclid)
    {
      const antes = registro.collect.length;
      await page.goBack({ waitUntil: 'load' }).catch(() => {});
      await page.waitForTimeout(3000);
      await esperarCarga(page);
      det.atrasHaciaElAterrizaje = {
        url: await page.evaluate(() => location.search),
        claritySigue: await tieneTag(page),
        enviosConClickId: registro.collect.slice(antes).filter((b) => /canarioZQX|fbclid/.test(b)).length,
      };
    }
    det.clickIdEnClarity = registro.collect.some((b) => /canarioZQX/.test(b));
    det.atribucionGuardada = (await page.evaluate(() => JSON.parse(localStorage.getItem('pc_attr_last') || 'null')))?.fbclid === 'IwAR0canarioZQX';
    await ctx.close();
  }
  // 3) carga completa desde el aterrizaje hacia una página segura (su referrer trae el fbclid)
  {
    const { ctx, registro, page } = await nuevo();
    await abrir(page, url('C', fbclid)); await esperarCarga(page);
    await page.evaluate((r) => location.assign(r), producto);
    await page.waitForLoadState('load'); await esperarCarga(page);
    det.cargaCompletaDesdeAterrizaje = { clarity: registro.tag.length > 0, referrerConClickId: /fbclid/.test(await page.evaluate(() => document.referrer)) };
    det.clickIdEnClarity = det.clickIdEnClarity || registro.collect.some((b) => /canarioZQX/.test(b));
    await ctx.close();
  }
  // 4) volver más tarde (pestaña nueva o visita siguiente sin parámetros)
  {
    const { ctx, registro, page } = await nuevo();
    await abrir(page, url('C', fbclid)); await esperarCarga(page);
    const p2 = await ctx.newPage(); await abrir(p2, url('C', '/')); await esperarCarga(p2);
    det.visitaSiguiente = { clarity: registro.tag.length > 0 };
    det.clickIdEnClarity = det.clickIdEnClarity || registro.collect.some((b) => /canarioZQX/.test(b));
    await ctx.close();
  }
  cierto(!det.spaMismaVisita.clarity, 'cargó Clarity en el documento del aterrizaje');
  cierto(!det.cargaCompletaDesdeAterrizaje.clarity, 'cargó con el click-id en el referrer');
  cierto(!det.clickIdEnClarity, 'el click-id llegó a Clarity');
  cierto(det.atrasHaciaElAterrizaje.enviosConClickId === 0 && !det.atrasHaciaElAterrizaje.claritySigue, 'Atrás hacia el aterrizaje: ' + JSON.stringify(det.atrasHaciaElAterrizaje));
  cierto(det.atribucionGuardada, 'se perdió la atribución guardada');
  cierto(det.visitaSiguiente.clarity, 'la visita siguiente limpia no grabó');
  return det;
});

await browser.close();
for (const s of servidores) s.close();
const ok = resultados.filter((r) => r.ok).length;
fs.writeFileSync(path.join(OUT, 'resultado-atribucion.json'), JSON.stringify({ fecha: new Date().toISOString(), ok, total: resultados.length, resultados }, null, 2));
console.log(`\nATRIBUCIÓN: ${ok}/${resultados.length}`);
process.exit(ok === resultados.length ? 0 : 1);
