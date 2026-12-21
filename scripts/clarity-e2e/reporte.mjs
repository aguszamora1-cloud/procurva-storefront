// CLARITY V1 · qué transmite el script REAL de Clarity al destino «report».
//
// «report» (clave opcional del tag) es la dirección donde clarity.js avisa a Microsoft de
// sus PROPIOS errores: un POST con {v, p, u, s, n, m, e} = versión, proyecto, usuario,
// sesión, número de página, mensaje del error y pila. Ese envío NO pasa por el enmascarado
// ni por la lista de parámetros del panel. Esta prueba provoca errores dentro de los
// manejadores de Clarity y mira, sin interceptar, qué sale:
//   A. Página sintética con una URL llena de canarios (ruta y parámetros inventados) y
//      errores cuyo mensaje también lleva canarios, lanzados desde código en línea (la pila
//      nombra el documento) y desde un archivo aparte (la pila nombra el archivo).
//   B. La tienda sintética con el script real: errores «naturales» (una API del navegador
//      que falla) en una ficha de producto.
// Dictamen: qué claves salen, si la URL de la página o sus parámetros aparecen, y de dónde.
//
// Uso (con tag-forzado.mjs escuchando con --report=<destino a probar>):
//   CLARITY_E2E_TAG_FORZADO=1 node scripts/clarity-e2e/reporte.mjs <projectId> <dist lab-real> <dir cert> <salida>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, servir, abrir } from './comun.mjs';
import { indiceHar, simuladorSupabase, reglasHosts, huellaCertificado } from './laboratorio.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const [PROJECT, DIST, CERTDIR, OUT] = process.argv.slice(2);
if (!/^[a-z0-9]{6,16}$/.test(PROJECT || '') || !DIST || !CERTDIR || !OUT) { console.error('uso: reporte.mjs <projectId> <dist lab-real> <dir cert> <salida>'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const HARDIR = path.join(AQUI, 'sintetica');
const BASE = 'https://www.rosariosportwear.com:8443';
const CANARIOS_URL = ['ZQXRUTACANARIO', 'ZQXPARAMCANARIO', 'ZQXPEDIDOCANARIO'];
const CANARIOS_MSG = ['ZQXMENSAJECANARIO', 'canario.zqx@example.com'];
const RUTA_A = `/__lab/reporte/${CANARIOS_URL[0]}?ref=${CANARIOS_URL[1]}&pedido=${CANARIOS_URL[2]}`;

const PAGINA = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Laboratorio report</title>
<script>
  window.clarity = window.clarity || function(){ (window.clarity.q = window.clarity.q || []).push(arguments); };
  clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
  (function(){ var s = document.createElement('script'); s.async = true; s.src = 'https://www.clarity.ms/tag/${PROJECT}'; document.head.appendChild(s); })();
  // Errores lanzados desde código EN LÍNEA: la pila nombra este documento.
  function romperEnLinea(nombre) { throw new Error('ZQXMENSAJECANARIO ' + nombre + ' canario.zqx@example.com en ' + location.href); }
  window.__armar = function () {
    var q = function (id) { return document.getElementById(id); };
    q('a1').getBoundingClientRect = function () { romperEnLinea('rect'); };
    Object.defineProperty(q('a2'), 'textContent', { get: function () { romperEnLinea('texto'); } });
    Object.defineProperty(q('a3'), 'href', { get: function () { romperEnLinea('href'); } });
    q('a4').closest = function () { romperEnLinea('closest'); };
    q('a5').getAttribute = function () { romperEnLinea('atributo'); };
    q('a6').getBoundingClientRect = null; // error «natural»: no es una función
    window.__armarAparte(q('a7'));
  };
</script>
<script src="/__lab/reporte-aparte.js"></script></head>
<body style="font:16px system-ui;padding:24px">
<h1>Laboratorio sintético · report</h1>
<p><button id="a1">rect</button> <button id="a2">texto</button> <a id="a3" href="#x">href</a> <button id="a4">closest</button>
<button id="a5">atributo</button> <button id="a6">natural</button> <button id="a7">aparte</button></p>
</body></html>`;
const APARTE = `window.__armarAparte = function (el) { el.getBoundingClientRect = function () { throw new Error('ZQXMENSAJECANARIO aparte'); }; };`;
function paginas(req, res) {
  const u = new URL(req.url, 'https://x');
  if (u.pathname === '/__lab/reporte-aparte.js') { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); res.end(APARTE); return true; }
  if (!u.pathname.startsWith('/__lab/reporte/')) return false;
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(PAGINA);
  return true;
}
const servidores = [await servir(path.resolve(DIST), 8443, cert, 'vercel', paginas), await simuladorSupabase(8460, cert, indiceHar(HARDIR), [])];
const browser = await chromium.launch({ args: [`--host-resolver-rules=${reglasHosts()}`, `--ignore-certificate-errors-spki-list=${huellaCertificado(CERTDIR)}`] });

async function contexto() {
  const ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'es-AR', viewport: { width: 1366, height: 900 } });
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  const reportes = [], scripts = new Set(), otros = [];
  ctx.on('request', (r) => {
    try {
      const u = new URL(r.url());
      if (u.hostname === 'scripts.clarity.ms') scripts.add(u.pathname);
      if (u.hostname === 'report.clarity.ms') reportes.push({ url: r.url(), metodo: r.method(), pagina: r.frame()?.url?.() ?? '', cuerpo: r.postData() || '', estado: null, encabezados: Object.keys(r.headers()).sort() });
      else if (/(^|\.)clarity\.ms$/.test(u.hostname) && u.hostname !== 'www.clarity.ms' && u.hostname !== 'scripts.clarity.ms') otros.push(u.origin + u.pathname);
    } catch {}
  });
  ctx.on('response', async (r) => { const x = reportes.find((y) => y.url === r.url() && y.estado === null); if (x && new URL(r.url()).hostname === 'report.clarity.ms') x.estado = r.status(); });
  ctx.on('requestfailed', (r) => { const x = reportes.find((y) => y.url === r.url() && y.estado === null); if (x) x.estado = 'falló: ' + (r.failure()?.errorText || ''); });
  return { ctx, reportes, scripts, otros };
}
const analizar = (rep, paginaUrl) => rep.map((r) => {
  let j = null; try { j = JSON.parse(r.cuerpo); } catch {}
  const todo = r.url + '\n' + r.cuerpo;
  const marcos = [...new Set([...(j?.e || '').matchAll(/https?:\/\/[^\s)]+/g)].map((m) => m[0].replace(/:\d+:\d+$/, '')))];
  return {
    destino: r.url, metodo: r.metodo, estado: r.estado, claves: j ? Object.keys(j) : null,
    v: j?.v, p: j?.p, tieneUsuario: !!j?.u, tieneSesion: !!j?.s, n: j?.n,
    mensaje: j?.m ?? null, pila: j?.e ?? null, bytes: r.cuerpo.length,
    urlsEnLaPila: marcos,
    canariosDeUrl: CANARIOS_URL.filter((c) => todo.includes(c)),
    canariosDeMensaje: CANARIOS_MSG.filter((c) => todo.includes(c)),
    urlCompletaDeLaPagina: !!paginaUrl && todo.includes(paginaUrl),
    cookieEnviada: r.encabezados.includes('cookie'),
  };
});

const salida = { fecha: new Date().toISOString(), proyecto: PROJECT, casos: {} };
try {
  // ── A. Página sintética ──
  {
    const { ctx, reportes, scripts, otros } = await contexto();
    const p = await ctx.newPage();
    await p.goto(BASE + RUTA_A, { waitUntil: 'load' });
    await p.waitForFunction(() => typeof window.clarity === 'function' && !window.clarity.q, null, { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(3000);
    await p.evaluate(() => window.__armar());
    for (const id of ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7']) { await p.click('#' + id).catch(() => {}); await p.waitForTimeout(700); }
    await p.waitForTimeout(4000);
    salida.casos.A = { pagina: BASE + RUTA_A, scripts: [...scripts], enviosACollect: otros.length, reportes: analizar(reportes, BASE + RUTA_A) };
    await ctx.close();
  }
  // ── B. Tienda sintética con el script real ──
  {
    const { ctx, reportes, scripts, otros } = await contexto();
    await ctx.addInitScript(() => { try { localStorage.setItem('procurva_nl_popup:71ee0d15-57c6-4f9d-9f3e-0585e2479d71', 'subscribed'); localStorage.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e: 'granted', aviso: 3, ts: Date.now() } } })); } catch {} });
    const producto = fs.readFileSync(path.join(HARDIR, 'rsw-producto.txt'), 'utf8').trim();
    const p = await ctx.newPage();
    await abrir(p, BASE + producto);
    await p.waitForTimeout(6000);
    // Error «natural» dentro de un manejador de Clarity: una API del navegador deja de responder.
    await p.evaluate(() => { const o = Element.prototype.getBoundingClientRect; let n = 0; Element.prototype.getBoundingClientRect = function () { if (window.__romper && n++ < 3) throw new TypeError('fallo de laboratorio'); return o.apply(this, arguments); }; window.__romper = true; });
    await p.mouse.click(400, 300).catch(() => {});
    await p.waitForTimeout(800);
    await p.mouse.wheel(0, 600).catch(() => {});
    await p.waitForTimeout(4000);
    await p.evaluate(() => { window.__romper = false; });
    salida.casos.B = { pagina: BASE + producto, scripts: [...scripts], enviosACollect: otros.length, reportes: analizar(reportes, BASE + producto) };
    await ctx.close();
  }
} finally {
  await browser.close();
  for (const s of servidores) s.close();
}
const todos = [...(salida.casos.A?.reportes || []), ...(salida.casos.B?.reportes || [])];
salida.resumen = {
  reportes: todos.length,
  destinos: [...new Set(todos.map((r) => r.destino))],
  estados: [...new Set(todos.map((r) => String(r.estado)))],
  clavesVistas: [...new Set(todos.flatMap((r) => r.claves || []))].sort(),
  clavesFueraDeLoEsperado: [...new Set(todos.flatMap((r) => r.claves || []))].filter((k) => !['v', 'p', 'u', 's', 'n', 'm', 'e'].includes(k)),
  conCookie: todos.filter((r) => r.cookieEnviada).length,
  // Lo que importa: ¿sale la URL de la página o sus parámetros?
  reportesConCanarioDeUrl: todos.filter((r) => r.canariosDeUrl.length).length,
  soloPorMensajeOPilaDelSitio: todos.filter((r) => r.canariosDeUrl.length).every((r) => (r.mensaje || '').includes('ZQX') || r.urlsEnLaPila.some((u) => u.includes('ZQX'))),
  reportesConCanarioDeMensaje: todos.filter((r) => r.canariosDeMensaje.length).length,
  erroresNaturalesConUrlDePagina: todos.filter((r) => !(r.mensaje || '').includes('ZQX') && (r.canariosDeUrl.length || r.urlCompletaDeLaPagina)).length,
};
fs.writeFileSync(path.join(OUT, 'reporte.json'), JSON.stringify(salida, null, 2));
console.log(JSON.stringify(salida.resumen, null, 2));
for (const [k, c] of Object.entries(salida.casos)) for (const r of c.reportes) console.log(`${k} · ${r.estado} · ${r.destino} · claves ${r.claves} · m=${JSON.stringify((r.mensaje || '').slice(0, 110))} · urls en la pila: ${r.urlsEnLaPila.join(' | ').slice(0, 260)}`);
process.exit(todos.length ? 0 : 3);
