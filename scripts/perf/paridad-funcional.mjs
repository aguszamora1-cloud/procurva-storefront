// STOREFRONT-PERF-01 · Paridad funcional A (main) contra B (rama) sobre las tiendas reales.
//
// Sin freno de red ni CPU (esto no mide velocidad: compara comportamiento). Para cada página:
//  - texto visible completo de la página una vez destapada (tiene que ser idéntico);
//  - qué lecturas hace a Supabase (función/tabla y cuántas veces) y cuántas veces pide la tienda;
//  - errores de consola, de página y respuestas HTTP >= 400;
//  - navegación interna: desde la página, clic en el primer producto y lo mismo en la ficha;
//  - una tienda inexistente (tiene que dar «no encontrada» igual en los dos).
// Mismos cortes de medición y escrituras que ab-vivo.mjs.
//
// Uso: PLAYWRIGHT_DIR=... node scripts/perf/paridad-funcional.mjs --dist-a <dir> --dist-b <dir> --tls <dir> --salida <dir> <url>...
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import http2 from 'node:http2';
import zlib from 'node:zlib';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const DIST = { A: opt('--dist-a', ''), B: opt('--dist-b', '') };
const TLS = opt('--tls', '');
const SALIDA = opt('--salida', 'perf-paridad');
const INEXISTENTE = 'perf-inexistente-0000.procurva.app';
const urls = [...args, `https://${INEXISTENTE}/`];
const req = createRequire(path.join(process.env.PLAYWRIGHT_DIR || process.cwd(), 'package.json'));
const { chromium } = req('playwright');

const BLOQUEO = [
  /\/functions\/v1\//, /\/rest\/v1\/rpc\/(create_catalog_order|leg_preferencia_registrar|leg_solicitud_crear|leg_baja_aplicar)/,
  /\/rest\/v1\/storefront_events/, /facebook\.(net|com)/, /googletagmanager\.com/, /google-analytics\.com/,
  /doubleclick\.net/, /googleadservices/, /clarity\.ms/, /tiktok\.com/, /maps\.googleapis\.com\/\$rpc\//,
];

function servidor(dist, ip) {
  const archivos = new Map();
  const recorrer = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) recorrer(p); else archivos.set('/' + path.relative(dist, p).split(path.sep).join('/'), fs.readFileSync(p)); } };
  recorrer(dist);
  const tipo = (r) => ({ '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' })[path.extname(r)] || 'application/octet-stream';
  const s = http2.createSecureServer({ key: fs.readFileSync(path.join(TLS, 'local-perf.key')), cert: fs.readFileSync(path.join(TLS, 'local-perf.crt')), allowHTTP1: true }, async (rq, rs) => {
    const host = rq.headers[':authority'] || rq.headers.host;
    const ruta = decodeURIComponent((rq.url || '/').split('?')[0]);
    if (ruta.startsWith('/api/') || ruta === '/favicon.ico') {
      if (rq.method !== 'GET' || host === INEXISTENTE) { rs.writeHead(404); rs.end(); return; }
      const r = await fetch(`https://${host}${rq.url}`, { redirect: 'manual' }).catch(() => null);
      if (!r) { rs.writeHead(502); rs.end(); return; }
      rs.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/octet-stream' });
      rs.end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    let r = ruta;
    if (!archivos.has(r) && !path.extname(r)) r = '/index.html';
    if (!archivos.has(r)) { rs.writeHead(404); rs.end(); return; }
    rs.writeHead(200, { 'content-type': tipo(r) });
    rs.end(archivos.get(r));
  });
  return new Promise((ok) => s.listen(443, ip, () => ok(s)));
}

const destapada = () => {
  const root = document.getElementById('root');
  return !!root?.firstElementChild && !root.querySelector('div.min-h-screen.bg-white > div.h-14.border-b.border-neutral-200');
};

async function visitar(brazo, url) {
  const ip = brazo === 'A' ? '127.0.0.2' : '127.0.0.3';
  const hosts = [...new Set(urls.map((u) => new URL(u).hostname))];
  const browser = await chromium.launch({ args: ['--disable-quic', '--ignore-certificate-errors', `--host-resolver-rules=${hosts.map((h) => `MAP ${h} ${ip}`).join(', ')}`] });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block', ignoreHTTPSErrors: true });
  const lecturas = {};
  const errores = [];
  let fugas = 0;
  await ctx.route('**/*', (route) => {
    const q = route.request();
    if (BLOQUEO.some((re) => re.test(q.url()))) return route.abort('blockedbyclient');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(q.method()) && !/supabase\.co\/rest\/v1\/rpc\//.test(q.url())) return route.abort('blockedbyclient');
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('request', (q) => {
    const m = q.url().match(/supabase\.co\/rest\/v1\/(rpc\/)?([a-z_0-9]+)/);
    if (m && q.method() !== 'OPTIONS') { const k = `${q.method()} ${m[1] || ''}${m[2]}`; lecturas[k] = (lecturas[k] || 0) + 1; }
  });
  page.on('requestfinished', (q) => { if (BLOQUEO.some((re) => re.test(q.url()))) fugas++; });
  page.on('console', (c) => { if (c.type() === 'error' && !/ERR_BLOCKED_BY_CLIENT/.test(c.text())) errores.push(c.text().slice(0, 160)); });
  page.on('pageerror', (e) => errores.push('pageerror: ' + String(e.message).slice(0, 160)));
  page.on('response', (s) => { if (s.status() >= 400 && !/favicon/.test(s.url())) errores.push(`${s.status()} ${s.url().split('?')[0].slice(-80)}`); });

  const leer = async () => {
    await page.waitForFunction(destapada, null, { timeout: 20000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    return page.evaluate(() => ({ ruta: location.pathname, titulo: document.title, texto: document.body.innerText.replace(/\s+/g, ' ').trim() }));
  };
  const pasos = [];
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  pasos.push({ paso: 'entrada', ...(await leer()) });
  // Lo que aparece con demora (popup de newsletter, avisos): segunda lectura a los 15 s.
  await page.waitForTimeout(Math.max(0, 15000 - (await page.evaluate(() => performance.now()))));
  pasos.push({ paso: 'a los 15 s', ...(await page.evaluate(() => ({ ruta: location.pathname, titulo: document.title, texto: document.body.innerText.replace(/\s+/g, ' ').trim() }))) });
  await page.screenshot({ path: path.join(SALIDA, `${brazo}_${new URL(url).hostname}_${pasos.length}.png`), fullPage: false });
  // Cerrar un popup abierto para que no tape el clic de navegación.
  await page.keyboard.press('Escape').catch(() => {});
  await page.locator('[aria-label="Cerrar"], button:has-text("×")').first().click({ timeout: 1000 }).catch(() => {});
  // Navegación interna: primer producto de la página (si hay).
  const link = page.locator('a[href*="/producto/"]').first();
  if (await link.count()) {
    const destino = await link.getAttribute('href');
    const t0 = Date.now();
    await link.evaluate((a) => a.click());
    await page.waitForURL((u) => u.pathname.includes('/producto/'), { timeout: 15000 }).catch(() => {});
    // Hasta que la ficha se VE: un h1 visible (RouteGate deja el contenido en invisible mientras retiene).
    await page.waitForFunction(() => [...document.querySelectorAll('h1')].some((h) => h.innerText.trim() && getComputedStyle(h).visibility !== 'hidden' && h.getBoundingClientRect().height > 0), null, { timeout: 15000 }).catch(() => {});
    const msFicha = Date.now() - t0;
    pasos.push({ paso: `clic ${destino}`, msFicha, ...(await leer()) });
  }
  await ctx.close();
  await browser.close();
  return { pasos, lecturas, errores, fugas };
}

fs.mkdirSync(SALIDA, { recursive: true });
const servidores = [await servidor(DIST.A, '127.0.0.2'), await servidor(DIST.B, '127.0.0.3')];
const informe = [];
let fugas = 0;
try {
  for (const url of urls) {
    const a = await visitar('A', url);
    const b = await visitar('B', url);
    fugas += a.fugas + b.fugas;
    const pasos = a.pasos.map((p, i) => {
      const q = b.pasos[i];
      const igual = q && p.texto === q.texto && p.ruta === q.ruta && p.titulo === q.titulo;
      let detalle = null;
      if (!igual && q) {
        const wa = p.texto.split(' '), wb = q.texto.split(' ');
        let k = 0; while (k < wa.length && wa[k] === wb[k]) k++;
        detalle = { desde: k, A: wa.slice(k, k + 25).join(' '), B: wb.slice(k, k + 25).join(' ') };
      }
      return { paso: p.paso, msFicha: p.msFicha != null ? `${p.msFicha} / ${q?.msFicha}` : undefined, ruta: p.ruta, titulo: p.titulo, caracteres: p.texto.length, textoIgual: !!igual, detalle };
    });
    const claves = [...new Set([...Object.keys(a.lecturas), ...Object.keys(b.lecturas)])].sort();
    const lecturas = Object.fromEntries(claves.map((k) => [k, `${a.lecturas[k] || 0} / ${b.lecturas[k] || 0}`]));
    const difLecturas = claves.filter((k) => (a.lecturas[k] || 0) !== (b.lecturas[k] || 0));
    const fila = { url, pasos, lecturasAvsB: lecturas, lecturasDistintas: difLecturas, erroresA: a.errores, erroresB: b.errores };
    informe.push(fila);
    console.log(`\n${url}`);
    for (const p of pasos) console.log(`  ${p.paso}${p.msFicha ? ` (se ve en A/B: ${p.msFicha} ms)` : ""} → ${p.ruta} «${p.titulo}» ${p.caracteres} car. texto igual: ${p.textoIgual}${p.detalle ? ' ' + JSON.stringify(p.detalle) : ''}`);
    console.log(`  lecturas distintas: ${difLecturas.length ? difLecturas.map((k) => `${k} ${lecturas[k]}`).join(', ') : 'ninguna'}`);
    console.log(`  errores A: ${a.errores.length} · B: ${b.errores.length}`);
  }
} finally {
  for (const s of servidores) s.close();
}
fs.writeFileSync(path.join(SALIDA, 'paridad.json'), JSON.stringify(informe, null, 2));
if (fugas) { console.error(`FALLA: ${fugas} peticiones de medición salieron.`); process.exit(1); }
