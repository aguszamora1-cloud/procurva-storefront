// CLARITY-1A · rendimiento de laboratorio (CLARITY-0.1 §7).
//
// Variantes: A = origin/main · B = rama apagada · C = rama con consentimiento y
// el DOBLE de Clarity (mide nuestro código, NO el script real de Microsoft, que
// necesita el proyecto de laboratorio). Móvil emulado, CPU x4, 10 corridas.
// V (CLARITY-1C.3) = la rama del piloto SIN elección: el aviso de privacidad visible.
// Uso: node scripts/clarity-e2e/perf.mjs <dir dists> <dir HAR> <dir cert> <dir salida> [corridas] [--variantes=A,B,C,V]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium, devices, servir, cargarHars, contexto, abrir, agregarAlCarrito } from './comun.mjs';

const [DISTS, HARDIR, CERTDIR, OUT, N = '10'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const VARIANTES = (process.argv.find((a) => a.startsWith('--variantes=')) || '--variantes=A,B,C').split('=')[1].split(',');
const CORRIDAS = Number(N);
fs.mkdirSync(OUT, { recursive: true });
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const PUERTOS = { A: 8441, B: 8442, C: 8443 };
const servidores = [];
for (const [v, p] of Object.entries(PUERTOS)) servidores.push(await servir(path.join(DISTS, `dist-${v}`), p, cert));
const hars = cargarHars(HARDIR);
const producto = fs.readFileSync(path.join(HARDIR, 'rsw-producto.txt'), 'utf8').trim();
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP www.rosariosportwear.com 127.0.0.1'] });

const OBS = () => {
  window.__m = { lcp: 0, lcpN: 0, lcpEl: '', cls: 0, lt: [], ev: [] };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__m.lcpN += 1; window.__m.lcp = Math.max(window.__m.lcp, e.startTime); window.__m.lcpEl = (e.element?.tagName || '') + (e.element?.closest?.('.pcp') ? ' [aviso]' : ''); } }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__m.ev.push(e.duration); }).observe({ type: 'event', buffered: true, durationThreshold: 16 });
};

async function medir(v) {
  const { ctx } = await contexto(browser, { hars, consentimiento: v === 'C' ? 'granted' : null, device: devices['Pixel 7'] });
  await ctx.addInitScript(OBS);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const fila = {};
  for (const [nombre, ruta] of [['home', '/'], ['ficha', producto]]) {
    await abrir(page, `https://www.rosariosportwear.com:${PUERTOS[v === 'V' ? 'C' : v]}${ruta}`);
    await page.waitForTimeout(5000); // incluye la carga diferida de Clarity
    const m = await page.evaluate(() => {
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0;
      const tbt = window.__m.lt.filter(([s]) => s >= fcp).reduce((a, [, d]) => a + Math.max(0, d - 50), 0);
      const bloqueoTotal = window.__m.lt.reduce((a, [, d]) => a + Math.max(0, d - 50), 0);
      return { lcp: window.__m.lcp, lcpN: window.__m.lcpN, lcpEl: window.__m.lcpEl, fcp, cls: window.__m.cls, tbt, bloqueoTotal };
    });
    fila[nombre] = m;
  }
  // Interacciones en la ficha: talle + agregar (abre el carrito lateral).
  await page.evaluate(() => { window.__m.ev = []; });
  await agregarAlCarrito(page);
  await page.waitForTimeout(1200);
  fila.inp = await page.evaluate(() => Math.max(0, ...window.__m.ev));
  // Camino al checkout: clic en "Finalizar compra" hasta ver el formulario.
  const t0 = Date.now();
  await page.getByRole('link', { name: /finalizar compra/i }).first().click();
  await page.locator('input[name="name"]').waitFor({ timeout: 30000 });
  fila.checkoutMs = Date.now() - t0;
  await ctx.close();
  return fila;
}

const datos = Object.fromEntries(VARIANTES.map((v) => [v, []]));
for (let i = 0; i < CORRIDAS; i++) {
  for (const v of VARIANTES) datos[v].push(await medir(v)); // intercaladas: el ruido afecta a todas por igual
  console.log(`corrida ${i + 1}/${CORRIDAS}`);
}
await browser.close();
for (const s of servidores) s.close();

const q = (arr, p) => { const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * (a.length - 1) + 0.5))]; };
const met = { 'LCP home': (f) => f.home.lcp, 'LCP ficha': (f) => f.ficha.lcp, 'CLS home': (f) => f.home.cls, 'CLS ficha': (f) => f.ficha.cls, 'TBT home': (f) => f.home.tbt, 'TBT ficha': (f) => f.ficha.tbt, 'Bloqueo total home (desde la carga)': (f) => f.home.bloqueoTotal, 'Bloqueo total ficha (desde la carga)': (f) => f.ficha.bloqueoTotal, 'FCP home': (f) => f.home.fcp, 'FCP ficha': (f) => f.ficha.fcp, 'INP ficha (talle+agregar)': (f) => f.inp, 'Camino al checkout (ms)': (f) => f.checkoutMs };
const tabla = {};
for (const [nombre, fn] of Object.entries(met)) {
  const a = datos.A.map(fn);
  const fila = { A_mediana: q(a, 0.5) };
  for (const v of VARIANTES.filter((x) => x !== 'A')) {
    const d = datos[v].map(fn);
    Object.assign(fila, { [`${v}_mediana`]: q(d, 0.5), [`${v}-A mediana`]: q(d, 0.5) - q(a, 0.5), [`${v}-A p75`]: q(d, 0.75) - q(a, 0.75) });
  }
  tabla[nombre] = fila;
}
// Peso: JS del bundle propio (gzip), A vs B.
const pesoJs = (d) => fs.readdirSync(path.join(d, 'assets')).filter((f) => f.endsWith('.js')).reduce((s, f) => s + zlib.gzipSync(fs.readFileSync(path.join(d, 'assets', f))).length, 0);
const peso = { A: pesoJs(path.join(DISTS, 'dist-A')), B: pesoJs(path.join(DISTS, 'dist-B')) };
const lcpEls = Object.fromEntries(VARIANTES.filter((v) => v !== 'A').map((v) => [v, [...new Set(datos[v].flatMap((f) => [f.home.lcpEl, f.ficha.lcpEl]))]]));
fs.writeFileSync(path.join(OUT, 'resultado-perf.json'), JSON.stringify({ corridas: CORRIDAS, tabla, pesoGzipBytes: { ...peso, delta: peso.B - peso.A }, elementosLCP_C: lcpEls, crudo: datos }, null, 2));
console.table(tabla);
console.log('peso gzip', peso, 'delta', peso.B - peso.A, 'LCP C:', lcpEls);
