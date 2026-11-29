// CLARITY-1C · rendimiento de carga con el script REAL de Clarity y la caché
// efectiva del navegador (sin interceptar pedidos; el navegador confía en el
// certificado del laboratorio, así guarda en caché como en producción).
//
// Variantes (mismo servidor de laboratorio, /assets inmutables como en el PR
// de caché):
//   A  origin/main, sin Clarity                       (<dists>/lab-A)
//   R  esta rama, visitante que RECHAZÓ (sin script)  (<dists>/lab-real)
//   C  esta rama, visitante que ACEPTÓ (script real)  (<dists>/lab-real)
// Dispositivos: escritorio (sin limitar) y móvil (Pixel 7, CPU x4).
// Visitas: primera (perfil nuevo) y repetida (mismo perfil, pestaña nueva).
// Métricas por visita a la ficha: LCP (o FCP si headless no emite LCP), CLS,
// TBT (tareas largas desde el FCP hasta 8 s), bloqueo total, INP aproximado
// (talle + agregar, después de que Clarity ya cargó).
//
// Uso: node scripts/clarity-e2e/perf-real.mjs <dists> <dir HAR> <dir cert> <salida> [corridas]
import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices, servir, abrir, agregarAlCarrito } from './comun.mjs';
import { indiceHar, simuladorSupabase, reglasHosts, huellaCertificado } from './laboratorio.mjs';

const [DISTS, HARDIR, CERTDIR, OUT, N = '8'] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const V = [
  { id: 'A', dist: 'lab-A', port: 8441, consent: null },
  { id: 'R', dist: 'lab-real', port: 8443, consent: 'denied' },
  { id: 'C', dist: 'lab-real', port: 8443, consent: 'granted' },
  // CLARITY-1C.3: sin elección, con el aviso de privacidad visible (Clarity no carga).
  { id: 'V', dist: 'lab-real', port: 8443, consent: null },
];
const servidores = [
  await servir(path.join(DISTS, 'lab-A'), 8441, cert, 'inmutable'),
  await servir(path.join(DISTS, 'lab-real'), 8443, cert, 'inmutable'),
  await simuladorSupabase(8460, cert, indiceHar(HARDIR), []),
];
const producto = fs.readFileSync(path.join(HARDIR, 'rsw-producto.txt'), 'utf8').trim();
const browser = await chromium.launch({ args: [`--host-resolver-rules=${reglasHosts()}`, `--ignore-certificate-errors-spki-list=${huellaCertificado(CERTDIR)}`] });

const OBS = () => {
  window.__m = { lcp: 0, lcpN: 0, cls: 0, lt: [], ev: [] };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__m.lcpN++; window.__m.lcp = Math.max(window.__m.lcp, e.startTime); } }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__m.ev.push(e.duration); }).observe({ type: 'event', buffered: true, durationThreshold: 16 });
};

async function visita(ctx, v, movil, conInteraccion) {
  const page = await ctx.newPage();
  if (movil) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); }
  // Una pestaña que no está al frente no emite LCP ni FCP: sin esto, la visita repetida
  // de escritorio a veces quedaba sin medición y contaba como 0 ms.
  await page.bringToFront();
  await abrir(page, `https://www.rosariosportwear.com:${v.port}${producto}`);
  await page.waitForTimeout(8000); // carga diferida de Clarity (load + ocio, tope 3 s) y sus primeros envíos
  const m = await page.evaluate(() => {
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0;
    const lt = window.__m.lt;
    return {
      // Sin LCP ni FCP no hay medición: null (queda fuera de la mediana), nunca 0.
      lcp: window.__m.lcpN ? window.__m.lcp : (fcp || null), lcpReal: window.__m.lcpN > 0, fcp, cls: window.__m.cls,
      tbt: lt.filter(([s]) => s >= fcp && s <= 8000).reduce((a, [, d]) => a + Math.max(0, d - 50), 0),
      bloqueo: lt.reduce((a, [, d]) => a + Math.max(0, d - 50), 0),
      clarity: !!document.querySelector('script[src*="scripts.clarity.ms"]'),
    };
  });
  if (conInteraccion) {
    await page.evaluate(() => { window.__m.ev = []; });
    await agregarAlCarrito(page);
    await page.waitForTimeout(1500);
    m.inp = await page.evaluate(() => Math.max(0, ...window.__m.ev));
  }
  await page.close();
  return m;
}

const datos = {};
const fallos = [];
for (let i = 0; i < Number(N); i++) {
  for (const movil of [false, true]) {
    for (const v of V) {
      const k = `${v.id}|${movil ? 'movil' : 'escritorio'}`;
      try {
        const ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'es-AR', ...(movil ? devices['Pixel 7'] : { viewport: { width: 1366, height: 900 } }) });
        await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
        await ctx.addInitScript(() => { try { localStorage.setItem('procurva_nl_popup:71ee0d15-57c6-4f9d-9f3e-0585e2479d71', 'subscribed'); } catch {} });
        if (v.consent) await ctx.addInitScript((e) => { try { localStorage.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e, ts: Date.now() } } })); } catch {} }, v.consent);
        await ctx.addInitScript(OBS);
        const primera = await visita(ctx, v, movil, true);
        const repetida = await visita(ctx, v, movil, true);
        await ctx.close();
        (datos[k] ||= []).push({ primera, repetida });
      } catch (e) { fallos.push({ k, corrida: i + 1, error: String(e?.message || e).split('\n')[0] }); }
    }
  }
  console.log(`corrida ${i + 1}/${N}`);
}
await browser.close();
for (const s of servidores) s.close();

const q = (arr, p) => { const a = arr.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * (a.length - 1) + 0.5))] : NaN; };
const r1 = (x) => Math.round(x * 1000) / 1000;
const tabla = [];
for (const disp of ['escritorio', 'movil']) for (const vis of ['primera', 'repetida']) for (const met of ['lcp', 'cls', 'tbt', 'bloqueo', 'inp']) {
  const val = (id) => (datos[`${id}|${disp}`] || []).map((d) => d[vis][met]);
  const fila = { disp, visita: vis, metrica: met };
  for (const id of ['A', 'R', 'C', 'V']) fila[`${id} med`] = met === 'cls' ? r1(q(val(id), 0.5)) : Math.round(q(val(id), 0.5));
  for (const id of ['R', 'C', 'V']) {
    fila[`${id}-A med`] = met === 'cls' ? r1(q(val(id), 0.5) - q(val('A'), 0.5)) : Math.round(q(val(id), 0.5) - q(val('A'), 0.5));
    fila[`${id}-A p75`] = met === 'cls' ? r1(q(val(id), 0.75) - q(val('A'), 0.75)) : Math.round(q(val(id), 0.75) - q(val('A'), 0.75));
  }
  tabla.push(fila);
}
console.table(tabla);
const lcpReal = Object.values(datos).flat().some((d) => d.primera.lcpReal);
// Cobertura: cuántas visitas de cada variante tienen LCP medido. Con menos de la mitad,
// la comparación de esa fila no vale (vigilancia lo toma como medición inválida).
const cobertura = {};
for (const [k, arr] of Object.entries(datos)) for (const vis of ['primera', 'repetida']) cobertura[`${k}|${vis}`] = { medidas: arr.filter((d) => Number.isFinite(d[vis].lcp)).length, total: arr.length };
const coberturaInsuficiente = Object.entries(cobertura).filter(([, c]) => c.medidas * 2 < c.total).map(([k, c]) => `${k} ${c.medidas}/${c.total}`);
const clarityCargo = (datos['C|escritorio'] || []).every((d) => d.primera.clarity);
fs.writeFileSync(path.join(OUT, 'perf-real.json'), JSON.stringify({ fecha: new Date().toISOString(), corridas: Number(N), lcpReal, clarityCargo, cobertura, coberturaInsuficiente, tabla, fallos, datos }, null, 2));
console.log(`LCP real emitido: ${lcpReal} · Clarity cargó en C: ${clarityCargo} · fallos: ${fallos.length} · cobertura insuficiente: ${coberturaInsuficiente.join(', ') || 'ninguna'}`);
