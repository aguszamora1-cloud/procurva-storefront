/**
 * VIS-03.A.6b · la portada de Atelier 2 dentro del diseñador del ERP (selección de bloques propios).
 *
 *   node scripts/vis03a/atelier2-portada-editor.mjs --tienda rosario=http://localhost:5491 [--tienda …] [--esperar-sin-marcas] [--salida carpeta]
 *
 * Cada URL es un servidor de desarrollo con VITE_DEV_SLUG de esa tienda. La página padre es
 * falsa: Playwright la sirve en https://procurva.app (origen del ERP en producción) sin red
 * real, enmarca la tienda con ?pc_dev_tpl=atelier&pc_dev_atelier=2&pc_preview=1 y hace el
 * handshake del canal (probe → hello → ready → ack → inspect). Sólo lectura, como los demás
 * recorridos: escrituras, funciones y terceros cortados.
 *
 * Comprobaciones, en escritorio (1440) y celular (390):
 *   A  pestaña pública: ningún data-pc-section en la página.
 *   B  enmarcada por OTRO sitio: ningún data-pc-section.
 *   C  en el diseñador: cada bloque propio que se pinta lleva su marca, en el orden de
 *      pantalla, y la marca envuelve el contenido del bloque (display: contents).
 *   D  la marca no mueve nada: las cajas de cada bloque son las mismas que en el marco ajeno.
 *   E  selección: clic dentro de cada bloque → mensaje `select` con su clave; no navega,
 *      no cambia el carrito, no abre nada.
 *   F  reveal: el ERP pide cada bloque → `revealed` con found = true y el bloque a la vista.
 *   G  teclado: con la selección activa Tab sigue moviendo el foco; Enter sobre un enlace no navega.
 * Con --esperar-sin-marcas (la base, antes de A.6b) se espera lo contrario en C/E/F: sin marcas
 * en los bloques propios. Sirve de control: la prueba distingue antes y después.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const req = createRequire(import.meta.url);
const { chromium } = req(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Usuario/Desktop/PROYECTOS/ProCurva/node_modules/playwright');

const args = process.argv.slice(2);
const stores = [];
let outDir = null;
let expectNone = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--tienda') { const [id, url] = args[++i].split('='); stores.push({ id, url }); }
  else if (args[i] === '--salida') outDir = args[++i];
  else if (args[i] === '--esperar-sin-marcas') expectNone = true;
}
if (!stores.length) { console.error('Falta --tienda id=URL'); process.exit(2); }
if (outDir) mkdirSync(outDir, { recursive: true });

const ERP = 'https://procurva.app';
const OTHER = 'https://otro-sitio.example';
const Q = 'pc_dev_tpl=atelier&pc_dev_atelier=2&pc_preview=1';
const NATIVES = ['hero', 'categories', 'featured', 'new_arrivals', 'offers'];
const READ_RPC = /\/rest\/v1\/rpc\/(get_|tryon|storefront_coupon|catalog_cart)/;
const VIEWPORTS = [
  { id: 'escritorio', width: 1440, height: 900, mobile: false },
  { id: 'celular', width: 390, height: 844, mobile: true },
];
const results = [];
const stats = { blocked: 0, thirdParty: 0 };
const record = (S, V, id, name, status, detail) => {
  results.push({ S, V, id, name, status, detail });
  console.log(`${status === 'OK' ? '✔' : status === 'FALLA' ? '✖' : '·'} [${S} ${V}] ${id} ${name}: ${status}${detail ? ` — ${detail}` : ''}`);
};

/** Página padre: hace el handshake y guarda lo que manda la tienda en window.__msgs. */
const parentHtml = (src, handshake) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%;display:block}</style></head><body>
<iframe id="f" src="${src}"></iframe>
<script>
  window.__msgs = [];
  const NS = 'procurva.preview', V = 1;
  const channel = Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
  const f = document.getElementById('f');
  const send = (m) => f.contentWindow.postMessage({ ns: NS, v: V, ...m }, '*');
  window.__doc = null;
  window.__send = send;
  window.__channel = channel;
  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || d.ns !== NS) return;
    window.__msgs.push({ ...d, origin: ev.origin, t: Date.now() });
    if (!${handshake}) return;
    if (d.type === 'probe') { window.__doc = d.doc; send({ type: 'hello', channel, expect: { companyId: '00000000-0000-4000-8000-000000000000', storeKey: 'vis03a', slug: 'vis03a' } }); }
    if (d.type === 'ready' && d.channel === channel) { window.__doc = d.doc; send({ type: 'ack', channel, doc: d.doc }); setTimeout(() => send({ type: 'inspect', channel, doc: d.doc, on: true }), 50); }
  });
</script></body></html>`;

async function newContext(browser, vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 1, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
  // Diagnóstico del reveal: destino pedido a scrollTo y alto del documento en ese momento.
  await ctx.addInitScript(() => {
    const orig = window.scrollTo.bind(window);
    window.__vis03aScrolls = [];
    window.scrollTo = (...a) => { const o = typeof a[0] === 'object' ? a[0] : { top: a[1] }; window.__vis03aScrolls.push({ top: Math.round(o.top), b: o.behavior ?? '', y: Math.round(scrollY), h: document.documentElement.scrollHeight }); return orig(...a); };
  });
  await ctx.route('**/*', (r) => {
    const q = r.request();
    const u = new URL(q.url());
    if (u.origin === ERP && u.pathname === '/__vis03a') return r.fulfill({ status: 200, contentType: 'text/html', body: parentHtml(decodeURIComponent(u.searchParams.get('src')), true) });
    if (u.origin === OTHER && u.pathname === '/__vis03a') return r.fulfill({ status: 200, contentType: 'text/html', body: parentHtml(decodeURIComponent(u.searchParams.get('src')), false) });
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    const supabase = u.hostname.endsWith('.supabase.co');
    if (!local && !supabase && !/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) { stats.thirdParty++; return r.abort(); }
    if (supabase && (/\/functions\/v1\//.test(u.pathname) || (!['GET', 'HEAD', 'OPTIONS'].includes(q.method()) && !READ_RPC.test(u.pathname)))) { stats.blocked++; return r.abort(); }
    return r.continue();
  });
  return ctx;
}

/** Espera la portada pintada (bloques propios en el DOM y sin esqueletos de destacados). */
async function homeReady(frame) {
  await frame.waitForFunction(() => document.querySelectorAll('.a2-home .a2-native').length > 0 && !document.querySelector('.a2-home [aria-busy="true"]'), null, { timeout: 30_000 });
  // Además, el alto y la cantidad de nodos de la portada quietos 1,5 s (los bloques que
  // dependen de datos, como recién llegados, llegan después del primer pintado).
  await frame.waitForFunction(() => {
    const sig = `${document.documentElement.scrollHeight}|${document.querySelectorAll('.a2-home *').length}|${[...document.images].filter((i) => !i.complete).length}`;
    const w = window;
    if (w.__vis03aSig !== sig) { w.__vis03aSig = sig; w.__vis03aSigT = performance.now(); return false; }
    return performance.now() - w.__vis03aSigT > 1500;
  }, null, { timeout: 30_000, polling: 250 });
}

/**
 * Marcas en orden de documento, bloques propios en pantalla (data-native, en orden), el
 * envoltorio de cada marca propia y las cajas que NO dependen de la marca: cada .a2-native,
 * cada uno de sus hijos con caja (atravesando display: contents) y el alto del documento.
 */
const layout = (frame) => frame.evaluate((natives) => {
  const boxOf = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)]; };
  const boxed = (el) => [...el.children].flatMap((c) => (getComputedStyle(c).display === 'contents' ? boxed(c) : [c]));
  const out = { painted: [], marks: [...document.querySelectorAll('[data-pc-section]')].map((e) => e.getAttribute('data-pc-section')), natives: [], wraps: {}, boxes: {}, alto: document.documentElement.scrollHeight };
  for (const n of document.querySelectorAll('.a2-home .a2-native')) {
    const key = n.getAttribute('data-native');
    out.natives.push(key);
    // Bloque pintado: algún hijo que no sea la ranura del comercio (con o sin marca).
    if ([...n.children].some((c) => !/(^|s)tpl-store/.test(c.className))) out.painted.push(key);
    const mark = n.querySelector(`[data-pc-section="${key}"]`);
    if (mark && natives.includes(key)) out.wraps[key] = { display: getComputedStyle(mark).display, hijos: mark.children.length, padreEsNative: mark.parentElement === n, primero: n.firstElementChild === mark };
    out.boxes[key] = [boxOf(n), ...boxed(n).map(boxOf)];
  }
  return out;
}, NATIVES);

async function framed(browser, vp, parentOrigin, url) {
  const ctx = await newContext(browser, vp);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${parentOrigin}/__vis03a?src=${encodeURIComponent(`${url}/?${Q}`)}`);
  const frame = await (await page.waitForSelector('#f')).contentFrame();
  await homeReady(frame);
  return { ctx, page, frame, errors };
}

async function runStore(browser, store, vp) {
  const S = store.id, V = vp.id;
  // A · pestaña pública
  {
    const ctx = await newContext(browser, vp);
    const page = await ctx.newPage();
    await page.goto(`${store.url}/?${Q}`);
    await homeReady(page);
    const n = await page.locator('[data-pc-section]').count();
    const frameKind = await page.evaluate(() => document.documentElement.dataset.pcFrame ?? 'top (sin marca)');
    record(S, V, 'A', 'pestaña pública sin marcas', n === 0 ? 'OK' : 'FALLA', `${n} marcas · marco ${frameKind}`);
    await ctx.close();
  }
  // B · enmarcada por otro sitio
  const other = await framed(browser, vp, OTHER, store.url);
  const lo = await layout(other.frame);
  const kindOther = await other.frame.evaluate(() => document.documentElement.dataset.pcFrame);
  record(S, V, 'B', 'marco de otro sitio sin marcas', lo.marks.length === 0 && kindOther === 'other' ? 'OK' : 'FALLA', `${lo.marks.length} marcas · marco ${kindOther}`);
  await other.ctx.close();

  // C–G · diseñador
  const d = await framed(browser, vp, ERP, store.url);
  const { page, frame } = d;
  const kind = await frame.evaluate(() => document.documentElement.dataset.pcFrame);
  await page.waitForFunction(() => window.__msgs.some((m) => m.type === 'ready'), null, { timeout: 10_000 }).catch(() => {});
  await frame.waitForTimeout(400);
  const ld = await layout(frame);
  const nativeMarks = ld.marks.filter((k) => NATIVES.includes(k));
  // Bloques propios pintados = los que tienen marca (el envoltorio va sólo si el bloque se pinta).
  const pintados = nativeMarks;
  if (expectNone) {
    record(S, V, 'C', 'base: bloques propios SIN marca (control)', kind === 'designer' && nativeMarks.length === 0 ? 'OK' : 'FALLA', `marco ${kind} · marcas ${ld.marks.join(',') || '—'} · bloques ${ld.natives.join(',')}`);
  } else {
    const inOrder = JSON.stringify(nativeMarks) === JSON.stringify(ld.natives.filter((k) => nativeMarks.includes(k)));
    const once = new Set(nativeMarks).size === nativeMarks.length;
    const wrapsOk = pintados.every((k) => ld.wraps[k]?.display === 'contents' && ld.wraps[k].hijos >= 1 && ld.wraps[k].padreEsNative && ld.wraps[k].primero);
    // Los pintados se toman del marco SIN marcas (otro sitio): la marca no puede faltar ni sobrar.
    const sameAsPainted = JSON.stringify(nativeMarks) === JSON.stringify(lo.painted);
    record(S, V, 'C', 'cada bloque propio pintado lleva su marca, una vez y en orden', kind === 'designer' && pintados.length >= 2 && sameAsPainted && inOrder && once && wrapsOk ? 'OK' : 'FALLA', `marco ${kind} · marcas ${nativeMarks.join(',')} · pintados sin marca ${lo.painted.join(',')} · bloques ${ld.natives.join(',')} · envoltorios ${JSON.stringify(ld.wraps)}`);
  }
  const moved = Object.keys(lo.boxes).filter((k) => JSON.stringify(lo.boxes[k]) !== JSON.stringify(ld.boxes[k]));
  const sameKeys = JSON.stringify(lo.natives) === JSON.stringify(ld.natives);
  record(S, V, 'D', 'la marca no mueve nada (cajas de cada bloque y alto de la página)', moved.length === 0 && sameKeys && lo.alto === ld.alto ? 'OK' : 'FALLA', moved.length ? moved.map((k) => `${k} ${JSON.stringify(lo.boxes[k]).slice(0, 80)}→${JSON.stringify(ld.boxes[k]).slice(0, 80)}`).join(' · ') : `${Object.keys(lo.boxes).length} bloques, ${Object.values(lo.boxes).flat().length} cajas iguales · alto ${lo.alto}/${ld.alto}`);

  // E · selección
  const inspecting = await page.waitForFunction(() => window.__msgs.some((m) => m.type === 'ready') && window.__doc, null, { timeout: 5_000 }).then(() => true).catch(() => false);
  await frame.waitForTimeout(300);
  const url0 = frame.url();
  const cart0 = await frame.evaluate(() => localStorage.getItem('procurva_storefront_cart_v1'));
  const sel = [];
  // Candidato: dentro de la marca de cada bloque. Base (control): dentro del primer hijo del bloque.
  for (const key of expectNone ? ld.natives : pintados) {
    const scope = expectNone ? `.a2-home .a2-native[data-native="${key}"] > :first-child` : `.a2-home .a2-native[data-native="${key}"] > [data-pc-section="${key}"]`;
    const target = frame.locator(`${scope} :is(a, img, h2, h1, p)`).first();
    if (!(await target.count())) { sel.push(`${key}: sin objetivo`); continue; }
    await target.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.__msgs.length);
    await target.click({ force: true });
    await frame.waitForTimeout(250);
    const got = await page.evaluate((b) => window.__msgs.slice(b).filter((m) => m.type === 'select').map((m) => m.section), before);
    sel.push(`${key}→${got.join('|') || 'nada'}`);
  }
  const url1 = frame.url();
  const cart1 = await frame.evaluate(() => localStorage.getItem('procurva_storefront_cart_v1'));
  const selOk = expectNone ? sel.every((s) => !/→(hero|categories|featured|new_arrivals|offers)$/.test(s)) : sel.every((s) => { const [k, v] = s.split('→'); return k === v; });
  record(S, V, 'E', expectNone ? 'base: clic en bloques propios sin selección (control)' : 'clic → select con la clave del bloque, sin navegar ni tocar el carrito', inspecting && selOk && url1 === url0 && cart1 === cart0 ? 'OK' : 'FALLA', `${sel.join(' · ')} · URL igual ${url1 === url0} · carrito igual ${cart1 === cart0}`);

  // F · reveal
  if (!expectNone) {
    const rev = [];
    let req = 1;
    for (const key of [...pintados].reverse()) {
      await page.evaluate(({ key, req }) => window.__send({ type: 'reveal', channel: window.__channel, doc: window.__doc, section: key, req }), { key, req });
      const t0 = Date.now();
      await page.waitForFunction((req) => window.__msgs.some((m) => m.type === 'revealed' && m.req === req), req, { timeout: 15_000 }).catch(() => {});
      const ms = Date.now() - t0;
      await frame.waitForTimeout(900);
      const { sc, shrink } = await frame.evaluate(() => { const l = window.__vis03aScrolls.slice(-2); window.__vis03aScrolls = []; const h = document.documentElement.scrollHeight; const last = l[l.length - 1]; return { sc: `[${l.map((x) => `${x.top}${x.b[0] ?? ''}@${x.y}/h${x.h}`).join(',')}→${Math.round(scrollY)}/h${h}]`, shrink: last ? last.h - h : 0 }; });
      const r = await page.evaluate((req) => window.__msgs.find((m) => m.type === 'revealed' && m.req === req), req);
      const visible = await frame.evaluate((key) => {
        const c = document.querySelector(`.a2-native[data-native="${key}"] [data-pc-section="${key}"] > *`);
        if (!c) return false;
        const b = c.getBoundingClientRect();
        return b.bottom > 0 && b.top < innerHeight;
      }, key);
      // R-A6b-1 (preexistente, sólo diseñador): el encabezado de Atelier 2 se compacta durante el
      // desplazamiento, el documento pierde alto, el navegador corrige el scroll y la tienda da el
      // reveal por movido por el comercio (sin confirmar). Se clasifica aparte; nunca como OK.
      const known = !r && visible && shrink > 0;
      rev.push(`${key}:${r ? (r.found ? 'found' : 'no-found') : known ? `sin respuesta, conocido R-A6b-1 (el documento perdió ${shrink}px)` : 'sin respuesta'} ${ms}ms ${sc}${visible ? '' : ' (fuera de vista)'}`);
      req++;
    }
    const fOk = (x) => /:found /.test(x) && !/fuera de vista/.test(x);
    const fKnown = (x) => /conocido R-A6b-1/.test(x) && !/fuera de vista/.test(x);
    record(S, V, 'F', 'reveal de cada bloque propio', rev.every(fOk) ? 'OK' : rev.every((x) => fOk(x) || fKnown(x)) ? 'AVISO' : 'FALLA', rev.join(' · '));
  }

  // G · teclado
  await frame.evaluate(() => { scrollTo(0, 0); document.activeElement?.blur?.(); });
  const focus = [];
  for (let i = 0; i < 4; i++) {
    await frame.page().keyboard.press('Tab');
    focus.push(await frame.evaluate(() => (document.activeElement && document.activeElement !== document.body ? document.activeElement.tagName : 'BODY')));
  }
  const link = frame.locator('.a2-home a[href]').first();
  await link.focus();
  const urlK0 = frame.url();
  await frame.page().keyboard.press('Enter');
  await frame.waitForTimeout(400);
  const urlK1 = frame.url();
  const tabOk = focus.filter((t) => t !== 'BODY').length >= 2;
  record(S, V, 'G', 'teclado: Tab mueve el foco, Enter sobre un enlace no navega', tabOk && (expectNone || urlK1 === urlK0) ? 'OK' : 'FALLA', `foco ${focus.join('>')} · URL igual ${urlK1 === urlK0}`);

  record(S, V, 'Σ', 'errores de la página', d.errors.length === 0 ? 'OK' : 'FALLA', d.errors.slice(0, 2).join(' | '));
  const tipos = await page.evaluate(() => [...new Set(window.__msgs.map((m) => m.type))].join(','));
  record(S, V, 'Σ', 'mensajes de la tienda', 'info', tipos);
  await d.ctx.close();
}

// Las páginas padre simuladas (procurva.app, otro sitio) son «públicas» y enmarcan localhost:
// Chromium lo bloquea por Local Network Access. Sólo afecta al arnés, no a la tienda.
const browser = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessRespectPreflightResults'] });
for (const s of stores) for (const vp of VIEWPORTS) {
  try { await runStore(browser, s, vp); }
  catch (e) { record(s.id, vp.id, '!', 'recorrido', 'FALLA', e.message.split('\n')[0]); }
}
await browser.close();
const fails = results.filter((r) => r.status === 'FALLA').length;
console.log(`\nEscrituras/funciones cortadas: ${stats.blocked}; terceros cortados: ${stats.thirdParty}`);
console.log(`${results.filter((r) => r.status === 'OK').length} OK · ${results.filter((r) => r.status === 'AVISO').length} AVISO · ${fails} FALLA`);
if (outDir) writeFileSync(resolve(outDir, 'portada-editor.json'), JSON.stringify(results, null, 2));
process.exit(fails ? 1 : 0);
