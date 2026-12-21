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
  // Tienda SIN Clarity habilitado (otra empresa, fuera de la lista del build), con el
  // visitante que aceptó: O (esta rama) contra AO (origin/main), en el mismo host.
  // Verifica que el costo quede sólo en las tiendas con Clarity habilitado.
  { id: 'AO', dist: 'lab-A', port: 8441, consent: 'granted', otra: true },
  { id: 'O', dist: 'lab-real', port: 8443, consent: 'granted', otra: true },
];
const HOST_PILOTO = 'www.rosariosportwear.com';
const HOST_OTRA = 'indumentaria-vr.procurva.app';
const servidores = [
  await servir(path.join(DISTS, 'lab-A'), 8441, cert, 'inmutable'),
  await servir(path.join(DISTS, 'lab-real'), 8443, cert, 'inmutable'),
  await simuladorSupabase(8460, cert, indiceHar(HARDIR), []),
];
const producto = fs.readFileSync(path.join(HARDIR, 'rsw-producto.txt'), 'utf8').trim();
const archivoOtra = path.join(HARDIR, 'vr-producto.txt');
const productoOtra = fs.existsSync(archivoOtra) ? fs.readFileSync(archivoOtra, 'utf8').trim() : null;
if (!productoOtra) console.warn('Sin vr-producto.txt: se omiten las variantes de la tienda sin Clarity (AO y O).');
// channel 'chromium' = Chromium completo en el headless nuevo. El chromium-headless-shell
// (el predeterminado de Playwright) a veces registra first-paint sin FCP ni LCP en la visita
// repetida de escritorio (29/11: 5 de 24 sin medir, aun con reintentos). Con el completo, 24/24.
const browser = await chromium.launch({ channel: 'chromium', args: [`--host-resolver-rules=${reglasHosts()}`, `--ignore-certificate-errors-spki-list=${huellaCertificado(CERTDIR)}`] });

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
  await abrir(page, `https://${v.otra ? HOST_OTRA : HOST_PILOTO}:${v.port}${v.otra ? productoOtra : producto}`);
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
      if (v.otra && !productoOtra) continue;
      const k = `${v.id}|${movil ? 'movil' : 'escritorio'}`;
      try {
        const ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'es-AR', ...(movil ? devices['Pixel 7'] : { viewport: { width: 1366, height: 900 } }) });
        await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
        await ctx.addInitScript(() => { try { localStorage.setItem('procurva_nl_popup:71ee0d15-57c6-4f9d-9f3e-0585e2479d71', 'subscribed'); } catch {} });
        if (v.consent) await ctx.addInitScript((e) => { try { localStorage.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e, aviso: 3, ts: Date.now() } } })); } catch {} }, v.consent);
        await ctx.addInitScript(OBS);
        const primera = await visita(ctx, v, movil, true);
        // En corridas largas, Chromium headless a veces no registra el pintado de la
        // visita repetida en escritorio (ni FCP ni LCP; no se reproduce aislado). Se repite
        // la visita repetida en el mismo contexto: la caché queda en el mismo estado
        // (todo guardado). Hasta 2 reintentos, registrados. Sin medición, queda null.
        let repetida = await visita(ctx, v, movil, true);
        let reintentos = 0;
        while (!Number.isFinite(repetida.lcp) && reintentos < 2) { reintentos++; repetida = await visita(ctx, v, movil, true); }
        await ctx.close();
        (datos[k] ||= []).push({ primera, repetida, reintentos });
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
  for (const id of ['A', 'R', 'C', 'V', 'AO', 'O']) fila[`${id} med`] = met === 'cls' ? r1(q(val(id), 0.5)) : Math.round(q(val(id), 0.5));
  fila['C p75'] = met === 'cls' ? r1(q(val('C'), 0.75)) : Math.round(q(val('C'), 0.75));
  for (const [id, base] of [['R', 'A'], ['C', 'A'], ['V', 'A'], ['O', 'AO']]) {
    const n = `${id}-${base}`;
    fila[`${n} med`] = met === 'cls' ? r1(q(val(id), 0.5) - q(val(base), 0.5)) : Math.round(q(val(id), 0.5) - q(val(base), 0.5));
    fila[`${n} p75`] = met === 'cls' ? r1(q(val(id), 0.75) - q(val(base), 0.75)) : Math.round(q(val(id), 0.75) - q(val(base), 0.75));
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
// La tienda sin Clarity habilitado nunca tiene que pedir el script, aunque el visitante acepte.
const clarityEnOtra = Object.entries(datos).filter(([k]) => k.startsWith('O|')).some(([, a]) => a.some((d) => d.primera.clarity || d.repetida.clarity));
const reintentos = Object.values(datos).flat().reduce((a, d) => a + (d.reintentos || 0), 0);
fs.writeFileSync(path.join(OUT, 'perf-real.json'), JSON.stringify({ fecha: new Date().toISOString(), corridas: Number(N), lcpReal, clarityCargo, clarityEnOtra, conOtra: !!productoOtra, reintentos, cobertura, coberturaInsuficiente, tabla, fallos, datos }, null, 2));
console.log(`LCP real emitido: ${lcpReal} · Clarity cargó en C: ${clarityCargo} · Clarity en la tienda sin habilitar: ${clarityEnOtra} · reintentos: ${reintentos} · fallos: ${fallos.length} · cobertura insuficiente: ${coberturaInsuficiente.join(', ') || 'ninguna'}`);
