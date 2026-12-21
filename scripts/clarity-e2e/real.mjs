// CLARITY-1B · pruebas con el script REAL de Microsoft Clarity (proyecto de
// laboratorio, sólo datos sintéticos). Procedimiento: CLARITY1B_LABORATORIO.md.
//
// No intercepta pedidos (sólo los OBSERVA), así la caché y Clarity se comportan
// como en producción. Supabase es el simulador local (laboratorio.mjs); Google,
// Meta y el Supabase real resuelven a ninguna parte.
//
// Uso:
//   node scripts/clarity-e2e/real.mjs <dist lab> <dir HAR> <dir cert> <salida> [--doble]
// <dist lab>: build con VITE_SUPABASE_URL=https://supabase.lab.test:8460,
//   VITE_CLARITY_ENABLED=1 y VITE_CLARITY_BUSQUEDA_RESUELTA=1 (V1: el proyecto lo da el
//   simulador de clarity_config_tienda; exportar CLARITY_E2E_PROYECTO=<ID del proyecto LAB>).
// --doble: usa un doble local en lugar de Clarity (para probar este script).
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium, devices, servir, abrir, agregarAlCarrito } from './comun.mjs';
import { indiceHar, simuladorSupabase, reglasHosts, huellaCertificado } from './laboratorio.mjs';

const [DIST, HARDIR, CERTDIR, OUT, ...flags] = process.argv.slice(2);
const DOBLE = flags.includes('--doble');
fs.mkdirSync(OUT, { recursive: true });
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const servidores = [await servir(path.resolve(DIST), 8443, cert, 'vercel')];
const logSupa = [];
servidores.push(await simuladorSupabase(8460, cert, indiceHar(HARDIR), logSupa));
if (DOBLE) {
  const js = `(function(){var q=(window.clarity&&window.clarity.q)||[];window.clarity=function(){};function s(k){fetch('https://z.clarity.ms/collect',{method:'POST',keepalive:true,body:JSON.stringify({k:k,u:location.href,r:document.referrer,t:document.body?document.body.innerText.slice(0,20000):''})}).catch(function(){})}var p=history.pushState;history.pushState=function(){var r=p.apply(this,arguments);s('push');return r};addEventListener('popstate',function(){s('pop')});setInterval(function(){s('tick')},1500);s('load')})();`;
  servidores.push(await new Promise((ok, mal) => {
    const s = https.createServer({ key: fs.readFileSync(cert.key), cert: fs.readFileSync(cert.crt) }, (req, res) => {
      if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }); return res.end(); }
      if (req.url.startsWith('/tag/')) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js); }
      req.resume(); req.on('end', () => { res.writeHead(204, { 'access-control-allow-origin': '*' }); res.end(); });
    });
    s.on('error', mal);
    s.listen(443, '127.0.0.1', () => ok(s));
  }));
}
const producto = fs.readFileSync(path.join(HARDIR, 'rsw-producto.txt'), 'utf8').trim();
const browser = await chromium.launch({ args: [`--host-resolver-rules=${reglasHosts({ dobleClarity: DOBLE })}`, `--ignore-certificate-errors-spki-list=${huellaCertificado(CERTDIR)}`] });
const BASE = 'https://www.rosariosportwear.com:8443';
const ES_CLARITY = /(^|\.)clarity\.ms$|^c\.bing\.com$/;
const CANARIOS = ['ZQXNOMBRECANARIO', 'canario.zqx@example.com', '1199990000', '99888777', 'Calle Canario 1234', '2000ZQ', 'zqxbusqueda', 'IwAR0canario', 'Cj0canario', 'CANARIO10'];

/** Decodifica un envío a Clarity: texto, gzip, deflate o brotli. */
function decodificar(buf) {
  const out = [];
  if (!buf || !buf.length) return { textos: [''], decodificado: true };
  out.push(buf.toString('utf8'));
  for (const f of [zlib.gunzipSync, zlib.inflateSync, zlib.inflateRawSync, zlib.brotliDecompressSync]) {
    try { out.push(f(buf).toString('utf8')); } catch {}
  }
  const legible = out.some((t) => /[{"\[]/.test(t.slice(0, 200)) && !/�{5,}/.test(t));
  return { textos: out, decodificado: legible };
}

async function contexto({ consent = null, device = null } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'es-AR', ...(device || { viewport: { width: 1366, height: 900 } }) });
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  await ctx.addInitScript(() => { try { localStorage.setItem('procurva_nl_popup:71ee0d15-57c6-4f9d-9f3e-0585e2479d71', 'subscribed'); } catch {} });
  await ctx.addInitScript((rsw) => {
    try { localStorage.setItem(`procurva_checkout_customer:${rsw}`, JSON.stringify({ name: 'ZQXNOMBRECANARIO', phone: '1199990000', email: 'canario.zqx@example.com', address: 'Calle Canario 1234', city: 'Rosario', province: 'Santa Fe', zip: '2000ZQ', floor: '' })); } catch {}
  }, '71ee0d15-57c6-4f9d-9f3e-0585e2479d71');
  if (consent) await ctx.addInitScript((e) => { try { if (!localStorage.getItem('pc_consent')) localStorage.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e, aviso: 3, ts: Date.now() } } })); } catch {} }, consent);
  const envios = [];
  ctx.on('request', (r) => {
    try {
      const u = new URL(r.url());
      if (!ES_CLARITY.test(u.hostname)) return;
      envios.push({ url: r.url(), metodo: r.method(), pagina: r.frame()?.url?.() ?? '', cuerpo: r.postDataBuffer() });
    } catch {}
  });
  return { ctx, envios };
}
const esperar = (p, ms = 6000) => p.waitForTimeout(ms);
const desdeDoc = (envios, desde) => envios.slice(desde);

const resultados = [];
// --solo=R9,R11: corre sólo esas pruebas
const SOLO = (flags.find((f) => f.startsWith('--solo=')) || '').slice(7).split(',').filter(Boolean);
async function caso(nombre, fn) {
  if (SOLO.length && !SOLO.some((s) => nombre.startsWith(s + ' '))) return;
  try { const d = await fn(); resultados.push({ nombre, ok: true, detalle: d ?? null }); console.log('ok    ' + nombre); }
  catch (e) { resultados.push({ nombre, ok: false, error: String(e?.message || e) }); console.log('FALLA ' + nombre + '\n      ' + String(e?.message || e)); }
}
const cierto = (c, m) => { if (!c) throw new Error(m); };
function revisarCanarios(envios) {
  let noDecodificados = 0;
  const fugas = new Set();
  for (const e of envios) {
    const { textos, decodificado } = decodificar(e.cuerpo);
    if (!decodificado) noDecodificados++;
    const urlYCuerpo = [e.url, ...textos].join('\n');
    for (const c of CANARIOS) if (urlYCuerpo.includes(c) || urlYCuerpo.includes(encodeURIComponent(c))) fugas.add(c);
  }
  return { fugas: [...fugas], noDecodificados, envios: envios.length };
}

await caso('R1 sin consentimiento: 0 pedidos a Clarity', async () => {
  const { ctx, envios } = await contexto();
  const p = await ctx.newPage();
  await abrir(p, BASE + producto); await esperar(p);
  cierto(envios.length === 0, `${envios.length} pedidos`);
  await ctx.close();
});
await caso('R2 rechazo: 0 pedidos y sin cookies _clck/_clsk', async () => {
  const { ctx, envios } = await contexto({ consent: 'denied' });
  const p = await ctx.newPage();
  await abrir(p, BASE + producto); await esperar(p);
  const cookies = (await ctx.cookies()).filter((c) => /^_cl(ck|sk)$/.test(c.name));
  cierto(envios.length === 0 && cookies.length === 0, `${envios.length} pedidos, ${cookies.length} cookies`);
  await ctx.close();
});
await caso('R3 con consentimiento: carga, navega por SPA y no envía canarios', async () => {
  const { ctx, envios } = await contexto({ consent: 'granted' });
  const p = await ctx.newPage();
  await abrir(p, BASE + producto); await esperar(p);
  const cp = p.locator('input[inputmode="numeric"], input[placeholder*="postal" i]').first();
  if (await cp.count()) await cp.fill('2000ZQ').catch(() => {});
  for (const r of ['/productos', '/categorias', '/carrito', producto]) {
    await p.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }, r);
    await esperar(p, 2500);
  }
  await esperar(p);
  const rev = revisarCanarios(envios);
  cierto(envios.length > 0, 'Clarity no envió nada (¿proyecto o consentimiento?)');
  cierto(rev.fugas.length === 0, 'fugas: ' + rev.fugas.join(', '));
  const conRuta = (ruta) => envios.some((e) => decodificar(e.cuerpo).textos.some((t) => t.includes(ruta)));
  // Cookies y pedidos de terceros con publicidad denegada (consentv2 ad_Storage: denied)
  const cookies = (await ctx.cookies()).map((c) => `${c.name} @ ${c.domain}`);
  const sinCuerpo = [...new Set(envios.filter((e) => !e.cuerpo?.length).map((e) => e.url.split('?')[0]))];
  await ctx.close();
  return { ...rev, registraCambiosSPA: { productos: conRuta('/productos'), categorias: conRuta('/categorias'), carrito: conRuta('/carrito') }, cookies, pedidosSinCuerpo: sinCuerpo };
});
await caso('R4 rutas sensibles: checkout por carga completa, 0 envíos desde el checkout, canarios del formulario no salen', async () => {
  const { ctx, envios } = await contexto({ consent: 'granted' });
  const p = await ctx.newPage();
  await abrir(p, BASE + producto); await esperar(p);
  await agregarAlCarrito(p);
  const antes = envios.length;
  await p.getByRole('link', { name: /finalizar compra/i }).first().click();
  await p.waitForURL(/\/checkout$/);
  await p.locator('input[name="name"]').waitFor({ timeout: 20000 });
  await p.locator('input[name="name"]').fill('ZQXNOMBRECANARIO');
  await p.locator('input[name="email"]').fill('canario.zqx@example.com');
  await esperar(p);
  const despues = desdeDoc(envios, antes).filter((e) => /\/checkout/.test(e.pagina));
  const tag = await p.evaluate(() => !!document.getElementById('pc-clarity-tag'));
  await p.goBack({ waitUntil: 'load' }); await esperar(p);
  await p.goForward({ waitUntil: 'load' }); await esperar(p);
  const rev = revisarCanarios(envios);
  cierto(!tag && despues.length === 0, `tag=${tag} envíos desde el checkout=${despues.length}`);
  cierto(rev.fugas.length === 0, 'fugas: ' + rev.fugas.join(', '));
  await ctx.close();
  return rev;
});
await caso('R5 parámetros sensibles (fbclid, gclid, coupon) y referrer: 0 pedidos en esa visita', async () => {
  const det = {};
  for (const q of ['?fbclid=IwAR0canario&utm_source=facebook', '?gclid=Cj0canario', '?coupon=CANARIO10']) {
    const { ctx, envios } = await contexto({ consent: 'granted' });
    const p = await ctx.newPage();
    await abrir(p, BASE + '/' + q); await esperar(p, 3000);
    await p.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }, producto);
    await esperar(p);
    det[q] = envios.length;
    await ctx.close();
  }
  cierto(Object.values(det).every((n) => n === 0), JSON.stringify(det));
  return det;
});
await caso('R6 revocación en otra pestaña y página restaurada: sin envíos posteriores', async () => {
  const { ctx, envios } = await contexto({ consent: 'granted' });
  const a = await ctx.newPage();
  await abrir(a, BASE + '/productos'); await esperar(a);
  const b = await ctx.newPage();
  await abrir(b, BASE + '/');
  await b.evaluate(() => localStorage.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e: 'denied', ts: Date.now() } } })));
  await a.waitForTimeout(4000);
  const corte = envios.length;
  await esperar(a, 8000);
  await abrir(a, BASE + producto); await esperar(a);
  const cookies = (await ctx.cookies()).filter((c) => /^_cl(ck|sk)$/.test(c.name));
  // Un último envío al descargar la página es posible (se informa, no se oculta).
  const posteriores = envios.slice(corte).length;
  cierto(posteriores === 0 && cookies.length === 0, `envíos posteriores=${posteriores}, cookies=${cookies.length}`);
  await ctx.close();
  return { enviosAntesDelCorte: corte };
});
await caso('R7 móvil (Pixel 7 emulado): ficha → checkout sin Clarity en el checkout', async () => {
  const { ctx, envios } = await contexto({ consent: 'granted', device: devices['Pixel 7'] });
  const p = await ctx.newPage();
  await abrir(p, BASE + producto); await esperar(p);
  await agregarAlCarrito(p);
  const antes = envios.length;
  await p.getByRole('link', { name: /finalizar compra/i }).first().tap();
  await p.waitForURL(/\/checkout$/); await esperar(p);
  const despues = desdeDoc(envios, antes).filter((e) => /\/checkout/.test(e.pagina)).length;
  cierto(despues === 0, `${despues} envíos desde el checkout`);
  await ctx.close();
});

const todoDecodificado = (envios) => envios.flatMap((e) => decodificar(e.cuerpo).textos).join('\n');
await caso('R9 Strict y etiquetas D11: texto visible no sale, etiquetas sólo de la lista cerrada', async () => {
  const { ctx, envios } = await contexto({ consent: 'granted' });
  const p = await ctx.newPage();
  await abrir(p, BASE + producto); await esperar(p, 9000);
  // Strict tapa el texto del DOM, pero Clarity registra aparte el <title>, la URL y
  // los metadatos del producto (JSON-LD/OpenGraph): verificado en CLARITY-1C. Para
  // medir Strict se buscan textos del CUERPO que no estén en el título ni en metadatos.
  const visibles = await p.evaluate(() => {
    const meta = [document.title, ...[...document.querySelectorAll('meta[content]')].map((m) => m.content), ...[...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent)].join('\n');
    const cuerpo = [...document.querySelectorAll('main p, main button, main li, main span, main label, nav a, footer a')]
      .map((e) => e.innerText?.trim()).filter((s) => s && s.length >= 6 && s.length <= 80 && !meta.includes(s));
    const h1 = document.querySelector('h1')?.innerText?.trim() || '';
    const precios = (document.body.innerText.match(/\$\s?[\d.]{5,}/g) || []).slice(0, 3);
    return { h1, precios, titulo: document.title, cuerpo: [...new Set(cuerpo)].slice(0, 40) };
  });
  await p.close(); await esperar(await ctx.newPage(), 2000);
  const todo = todoDecodificado(envios);
  const ETIQ = ['tienda', 'modalidad', 'plantilla', 'plantilla_version', 'tipo_pagina', 'canal'];
  const etiquetas = Object.fromEntries(ETIQ.map((k) => [k, todo.includes(`"${k}"`)]));
  const valores = { 'tipo_pagina=producto': todo.includes('"producto"'), 'modalidad=minorista': todo.includes('"minorista"'), 'canal=directo': todo.includes('"directo"') };
  const h1Sale = visibles.h1.length > 3 && todo.includes(visibles.h1);
  const precioSale = visibles.precios.some((x) => todo.includes(x.replace(/\s/g, '')) || todo.includes(x));
  const tituloSale = !!visibles.titulo && todo.includes(visibles.titulo);
  const cuerpoSale = visibles.cuerpo.filter((s) => todo.includes(s));
  cierto(envios.length > 0, 'sin envíos');
  cierto(visibles.cuerpo.length >= 5, 'pocos textos de control en la página: ' + visibles.cuerpo.length);
  cierto(cuerpoSale.length === 0 && !precioSale, `texto del cuerpo en el tráfico: ${JSON.stringify(cuerpoSale)} precio=${precioSale}`);
  cierto(Object.values(etiquetas).filter(Boolean).length >= 4, 'etiquetas D11 no encontradas: ' + JSON.stringify(etiquetas));
  await ctx.close();
  return { etiquetas, valores, textosDelCuerpoRevisados: visibles.cuerpo.length, precioSale,
    fueraDeStrict: { tituloDelDocumento: tituloSale, nombreDelProducto_h1: h1Sale, titulo: visibles.titulo } };
});
// V1: el servidor habilita los hosts VERIFICADOS de la tienda minorista conectada (dominio
// propio y subdominio procurva.app). La mayorista (D3) y otra empresa nunca.
await caso('R10 aislamiento: mayorista y otra empresa no cargan Clarity aun con consentimiento; el subdominio verificado sí', async () => {
  const det = {};
  for (const h of ['rosariosportwear.procurva.app', 'mayoristarosario.procurva.app', 'indumentaria-vr.procurva.app']) {
    const { ctx, envios } = await contexto({ consent: 'granted' });
    const p = await ctx.newPage();
    await abrir(p, `https://${h}:8443/`); await esperar(p, 7000);
    det[h] = { pedidos: envios.length, tag: await p.evaluate(() => !!document.getElementById('pc-clarity-tag')) };
    await ctx.close();
  }
  const ajenos = ['mayoristarosario.procurva.app', 'indumentaria-vr.procurva.app'];
  cierto(ajenos.every((h) => det[h].pedidos === 0 && !det[h].tag), JSON.stringify(det));
  cierto(det['rosariosportwear.procurva.app'].tag, 'el subdominio verificado no cargó: ' + JSON.stringify(det));
  return det;
});
await caso('R11 inicialización única: un solo tag y un solo clarity.js tras navegar', async () => {
  const { ctx, envios } = await contexto({ consent: 'granted' });
  const p = await ctx.newPage();
  await abrir(p, BASE + '/'); await esperar(p);
  for (const r of ['/productos', producto, '/', '/categorias']) {
    await p.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }, r);
    await esperar(p, 1500);
  }
  const n = await p.evaluate(() => ({
    tags: document.querySelectorAll('script[src*="clarity.ms/tag/"]').length,
    js: document.querySelectorAll('script[src*="scripts.clarity.ms"]').length,
  }));
  const dup = todoDecodificado(envios).includes('dup.');
  cierto(n.tags === 1 && n.js === 1 && !dup, JSON.stringify({ ...n, dup }));
  await ctx.close();
  return n;
});
await caso('R12 analítica comercial: mismos eventos con consentimiento y con rechazo', async () => {
  const cuenta = {};
  for (const c of ['denied', 'granted']) {
    const { ctx } = await contexto({ consent: c });
    const i = logSupa.length;
    const p = await ctx.newPage();
    await abrir(p, BASE + producto); await esperar(p, 3000);
    await agregarAlCarrito(p); await esperar(p, 3000);
    cuenta[c] = logSupa.slice(i).filter((x) => x.tipo === 'track').map((x) => x.cuerpo.match(/"(event_type|event|type)"\s*:\s*"([a-z_]+)"/)?.[2] || x.url).sort();
    await ctx.close();
  }
  cierto(JSON.stringify(cuenta.denied) === JSON.stringify(cuenta.granted) && cuenta.granted.length > 0, JSON.stringify(cuenta));
  return cuenta;
});
await caso('R13 caída del script: clarity.ms inaccesible, la tienda y el carrito funcionan', async () => {
  const b2 = await chromium.launch({ args: [`--host-resolver-rules=${reglasHosts()}, MAP *.clarity.ms ~NOTFOUND, MAP www.clarity.ms ~NOTFOUND`, `--ignore-certificate-errors-spki-list=${huellaCertificado(CERTDIR)}`] });
  const ctx = await b2.newContext({ serviceWorkers: 'block', locale: 'es-AR' });
  await ctx.addInitScript(() => { try { localStorage.setItem('procurva_nl_popup:71ee0d15-57c6-4f9d-9f3e-0585e2479d71', 'subscribed'); localStorage.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e: 'granted', aviso: 3, ts: Date.now() } } })); } catch {} });
  const errores = [];
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(String(e.message)));
  await abrir(p, BASE + producto); await esperar(p, 5000);
  await agregarAlCarrito(p);
  await p.getByRole('link', { name: /finalizar compra/i }).first().click();
  await p.locator('input[name="name"]').waitFor({ timeout: 20000 });
  await b2.close();
  cierto(errores.length === 0, errores.join(' | '));
});

await caso('R14 V1 visita desde un anuncio: la SPA no graba; F5 en página segura sí; «Atrás» al aterrizaje corta sin enviar el click-id', async () => {
  const { ctx, envios } = await contexto({ consent: 'granted' });
  const p = await ctx.newPage();
  await abrir(p, BASE + '/?fbclid=IwAR0canarioRV14&utm_source=facebook'); await esperar(p, 3000);
  await p.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }, producto);
  await esperar(p, 4000);
  const spa = envios.length;
  await p.reload({ waitUntil: 'load' }); await esperar(p, 8000);
  const trasF5 = envios.length;
  await p.goBack({ waitUntil: 'load' }).catch(() => {}); await esperar(p, 8000);
  const texto = todoDecodificado(envios);
  const tag = await p.evaluate(() => !!document.getElementById('pc-clarity-tag'));
  await ctx.close();
  cierto(spa === 0, `la SPA del aterrizaje envió ${spa}`);
  cierto(trasF5 > 0, 'F5 en la página segura no grabó');
  const fuga = [...texto.matchAll(/.{0,80}(canarioRV14|fbclid).{0,80}/gi)].map((m) => m[0]).slice(0, 6);
  cierto(fuga.length === 0, 'el click-id llegó a Clarity: ' + JSON.stringify({ spa, trasF5, fuga }));
  cierto(!tag, 'Clarity siguió en el documento del aterrizaje');
  return { enviosSpa: spa, enviosTrasF5: trasF5, clickIdEnClarity: false, clarityTrasAtras: tag };
});
await caso('R8 rendimiento de carga con el script (8 corridas, consentimiento vs rechazo, mismo build)', async () => {
  const med = { granted: { fcp: [], bloqueo: [] }, denied: { fcp: [], bloqueo: [] } };
  for (let i = 0; i < 8; i++) {
    for (const c of ['denied', 'granted']) {
      const { ctx } = await contexto({ consent: c, device: devices['Pixel 7'] });
      await ctx.addInitScript(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask', buffered: true }); });
      const p = await ctx.newPage();
      const cdp = await ctx.newCDPSession(p);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await abrir(p, BASE + producto); await esperar(p, 8000);
      const m = await p.evaluate(() => ({ fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0, bloqueo: window.__lt.reduce((a, d) => a + Math.max(0, d - 50), 0) }));
      med[c].fcp.push(m.fcp); med[c].bloqueo.push(m.bloqueo);
      await ctx.close();
    }
  }
  const mediana = (a) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.floor(s.length / 2)]); };
  return { fcpMediana: { rechazo: mediana(med.denied.fcp), consentimiento: mediana(med.granted.fcp) }, bloqueoTotalMediana: { rechazo: mediana(med.denied.bloqueo), consentimiento: mediana(med.granted.bloqueo) }, nota: 'Δ = costo del script de Clarity con CPU x4 (incluye los 8 s posteriores a la carga)' };
});

await browser.close();
for (const s of servidores) s.close();
const ok = resultados.filter((r) => r.ok).length;
fs.writeFileSync(path.join(OUT, `resultado-real${DOBLE ? '-doble' : ''}.json`), JSON.stringify({ fecha: new Date().toISOString(), doble: DOBLE, ok, total: resultados.length, resultados }, null, 2));
console.log(`\nREAL${DOBLE ? ' (doble)' : ''}: ${ok}/${resultados.length}`);
process.exit(ok === resultados.length ? 0 : 1);
