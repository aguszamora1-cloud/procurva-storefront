// CLARITY-1B · desglose del camino al checkout (clic en "Finalizar compra" →
// formulario visible).
//
// Variantes (cada una con su servidor):
//   A        origin/main, SPA (referencia)
//   C1A      CLARITY-1A: carga completa, sin optimizar          (caché como producción)
//   C1B      CLARITY-1B: carga completa + precarga del checkout  (caché como producción)
//   C1B-inm  C1B + /assets inmutables (vercel.json)
// Dispositivos: escritorio (sin limitación, Supabase a 40 ms) y móvil (Pixel 7,
// CPU x4, 4G lenta, Supabase a 150 ms). Caché fría (primera vez en el contexto)
// y caliente (segunda vez, mismo contexto).
// SIN interceptar pedidos (Playwright apaga la caché HTTP si hay rutas): todo va
// por laboratorio.mjs. Builds con VITE_SUPABASE_URL=https://supabase.lab.test:8460
// en <dists>/lab-A, lab-C1A, lab-C1B.
// Uso: node scripts/clarity-e2e/perf-checkout.mjs <dists> <HAR> <cert> <salida> [corridas]
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { chromium, devices, servir, abrir, agregarAlCarrito } from './comun.mjs';
import { indiceHar, simuladorSupabase, reglasHosts, huellaCertificado } from './laboratorio.mjs';

const [DISTS, HARDIR, CERTDIR, OUT, N = '6'] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const VARIANTES = [
  { id: 'A', dist: 'lab-A', modo: 'vercel', port: 8441, consent: null },
  { id: 'C1A', dist: 'lab-C1A', modo: 'vercel', port: 8451, consent: 'granted' },
  { id: 'C1B', dist: 'lab-C1B', modo: 'vercel', port: 8443, consent: 'granted' },
  { id: 'C1B-inm', dist: 'lab-C1B', modo: 'inmutable', port: 8453, consent: 'granted' },
];
const servidores = [];
for (const v of VARIANTES) servidores.push(await servir(path.join(DISTS, v.dist), v.port, cert, v.modo));
const logSupa = [];
servidores.push(await simuladorSupabase(8460, cert, indiceHar(HARDIR), logSupa));
// Doble de Clarity en el 443 local (www.clarity.ms mapeado a 127.0.0.1).
const DOBLE = 'window.__dobleClarity=true;';
if (!process.env.CLARITY_REAL) servidores.push(await new Promise((ok) => {
  const s = https.createServer({ key: fs.readFileSync(cert.key), cert: fs.readFileSync(cert.crt) }, (req, res) => {
    if (req.url.startsWith('/tag/')) { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-cache' }); return res.end(DOBLE); }
    res.writeHead(204); res.end();
  });
  s.on('error', () => ok({ close() {} }));
  s.listen(443, '127.0.0.1', () => ok(s));
}));
const producto = fs.readFileSync(path.join(HARDIR, 'rsw-producto.txt'), 'utf8').trim();
const browser = await chromium.launch({ args: [`--host-resolver-rules=${reglasHosts({ dobleClarity: !process.env.CLARITY_REAL })}`, `--ignore-certificate-errors-spki-list=${huellaCertificado(CERTDIR)}`] });

const MARCA = () => {
  const marcar = () => {
    if (!window.__formT && document.querySelector('input[name="name"]')) window.__formT = performance.now();
  };
  new MutationObserver(marcar).observe(document, { childList: true, subtree: true });
};

async function unaVez(page, v, url) {
  await abrir(page, url);
  await page.waitForTimeout(4500); // carga diferida de Clarity
  await agregarAlCarrito(page);
  await page.waitForTimeout(2500); // tiempo de una persona antes de "Finalizar compra" (la precarga corre en ocio)
  await page.evaluate(() => { window.__formT = 0; });
  const docAntes = await page.evaluate(() => performance.timeOrigin);
  const nSupa = logSupa.length;
  const clic = Date.now();
  await page.getByRole('link', { name: /finalizar compra/i }).first().click();
  await page.locator('input[name="name"]').waitFor({ timeout: 40000 });
  await page.waitForFunction(() => window.__formT > 0, null, { timeout: 5000 }).catch(() => {});
  const d = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    const js = performance.getEntriesByType('resource').filter((r) => /\.js(\?|$)/.test(r.name));
    return {
      timeOrigin: performance.timeOrigin,
      formT: window.__formT,
      htmlFin: n ? n.responseEnd : null,
      dcl: n ? n.domContentLoadedEventEnd : null,
      js: js.map((r) => ({ nombre: r.name.split('/').pop(), inicio: r.startTime, fin: r.responseEnd, bytes: r.transferSize, estado: r.responseStatus ?? null })),
    };
  });
  const completa = d.timeOrigin !== docAntes;
  const base = completa ? d.timeOrigin : docAntes;
  const supa = logSupa.slice(nSupa).filter((s) => s.tipo !== 'track').map((s) => ({ ms: s.t - clic, url: s.url, falta: s.tipo === 'faltante' }));
  const jsDespues = completa ? d.js : d.js.filter((r) => base + r.inicio >= clic - 5);
  return {
    total: base + d.formT - clic,
    completa,
    navegacion: completa ? d.timeOrigin - clic : 0, // descarga del documento viejo + inicio
    html: completa ? d.htmlFin : 0,
    jsFin: jsDespues.length ? Math.max(...jsDespues.map((r) => r.fin)) + (base - clic) : 0,
    jsPedidos: jsDespues.length,
    jsBytes: jsDespues.reduce((a, r) => a + (r.bytes || 0), 0),
    jsCacheados: jsDespues.filter((r) => r.bytes === 0).length,
    supabase: supa.length,
    supabaseFin: supa.length ? Math.max(...supa.map((s) => s.ms)) : 0,
    supabaseLista: supa.map((s) => s.url),
    faltantes: supa.filter((s) => s.falta).length,
  };
}

async function correr(v, disp) {
  const movil = disp === 'movil';
  const ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'es-AR', ...(movil ? devices['Pixel 7'] : { viewport: { width: 1366, height: 900 } }) });
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  await ctx.addInitScript(() => { try { localStorage.setItem('procurva_nl_popup:71ee0d15-57c6-4f9d-9f3e-0585e2479d71', 'subscribed'); } catch {} });
  if (v.consent) await ctx.addInitScript((e) => { try { if (!localStorage.getItem('pc_consent')) localStorage.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e, aviso: 3, ts: Date.now() } } })); } catch {} }, v.consent);
  await ctx.addInitScript(MARCA);
  const page = await ctx.newPage();
  // Red: escritorio 40 ms y ~10 MB/s; móvil 4G lenta 150 ms y 200 KB/s + CPU x4.
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', movil
    ? { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 93_750 }
    : { offline: false, latency: 40, downloadThroughput: 10_000_000, uploadThroughput: 5_000_000 });
  if (movil) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const url = `https://www.rosariosportwear.com:${v.port}${producto}`;
  const fria = await unaVez(page, v, url);
  const caliente = await unaVez(page, v, url);
  await ctx.close();
  return { fria, caliente };
}

const datos = {};
const fallos = [];
for (let i = 0; i < Number(N); i++) {
  for (const disp of ['escritorio', 'movil']) {
    for (const v of VARIANTES) {
      const k = `${v.id}|${disp}`;
      let r = null;
      for (let intento = 1; intento <= 2 && !r; intento++) {
        try { r = await correr(v, disp); } catch (e) { fallos.push({ k, corrida: i + 1, intento, error: String(e?.message || e).split(String.fromCharCode(10))[0] }); }
      }
      if (r) (datos[k] ||= []).push(r);
    }
  }
  console.log(`corrida ${i + 1}/${N}`);
}
await browser.close();
for (const s of servidores) s.close();

const q = (arr, p) => { const a = [...arr].sort((x, y) => x - y); return Math.round(a[Math.min(a.length - 1, Math.floor(p * (a.length - 1) + 0.5))]); };
const tabla = [];
for (const disp of ['escritorio', 'movil']) {
  for (const cache of ['fria', 'caliente']) {
    const ref = datos[`A|${disp}`].map((r) => r[cache].total);
    for (const v of VARIANTES) {
      const filas = datos[`${v.id}|${disp}`].map((r) => r[cache]);
      const tot = filas.map((f) => f.total);
      tabla.push({
        disp, cache, variante: v.id,
        mediana: q(tot, 0.5), p75: q(tot, 0.75), p90: q(tot, 0.9),
        'Δ med vs A': q(tot, 0.5) - q(ref, 0.5), 'Δ p75 vs A': q(tot, 0.75) - q(ref, 0.75),
        nav: q(filas.map((f) => f.navegacion), 0.5), html: q(filas.map((f) => f.html), 0.5),
        jsFin: q(filas.map((f) => f.jsFin), 0.5), supaFin: q(filas.map((f) => f.supabaseFin), 0.5),
        js: q(filas.map((f) => f.jsPedidos), 0.5), jsCache: q(filas.map((f) => f.jsCacheados), 0.5),
        kbJS: Math.round(q(filas.map((f) => f.jsBytes), 0.5) / 1024), supa: q(filas.map((f) => f.supabase), 0.5),
      });
    }
  }
}
// Consultas a Supabase del documento del checkout: SPA (A) vs carga completa (C1B).
const lista = (k) => datos[k][0].fria.supabaseLista;
const conteo = (arr) => arr.reduce((m, u) => ((m[u] = (m[u] || 0) + 1), m), {});
fs.writeFileSync(path.join(OUT, 'resultado-checkout.json'), JSON.stringify({ corridas: Number(N), fallos, tabla, consultas: { 'A escritorio (SPA)': conteo(lista('A|escritorio')), 'C1B escritorio (carga completa)': conteo(lista('C1B|escritorio')) }, crudo: datos }, null, 2));
console.table(tabla);
console.log(JSON.stringify({ A: conteo(lista('A|escritorio')), C1B: conteo(lista('C1B|escritorio')) }, null, 1));
