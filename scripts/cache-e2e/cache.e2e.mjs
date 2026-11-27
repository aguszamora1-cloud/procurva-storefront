// CACHE-1 · caché de /assets: pruebas en navegador con la caché HTTP real.
//
// Emula el ruteo de Vercel con el vercel.json del repo (sin interceptar pedidos
// en el navegador: con page.route/ctx.route Playwright apaga la caché HTTP):
//   - primero el sistema de archivos; si no existe, los rewrites en orden
//     (documentado: "precedence is given to the filesystem prior to rewrites");
//   - las reglas de headers se aplican por la ruta pedida, también a respuestas
//     reescritas y a 404 (Vercel NO lo documenta: se asume el peor caso);
//   - si responde una función, su Cache-Control gana sobre vercel.json
//     (documentado en "Cache-Control headers");
//   - los rewrites con "has" (bots por user-agent) no se emulan.
// Supabase se reemplaza por un simulador que responde lo grabado en HAR
// (visita pública, sin datos de compradores). Nada sale a internet.
//
// Configuraciones:
//   actual     vercel.json de origin/main (sin headers: max-age=0 + ETag)
//   nueva      este PR (/assets inmutable + faltantes 404 no-store)
//   sinRewrite /assets inmutable SIN la ruta de faltantes (para mostrar el riesgo)
//
// Uso:
//   node scripts/cache-e2e/cache.e2e.mjs <distN> <distN+1> <dir HAR> <dir cert> <salida>
//   <distN>/<distN+1>: builds con VITE_SUPABASE_URL=https://supabase.lab.test:8460
//   <dir cert>: lab.key + lab.crt válidos para los hosts de abajo y supabase.lab.test
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';

const require = createRequire(process.env.PLAYWRIGHT_DIR || 'C:/Users/Usuario/Desktop/PROYECTOS/ProCurva/package.json');
const { chromium, devices } = require('playwright');

const [DIST_N, DIST_N1] = process.argv.slice(2, 4).map((d) => path.resolve(d));
const [HARDIR, CERTDIR, OUT] = process.argv.slice(4);
if (!OUT) { console.error('uso: cache.e2e.mjs <distN> <distN+1> <dir HAR> <dir cert> <salida>'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const cert = { key: fs.readFileSync(path.join(CERTDIR, 'lab.key')), cert: fs.readFileSync(path.join(CERTDIR, 'lab.crt')) };
const PUERTO = 8443, PUERTO_SUPA = 8460;
const RSW = '71ee0d15-57c6-4f9d-9f3e-0585e2479d71';
const TIENDAS = [
  { id: 'dominio-propio', host: 'www.rosariosportwear.com', har: 'rsw.har' },
  { id: 'subdominio', host: 'rosariosportwear.procurva.app', har: 'rsw-sub.har' },
  { id: 'mayorista', host: 'mayoristarosario.procurva.app', har: 'rsw-mayorista.har' },
  { id: 'otra-tienda', host: 'indumentaria-vr.procurva.app', har: 'vr.har' },
];
const PRODUCTO = fs.readFileSync(path.join(HARDIR, 'rsw-producto.txt'), 'utf8').trim();

// ── Configuraciones ─────────────────────────────────────────────────────────
const repo = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
const sinFaltantes = repo.rewrites.filter((r) => r.destination !== '/api/asset-faltante');
const CFG = {
  actual: { ...repo, headers: [], rewrites: sinFaltantes },
  nueva: repo,
  sinRewrite: { ...repo, rewrites: sinFaltantes },
};

// ── Servidor que emula el ruteo ─────────────────────────────────────────────
function aRegex(src) {
  return new RegExp('^' + src.replace(/:\w+\(/g, '(').replace(/:\w+\*/g, '(.*)').replace(/\.(?!\*)/g, '\\.') + '$');
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const deploy = { dist: DIST_N, cfg: CFG.nueva, log: [] };

function responder(req, res) {
  const ruta = decodeURIComponent(new URL(req.url, 'https://x').pathname);
  let archivo = path.join(deploy.dist, ruta);
  let funcion = null;
  if (!archivo.startsWith(deploy.dist) || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) {
    archivo = null;
    for (const rw of deploy.cfg.rewrites) {
      if (rw.has) continue;
      if (!aRegex(rw.source).test(ruta)) continue;
      if (rw.destination.startsWith('/api/')) funcion = rw.destination;
      else archivo = path.join(deploy.dist, rw.destination);
      break;
    }
  }
  let status = 200, h, cuerpo = null;
  if (funcion === '/api/asset-faltante') { status = 404; h = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }; cuerpo = 'Not found\n'; }
  else if (funcion) { h = { 'content-type': 'text/plain', 'cache-control': 'public, max-age=0, must-revalidate' }; cuerpo = `función ${funcion}`; }
  else if (!archivo) { status = 404; h = { 'content-type': 'text/plain', 'cache-control': 'public, max-age=0, must-revalidate' }; cuerpo = 'Not found'; }
  else {
    const st = fs.statSync(archivo);
    h = { 'content-type': MIME[path.extname(archivo)] || 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate', etag: `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"` };
  }
  for (const regla of deploy.cfg.headers || []) {
    if (!aRegex(regla.source).test(ruta)) continue;
    for (const { key, value } of regla.headers) {
      if (funcion && key.toLowerCase() === 'cache-control') continue; // la función manda
      h[key.toLowerCase()] = value;
    }
  }
  if (archivo && h.etag && req.headers['if-none-match'] === h.etag) status = 304;
  deploy.log.push({ host: req.headers.host, ruta, status, tipo: (h['content-type'] || '').split(';')[0], cc: h['cache-control'] });
  res.writeHead(status, h);
  if (status === 304) return res.end();
  if (cuerpo !== null) return res.end(cuerpo);
  fs.createReadStream(archivo).pipe(res);
}

// ── Simulador de Supabase (HAR) con datos modificables ──────────────────────
const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
  'access-control-allow-headers': 'apikey, authorization, content-type, x-client-info, prefer, accept-profile, content-profile, range',
};
const har = new Map();
for (const f of fs.readdirSync(HARDIR).filter((x) => x.endsWith('.har'))) {
  for (const e of JSON.parse(fs.readFileSync(path.join(HARDIR, f), 'utf8')).log.entries) {
    const u = new URL(e.request.url);
    if (!u.hostname.endsWith('.supabase.co')) continue;
    const clave = `${e.request.method} ${u.pathname}${u.search} ${e.request.postData?.text ?? ''}`;
    if (!har.has(clave)) har.set(clave, e.response);
  }
}
const supa = { datos: 'v1', log: [] };
const SUMA = 1111;
function transformar(modo, ruta, texto) {
  // lo que cambiaría el comerciante entre dos visitas
  // (las RPC devuelven jsonb con espacio después de ":"; PostgREST, compacto)
  if (modo === 'stock') return texto.replace(/"stock"\s*:\s*\d+/g, '"stock":0');
  if (modo === 'sinPromos') return /ecommerce_promotions|category_volume_tiers/.test(ruta) ? '[]' : texto;
  // modo 'precio': precio +1111 ("price" = precio de la variante, el que muestra la ficha)
  return texto
    .replace(/"(price|retail_price|retail_price_transfer|retail_price_card)"\s*:\s*(\d+(?:\.\d+)?)/g, (_, k, v) => `"${k}":${Number(v) + SUMA}`);
}
function simulador(req, res) {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  let cuerpo = '';
  req.on('data', (c) => (cuerpo += c));
  req.on('end', () => {
    const u = new URL(req.url, 'https://x');
    if (/^\/functions\/v1\//.test(u.pathname)) { res.writeHead(200, { ...CORS, 'content-type': 'application/json' }); return res.end('{}'); }
    const r = har.get(`${req.method} ${u.pathname}${u.search} ${cuerpo}`);
    supa.log.push({ ruta: u.pathname, ok: !!r });
    if (!r) { res.writeHead(404, { ...CORS, 'content-type': 'application/json' }); return res.end('{"message":"no grabado"}'); }
    let body = r.content?.text ?? '';
    if (r.content?.encoding === 'base64') body = Buffer.from(body, 'base64').toString('utf8');
    if (supa.datos !== 'v1') body = transformar(supa.datos, u.pathname + u.search, body);
    res.writeHead(r.status, { ...CORS, 'content-type': r.content?.mimeType || 'application/json' });
    res.end(body);
  });
}

const servidores = [
  await new Promise((ok) => { const s = https.createServer(cert, responder); s.listen(PUERTO, '127.0.0.1', () => ok(s)); }),
  await new Promise((ok) => { const s = https.createServer(cert, simulador); s.listen(PUERTO_SUPA, '127.0.0.1', () => ok(s)); }),
];

// ── Navegador: confía en el certificado (con ignoreHTTPSErrors no hay caché HTTP) ─
const spki = crypto.createHash('sha256').update(new crypto.X509Certificate(cert.cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
const reglas = [...TIENDAS.map((t) => `MAP ${t.host} 127.0.0.1`), 'MAP supabase.lab.test 127.0.0.1',
  ...['*.supabase.co', '*.google-analytics.com', '*.googletagmanager.com', '*.doubleclick.net', '*.googleadservices.com', '*.facebook.com', '*.facebook.net', 'fonts.googleapis.com', 'fonts.gstatic.com', '*.tiktok.com', '*.clarity.ms'].map((h) => `MAP ${h} ~NOTFOUND`)].join(', ');
const browser = await chromium.launch({ args: [`--host-resolver-rules=${reglas}`, `--ignore-certificate-errors-spki-list=${spki}`] });

async function perfil(opts = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'es-AR', ...(opts.movil ? devices['Pixel 7'] : { viewport: { width: 1366, height: 900 } }) });
  await ctx.addInitScript((id) => { try { localStorage.setItem(`procurva_nl_popup:${id}`, 'subscribed'); } catch {} }, RSW);
  ctx.erroresPagina = [];
  ctx.on('page', (p) => p.on('pageerror', (e) => ctx.erroresPagina.push(String(e.message).slice(0, 160))));
  return ctx;
}
const url = (t, ruta = '/') => `https://${t.host}:${PUERTO}${ruta}`;
async function abrir(page, u) {
  await page.goto(u, { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => !!document.querySelector('header') && !!document.querySelector('footer'), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(800);
}
const pintada = (page) => page.evaluate(() => ({
  header: !!document.querySelector('header'), footer: !!document.querySelector('footer'),
  productos: document.querySelectorAll('a[href*="/producto/"]').length,
  texto: document.body.innerText,
}));
const deAssets = (desde) => deploy.log.slice(desde).filter((x) => x.ruta.startsWith('/assets/'));
const resultados = { pruebas: [], notas: [] };
function registrar(nombre, ok, detalle) {
  resultados.pruebas.push({ nombre, ok, detalle });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${nombre}${detalle?.resumen ? ' · ' + detalle.resumen : ''}`);
}
const plantillaDe = (t) => {
  for (const e of JSON.parse(fs.readFileSync(path.join(HARDIR, t.har), 'utf8')).log.entries) {
    if (!/get_storefront_by_|rpc\/get_catalog_by_slug|companies/.test(e.request.url)) continue;
    const m = /"template"\s*:\s*"([^"]+)"/.exec(e.response.content?.text || '') || /"template_id"\s*:\s*"([^"]+)"/.exec(e.response.content?.text || '');
    if (m) return m[1];
  }
  return 'predeterminada';
};

// ── T1 · primera visita y repetidas, 4 tiendas, escritorio y móvil ──────────
for (const nombreCfg of ['actual', 'nueva']) {
  deploy.cfg = CFG[nombreCfg]; deploy.dist = DIST_N1;
  for (const t of TIENDAS) {
    for (const movil of [false, true]) {
      const ctx = await perfil({ movil });
      const p1 = await ctx.newPage();
      let i = deploy.log.length;
      await abrir(p1, url(t));
      const v1 = deAssets(i); const pint1 = await pintada(p1);
      await p1.close();
      const p2 = await ctx.newPage();
      i = deploy.log.length;
      await abrir(p2, url(t));
      const v2 = deAssets(i); const pint2 = await pintada(p2);
      const html = deploy.log.slice(i).find((x) => x.ruta === '/');
      await p2.close();
      const errores = ctx.erroresPagina.slice();
      await ctx.close();
      const pinta = pint1.header && pint1.footer && pint2.header && pint2.footer && pint2.productos > 0;
      const red2 = v2.filter((x) => x.status !== 304).length;
      const ok = pinta && errores.length === 0 && (nombreCfg === 'nueva' ? v2.length === 0 : red2 === 0)
        && v1.every((x) => x.status === 200) && html && /max-age=0/.test(html.cc);
      registrar(`T1 ${nombreCfg} ${t.id} ${movil ? 'móvil' : 'escritorio'}`, ok, {
        resumen: `1ª: ${v1.length} assets · 2ª: ${v2.length} a la red (${v2.map((x) => x.status).join(',') || 'ninguno'}) · HTML ${html?.status} ${html?.cc} · productos ${pint2.productos}`,
        plantilla: plantillaDe(t), errores,
      });
    }
  }
}

// ── T2 · pestaña abierta durante un deploy (navegación real) ────────────────
for (const nombreCfg of ['actual', 'sinRewrite', 'nueva']) {
  deploy.cfg = CFG[nombreCfg]; deploy.dist = DIST_N;
  const t = TIENDAS[0];
  const ctx = await perfil();
  const vieja = await ctx.newPage();
  await abrir(vieja, url(t));
  deploy.cfg = CFG[nombreCfg]; deploy.dist = DIST_N1; // deploy nuevo con la misma configuración
  const i = deploy.log.length;
  await vieja.locator(`a[href*="/producto/"]`).first().click().catch(() => {});
  await vieja.waitForTimeout(2500);
  const fichaVieja = await vieja.evaluate(() => /\/producto\//.test(location.pathname) && !!document.querySelector('label:has(input[type=radio]), button'));
  const pedidos = deAssets(i).filter((x) => x.status !== 304 && x.status !== 200 || x.tipo === 'text/html');
  await vieja.reload({ waitUntil: 'load' });
  await vieja.locator('label:has(input[type=radio])').first().waitFor({ timeout: 20000 }).catch(() => {});
  const recupera = await vieja.evaluate(() => document.querySelectorAll('label:has(input[type=radio])').length > 0);
  await ctx.close();
  const faltante = pedidos[0];
  const ok = recupera && (nombreCfg !== 'nueva' || !faltante || (faltante.status === 404 && faltante.cc === 'no-store'));
  registrar(`T2 pestaña abierta durante el deploy (${nombreCfg})`, ok, {
    resumen: `clic en la pestaña vieja: ${faltante ? `${faltante.ruta.split('/').pop()} → ${faltante.status} ${faltante.tipo} | ${faltante.cc}` : 'sin chunks faltantes'} · después de recargar: ${recupera ? 'ficha OK' : 'ROTA'}`,
    fichaSinRecargar: fichaVieja,
  });
}

// ── T3/T4 · deploys consecutivos y rollback ─────────────────────────────────
const chunksN = fs.readdirSync(path.join(DIST_N, 'assets')), chunksN1 = fs.readdirSync(path.join(DIST_N1, 'assets'));
const soloN = chunksN.filter((f) => f.endsWith('.js') && !chunksN1.includes(f));
const CHUNK = soloN.find((f) => /^(Resena|CheckoutResult|CustomPage|PromoPage|ProductDetail|Checkout)-/.test(f));
resultados.notas.push(`chunks sólo en N (cambian de hash entre deploys): ${soloN.length}; probado: ${CHUNK}`);
const SECUENCIAS = [
  { id: 'futuro: N y N+1 con este PR', n: 'nueva', n1: 'nueva', rb: 'nueva', espera: true },
  { id: 'primera publicación, rollback con la config de N', n: 'actual', n1: 'nueva', rb: 'actual', espera: true },
  { id: 'primera publicación, rollback sin restaurar config', n: 'actual', n1: 'nueva', rb: 'nueva', espera: true },
  { id: 'riesgo: inmutable sin ruta de faltantes', n: 'sinRewrite', n1: 'sinRewrite', rb: 'sinRewrite', espera: false },
];
const importar = (page) => page.evaluate(async (u) => { try { await import(u); return 'ok'; } catch (e) { return 'error'; } }, `/assets/${CHUNK}`);
const indexDe = (page) => page.evaluate(() => document.querySelector('script[type=module][src*="/assets/index-"]')?.getAttribute('src'));
for (const s of SECUENCIAS) {
  const t = TIENDAS[0];
  const ctx = await perfil();
  deploy.cfg = CFG[s.n]; deploy.dist = DIST_N;
  const vieja = await ctx.newPage();
  await abrir(vieja, url(t));
  const idxN = await indexDe(vieja);
  deploy.cfg = CFG[s.n1]; deploy.dist = DIST_N1;
  let i = deploy.log.length;
  const enN1 = await importar(vieja);
  const resp = deploy.log.slice(i).find((x) => x.ruta === `/assets/${CHUNK}`);
  let p = await ctx.newPage(); await abrir(p, url(t));
  const idxN1 = await indexDe(p); await p.close();
  deploy.cfg = CFG[s.rb]; deploy.dist = DIST_N;
  i = deploy.log.length;
  p = await ctx.newPage(); await abrir(p, url(t));
  const idxRb = await indexDe(p);
  const enRb = await importar(p);
  const pedidoRb = deploy.log.slice(i).some((x) => x.ruta === `/assets/${CHUNK}`);
  const pintaRb = await pintada(p); await p.close();
  await vieja.close(); await ctx.close();
  const rollbackOk = enRb === 'ok' && idxRb === idxN && pintaRb.productos > 0;
  registrar(`T3/T4 ${s.id}`, rollbackOk === s.espera, {
    resumen: `chunk viejo en N+1: ${resp ? `${resp.status} ${resp.tipo} | ${resp.cc}` : '-'} · HTML nuevo en N+1: ${idxN1 !== idxN} · rollback: chunk ${enRb}${pedidoRb ? '' : ' (desde la caché, sin pedido)'}, tienda ${pintaRb.productos > 0 ? 'OK' : 'ROTA'}${s.espera ? '' : ' (se espera que falle)'}`,
  });
}

// ── T5 · recursos inexistentes ──────────────────────────────────────────────
deploy.cfg = CFG.nueva; deploy.dist = DIST_N1;
function pedir(host, ruta, ua = 'Mozilla/5.0') {
  return new Promise((ok, mal) => {
    const r = https.request({ host: '127.0.0.1', port: PUERTO, path: ruta, servername: host, headers: { host: `${host}:${PUERTO}`, 'user-agent': ua }, rejectUnauthorized: false }, (res) => {
      let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => ok({ status: res.statusCode, cc: res.headers['cache-control'], tipo: (res.headers['content-type'] || '').split(';')[0], b: b.slice(0, 20) }));
    });
    r.on('error', mal); r.end();
  });
}
const index1 = chunksN1.find((f) => /^index-.*\.js$/.test(f));
const CASOS = [
  ['/assets/noexiste-ZZZZ1234.js', 404, 'no-store'], ['/assets/noexiste-ZZZZ1234.css', 404, 'no-store'],
  ['/assets/sub/carpeta/x.png', 404, 'no-store'], ['/assets/', 404, 'no-store'], [`/assets/${CHUNK}`, 404, 'no-store'],
  [`/assets/${index1}`, 200, 'public, max-age=31536000, immutable'],
  ['/', 200, 'public, max-age=0, must-revalidate'], ['/productos', 200, 'public, max-age=0, must-revalidate'],
  [PRODUCTO, 200, 'public, max-age=0, must-revalidate'], ['/checkout', 200, 'public, max-age=0, must-revalidate'],
  ['/no-existe', 200, 'public, max-age=0, must-revalidate'], ['/favicon.svg', 200, 'public, max-age=0, must-revalidate'],
  ['/robots.txt', 200, 'public, max-age=0, must-revalidate'],
];
for (const t of TIENDAS) {
  for (const [ruta, st, cc] of CASOS) {
    const r = await pedir(t.host, ruta);
    const ok = r.status === st && r.cc === cc && (st !== 404 || r.tipo === 'text/plain');
    if (!ok || t === TIENDAS[0]) registrar(`T5 ${t.id} ${ruta.length > 40 ? ruta.slice(0, 40) + '…' : ruta}`, ok, { resumen: `${r.status} ${r.tipo} | ${r.cc}` });
    if (!ok) resultados.notas.push(`T5 ${t.id} ${ruta}: esperado ${st} ${cc}`);
  }
}
{ // un faltante pedido dos veces por el navegador vuelve a la red las dos veces (no se guarda)
  const ctx = await perfil(); const p = await ctx.newPage(); await abrir(p, url(TIENDAS[0]));
  const i = deploy.log.length;
  for (let k = 0; k < 2; k++) await p.evaluate(() => fetch('/assets/noexiste-ZZZZ1234.js').then((r) => r.status).catch(() => 0));
  const n = deploy.log.slice(i).filter((x) => x.ruta === '/assets/noexiste-ZZZZ1234.js').length;
  await ctx.close();
  registrar('T5 faltante pedido dos veces llega dos veces al servidor', n === 2, { resumen: `${n} pedidos` });
}

// ── T6 · precios, stock y promociones frescos con assets en caché ───────────
{
  deploy.cfg = CFG.nueva; deploy.dist = DIST_N1; supa.datos = 'v1';
  // Criterio: con los mismos datos, la tienda con assets en caché (perfil "caliente")
  // muestra EXACTAMENTE lo mismo que un navegador sin caché (perfil nuevo), y distinto
  // de lo que mostraba antes del cambio. No depende de cómo pinta cada dato.
  const t = TIENDAS[0];
  const fmt = (n) => n.toLocaleString('es-AR');
  async function foto(ctx, datos, ruta) {
    supa.datos = datos;
    const iA = deploy.log.length, iS = supa.log.length;
    const p = await ctx.newPage(); await abrir(p, url(t, ruta));
    if (ruta === PRODUCTO) await p.locator('label:has(input[type=radio])').first().waitFor({ timeout: 20000 }).catch(() => {});
    else { // la portada pinta las grillas a medida que se baja
      for (let y = 0; y < 30; y++) { await p.mouse.wheel(0, 900); await p.waitForTimeout(120); }
    }
    await p.waitForTimeout(1500);
    const f = await p.evaluate(() => ({
      texto: document.body.innerText.replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, 'hh:mm'), // contadores de promos
      // talles/colores: el agotado se marca con clases (tachado), no siempre con disabled
      talles: [...document.querySelectorAll('label:has(input[type=radio])')].map((l) => `${l.innerText.trim()}|${l.className}|${l.querySelector('input').disabled}|${l.getAttribute('aria-disabled') || ''}`).join(' · '),
      botones: [...document.querySelectorAll('button')].filter((b) => b.disabled).length,
    }));
    await p.close();
    return { ...f, assets: deAssets(iA).length, supa: supa.log.length - iS };
  }
  const caliente = await perfil();
  for (const ruta of [PRODUCTO, '/']) await foto(caliente, 'v1', ruta); // primera visita
  const CAMBIOS = [
    ['precio', 'precio +1111 en producto y variantes'],
    ['sinPromos', 'sin promociones ni descuentos por cantidad'],
    ['stock', 'stock 0 en todas las variantes'],
  ];
  for (const ruta of [PRODUCTO, '/']) {
    const base = await foto(caliente, 'v1', ruta);
    for (const [modo, desc] of CAMBIOS) {
      const enCache = await foto(caliente, modo, ruta);
      const fria = await perfil(); const sinCache = await foto(fria, modo, ruta); await fria.close();
      const igual = enCache.texto === sinCache.texto && enCache.talles === sinCache.talles && enCache.botones === sinCache.botones;
      const cambio = enCache.texto !== base.texto || enCache.talles !== base.talles || enCache.botones !== base.botones;
      const extra = modo === 'precio' && ruta === PRODUCTO ? ` · $${fmt(25000)} → $${fmt(25000 + SUMA)}: ${enCache.texto.includes(fmt(25000 + SUMA))}` : '';
      // La portada de esta tienda no muestra promociones en las tarjetas: ahí el cambio no
      // es visible y la igualdad no prueba nada (queda informado; la ficha sí lo prueba).
      const noVisibleEnVista = ruta === '/' && modo === 'sinPromos' && !cambio;
      registrar(`T6 ${ruta === PRODUCTO ? 'ficha' : 'inicio'} · ${desc}`, igual && (cambio || noVisibleEnVista) && enCache.assets === 0 && enCache.supa > 0, {
        resumen: `igual a un navegador sin caché: ${igual} · se ve el cambio: ${cambio ? 'sí' : noVisibleEnVista ? 'no comprobable en esta vista (la portada no muestra promos)' : 'NO'} · assets a la red ${enCache.assets} · pedidos a Supabase ${enCache.supa}${extra}`,
        talles: { antes: base.talles, despues: enCache.talles },
      });
    }
  }
  await caliente.close();
  supa.datos = 'v1';
}

// ── T7 · carrito y checkout (regresión), también a través de un deploy ──────
async function alCheckout(page) {
  await page.locator('label:has(input[type=radio])').first().waitFor({ timeout: 20000 });
  const talle = page.locator('label:has(input[type=radio]:not([disabled]))').filter({ hasText: /^\s*(M|L|S|XL|U|ÚNICO|\d{2})\s*$/i }).first();
  if (await talle.count()) await talle.click().catch(() => {});
  await page.locator('button').filter({ hasText: /agregar|añadir|sumar al carrito/i }).first().click({ timeout: 10000 });
  await page.getByRole('link', { name: /finalizar compra/i }).first().click({ timeout: 10000 });
  await page.locator('input[name="name"]').waitFor({ timeout: 30000 });
}
for (const nombreCfg of ['actual', 'nueva']) {
  for (const movil of [false, true]) {
    const t = TIENDAS[0];
    deploy.cfg = CFG[nombreCfg]; deploy.dist = DIST_N; supa.datos = 'v1';
    const ctx = await perfil({ movil });
    let p = await ctx.newPage();
    let ok1 = true, ok2 = true, ok3 = true, err = '';
    try { await abrir(p, url(t, PRODUCTO)); await alCheckout(p); } catch (e) { ok1 = false; err = String(e.message).split('\n')[0]; }
    await p.close();
    // deploy N+1 y vuelta: el carrito sigue (localStorage) y el checkout carga
    deploy.cfg = CFG[nombreCfg]; deploy.dist = DIST_N1;
    p = await ctx.newPage();
    try {
      await abrir(p, url(t, '/checkout'));
      await p.locator('input[name="name"]').waitFor({ timeout: 30000 });
    } catch (e) { ok2 = false; err ||= String(e.message).split('\n')[0]; }
    const carrito = await p.evaluate(() => Object.keys(localStorage).filter((k) => /cart|carrito/i.test(k)).map((k) => localStorage.getItem(k)?.length ?? 0));
    await p.close();
    // visita repetida (assets en caché): otro producto al carrito y checkout
    p = await ctx.newPage();
    const i = deploy.log.length;
    try { await abrir(p, url(t, PRODUCTO)); await alCheckout(p); } catch (e) { ok3 = false; err ||= String(e.message).split('\n')[0]; }
    const red = deAssets(i).filter((x) => x.status === 200).length;
    await p.close();
    const errores = ctx.erroresPagina.slice();
    await ctx.close();
    registrar(`T7 carrito y checkout ${nombreCfg} ${movil ? 'móvil' : 'escritorio'}`, ok1 && ok2 && ok3 && errores.length === 0, {
      resumen: `N: ${ok1 ? 'OK' : 'falla'} · tras deploy N+1 (/checkout): ${ok2 ? 'OK' : 'falla'} · repetida: ${ok3 ? 'OK' : 'falla'} (assets descargados ${red}) · carrito guardado ${carrito.join('/') || 'no'}${err ? ' · ' + err : ''}`,
      errores,
    });
  }
}

await browser.close();
for (const s of servidores) s.close();
const fallas = resultados.pruebas.filter((x) => !x.ok);
resultados.resumen = { total: resultados.pruebas.length, ok: resultados.pruebas.length - fallas.length, fallas: fallas.map((x) => x.nombre) };
fs.writeFileSync(path.join(OUT, 'cache-e2e.json'), JSON.stringify(resultados, null, 2));
console.log(`\n${resultados.resumen.ok}/${resultados.resumen.total} OK`);
for (const n of resultados.notas) console.log('nota:', n);
process.exit(fallas.length ? 1 : 0);
