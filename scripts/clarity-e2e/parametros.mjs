// CLARITY-1C · banco de enmascaramiento de parámetros de URL con el script REAL
// de Microsoft Clarity (proyecto de laboratorio). Sólo datos sintéticos.
//
// Pregunta: los valores de los parámetros que el panel enmascara (Settings →
// Masking → parámetros de consulta), ¿salen del navegador?
//
// Método: una página SINTÉTICA del laboratorio (no la tienda) carga el script
// oficial con consentimiento (analytics granted, ads denied, igual que la
// tienda) y recorre los casos pedidos. Cada valor es una trampa única. Se
// observan TODOS los pedidos a *.clarity.ms y c.bing.com (sin interceptar):
// URL, encabezados y cuerpo crudo y descomprimido.
// Controles positivos: parámetros que el panel NO enmascara (color, utm_term,
// _gl, igshid) y variantes en mayúsculas. Si un control aparece en el tráfico
// y una trampa enmascarada no, el enmascaramiento ocurre antes de transmitir.
// Si tampoco aparece el control, el tráfico no es inspeccionable: se informa y
// el bloqueo sigue.
//
// Uso: node scripts/clarity-e2e/parametros.mjs <projectId> <dir cert> <salida>
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import https from 'node:https';
import { chromium, servir } from './comun.mjs';
import { reglasHosts, huellaCertificado } from './laboratorio.mjs';

const [PROJECT, CERTDIR, OUT] = process.argv.slice(2);
if (!/^[a-z0-9]{6,16}$/.test(PROJECT || '')) { console.error('uso: parametros.mjs <projectId> <dir cert> <salida>'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const RUN = crypto.randomBytes(3).toString('hex').toUpperCase();
// Trampa única por parámetro y caso. Las variantes en mayúsculas llevan "MAY"
// para no colisionar con su versión en minúsculas (q / Q).
const t = (nombre, caso) => `ZQX${RUN}${nombre.replace(/[^a-z0-9]/gi, '').toUpperCase()}${/[A-Z]/.test(nombre) ? 'MAY' : ''}${caso}`;

// Enmascarados: la lista "drop" que Microsoft entrega HOY en el tag del proyecto
// (lo que está guardado en el panel y ya se propagó). Distinguen mayúsculas.
const tagCfg = await new Promise((ok) => https.get(`https://www.clarity.ms/tag/${PROJECT}`, { headers: { 'user-agent': 'Mozilla/5.0 Chrome/147.0' } }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => { const m = /\{"projectId".*\}/.exec(b); try { ok(m ? JSON.parse(m[0]) : null); } catch { ok(null); } }); }).on('error', () => ok(null)));
const ENMASCARADOS = tagCfg?.drop || [];
console.log(`tag: ${ENMASCARADOS.length} parámetros enmascarados · track=${tagCfg?.track}`);
// Controles positivos: parámetros benignos que nunca se enmascaran (tienen que salir).
const CONTROLES = ['color', 'seccion'];
// Candidatos de la auditoría que todavía NO estén en el panel (se informa si salen).
const CANDIDATOS = ['utm_term', 'utm_content', '_gl', 'igshid', 'gclsrc', 'li_fat_id', 'mc_eid', '_kx']
  .filter((n) => !ENMASCARADOS.includes(n));
// Variantes en mayúsculas de los enmascarados que el panel no tenga.
const MAYUSCULAS = [...new Set(ENMASCARADOS.map((n) => n.toUpperCase()))].filter((n) => n !== n.toLowerCase() && !ENMASCARADOS.includes(n));

function query(caso, nombres) {
  return nombres.map((n) => `${encodeURIComponent(n)}=${n === 'email' ? `${t(n, caso).toLowerCase()}%40example.com` : t(n, caso)}`).join('&');
}
const TODOS = [...ENMASCARADOS, ...CONTROLES, ...CANDIDATOS, ...MAYUSCULAS];

// ── Página sintética ────────────────────────────────────────────────────────
const PAGINA = (titulo) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Laboratorio ${titulo}</title>
<script>
  window.clarity = window.clarity || function(){ (window.clarity.q = window.clarity.q || []).push(arguments); };
  clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
  (function(){ var s = document.createElement('script'); s.async = true; s.src = 'https://www.clarity.ms/tag/${PROJECT}'; document.head.appendChild(s); })();
</script></head>
<body style="font:16px system-ui;padding:24px">
<h1>Laboratorio sintético · ${titulo}</h1>
<p>Página de prueba sin datos reales. Texto de relleno para que haya algo que grabar.</p>
<p><a id="destino" href="/__lab/banco/destino">Ir a otra página</a> · <button id="b">Botón</button></p>
<div style="height:1600px"></div>
</body></html>`;
function paginas(req, res) {
  const u = new URL(req.url, 'https://x');
  if (!u.pathname.startsWith('/__lab/banco')) return false;
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(PAGINA(u.pathname.split('/').pop()));
  return true;
}

const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
// dist vacío: sólo sirve las páginas del banco
const vacio = path.join(OUT, '_vacio'); fs.mkdirSync(vacio, { recursive: true }); fs.writeFileSync(path.join(vacio, 'app.html'), 'lab');
const srv = await servir(vacio, 8443, cert, 'vercel', paginas);
const browser = await chromium.launch({ args: [`--host-resolver-rules=${reglasHosts()}`, `--ignore-certificate-errors-spki-list=${huellaCertificado(CERTDIR)}`] });
const BASE = 'https://www.rosariosportwear.com:8443';
const ES_MS = /(^|\.)clarity\.ms$|(^|\.)bing\.com$/;

const envios = [];
const ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'es-AR', viewport: { width: 1280, height: 800 } });
// Como en real.mjs: un navegador automatizado se anuncia (navigator.webdriver) y
// la detección de bots podría descartar la sesión.
await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
let casoActual = 'inicio';
ctx.on('request', async (r) => {
  let u; try { u = new URL(r.url()); } catch { return; }
  if (!ES_MS.test(u.hostname)) return;
  const e = { caso: casoActual, url: r.url(), metodo: r.method(), tipo: r.resourceType(), cuerpo: r.postDataBuffer(), headers: {} };
  envios.push(e);
  try { e.headers = await r.allHeaders(); } catch {}
});
const respuestas = [];
ctx.on('response', (r) => { try { if (ES_MS.test(new URL(r.url()).hostname)) respuestas.push({ url: r.url(), status: r.status() }); } catch {} });

const esperar = (p, ms) => p.waitForTimeout(ms);
const pasos = [];
async function paso(nombre, fn) { casoActual = nombre; const i = envios.length; await fn(); pasos.push({ nombre, envios: envios.length - i }); console.log(`${nombre}: ${envios.length - i} pedidos a Microsoft`); }

let p = await ctx.newPage();
await paso('1-carga', async () => { await p.goto(`${BASE}/__lab/banco/carga?${query('C', TODOS)}`); await esperar(p, 9000); await p.mouse.wheel(0, 600); await p.click('#b'); await esperar(p, 4000); });
await paso('2-spa-push', async () => { await p.evaluate((qs) => history.pushState({}, '', '/__lab/banco/spa?' + qs), query('S', TODOS)); await esperar(p, 6000); await p.click('#b'); await esperar(p, 3000); });
await paso('3-spa-replace', async () => { await p.evaluate((qs) => history.replaceState({}, '', '/__lab/banco/spa2?' + qs), query('R', TODOS)); await esperar(p, 6000); });
await paso('4-atras-adelante', async () => { await p.goBack(); await esperar(p, 4000); await p.goForward(); await esperar(p, 5000); });
await paso('5-evento-etiqueta', async () => { await p.evaluate(() => { window.clarity('event', 'lab_evento'); window.clarity('set', 'lab_tag', 'valor_fijo'); }); await esperar(p, 5000); });
await paso('6-recarga', async () => { await p.reload(); await esperar(p, 9000); });
await paso('7-referrer', async () => { await p.click('#destino'); await p.waitForURL(/destino/); await esperar(p, 9000); });
await paso('8-pestana-nueva', async () => {
  const p2 = await ctx.newPage(); await p2.goto(`${BASE}/__lab/banco/nueva?${query('N', TODOS)}`); await esperar(p2, 9000); await p2.close();
});
await paso('9-cierre', async () => { await p.goto(`${BASE}/__lab/banco/ultima`); await esperar(p, 6000); await p.close(); await esperar(await ctx.newPage(), 3000); });
const cookies = await ctx.cookies();
await ctx.close(); await browser.close(); srv.close();

// ── Análisis ────────────────────────────────────────────────────────────────
function textos(buf) {
  if (!buf || !buf.length) return [];
  const out = [buf.toString('utf8')];
  for (const f of [zlib.gunzipSync, zlib.inflateSync, zlib.inflateRawSync, zlib.brotliDecompressSync]) { try { out.push(f(buf).toString('utf8')); } catch {} }
  return out;
}
const legible = (s) => /[{\["]/.test(s.slice(0, 300)) && !/�{4,}/.test(s.slice(0, 2000));
const CASOS = ['C', 'S', 'R', 'N'];
const hallazgos = {}; // nombre → { caso: [dónde] }
let noDecodificados = 0, decodificados = 0;
const muestras = [];
for (const e of envios) {
  const ts = textos(e.cuerpo);
  const ok = ts.length === 0 || ts.some(legible);
  if (e.cuerpo?.length) { if (ok) decodificados++; else noDecodificados++; }
  const lugares = [['url', e.url], ['encabezados', JSON.stringify(e.headers)], ...ts.map((x, i) => [i ? 'cuerpo descomprimido' : 'cuerpo', x])];
  for (const n of TODOS) for (const c of CASOS) {
    const trampa = t(n, c);
    for (const [donde, s] of lugares) {
      if (s && (s.includes(trampa) || s.toLowerCase().includes(trampa.toLowerCase()))) {
        ((hallazgos[n] ||= {})[c] ||= new Set()).add(`${e.caso} · ${donde} · ${new URL(e.url).hostname}`);
      }
    }
  }
  if (muestras.length < 3 && ts.some(legible)) muestras.push({ caso: e.caso, url: e.url, extracto: ts.find(legible).slice(0, 1500) });
}
const resumen = TODOS.map((n) => ({
  parametro: n,
  grupo: ENMASCARADOS.includes(n) ? 'enmascarado en el panel' : CONTROLES.includes(n) ? 'control (no enmascarado)' : CANDIDATOS.includes(n) ? 'candidato sin cargar' : 'mayúsculas sin cargar',
  carga: hallazgos[n]?.C ? 'SALE' : 'no sale',
  spaPush: hallazgos[n]?.S ? 'SALE' : 'no sale',
  spaReplace: hallazgos[n]?.R ? 'SALE' : 'no sale',
  pestanaNueva: hallazgos[n]?.N ? 'SALE' : 'no sale',
}));
console.table(resumen);
const controlVisto = CONTROLES.some((n) => hallazgos[n]);
// Separar la URL de la página (lo que el panel promete enmascarar) del referrer
// (la FAQ dice que no se enmascara): un hallazgo sólo en el paso del referrer
// no cuenta como fuga de la URL.
const lugaresDe = (n) => Object.values(hallazgos[n] || {}).flatMap((s) => [...s]);
const fugaEnmascarado = ENMASCARADOS.filter((n) => lugaresDe(n).some((l) => !l.startsWith('7-referrer')));
const fugaReferrer = ENMASCARADOS.filter((n) => lugaresDe(n).some((l) => l.startsWith('7-referrer')));
console.log(`Enmascarados que salen por la URL de la página: ${fugaEnmascarado.join(', ') || 'ninguno'}`);
console.log(`Enmascarados que salen por el referrer: ${fugaReferrer.join(', ') || 'ninguno'}`);
const subidas = envios.filter((e) => e.cuerpo?.length).length;
const dictamen = subidas === 0 ? `SIN TRÁFICO: el script no subió datos (${envios.length} pedidos sin cuerpo; ¿el proyecto sirve el tag?). No concluyente.`
  : !controlVisto ? 'NO INSPECCIONABLE: ni los controles aparecen en el tráfico decodificado. No se puede afirmar nada; el bloqueo sigue.'
  : fugaEnmascarado.length ? `FUGA: valores de parámetros enmascarados salen del navegador (${fugaEnmascarado.join(', ')}). El enmascaramiento del panel NO ocurre antes de transmitir. El bloqueo sigue.`
  : 'ENMASCARADO ANTES DE TRANSMITIR: los controles salen y los enmascarados no, en todos los casos observados.';
console.log('\n' + dictamen);
fs.writeFileSync(path.join(OUT, 'parametros.json'), JSON.stringify({
  run: RUN, projectId: PROJECT, dictamen, pasos, resumen,
  donde: Object.fromEntries(Object.entries(hallazgos).map(([n, c]) => [n, Object.fromEntries(Object.entries(c).map(([k, v]) => [k, [...v]]))])),
  totales: { envios: envios.length, conCuerpo: decodificados + noDecodificados, decodificados, noDecodificados },
  respuestas: respuestas.reduce((a, r) => { const k = `${new URL(r.url).hostname} ${r.status}`; a[k] = (a[k] || 0) + 1; return a; }, {}),
  cookies: cookies.map((c) => `${c.name} @ ${c.domain}`),
  pedidosSinCuerpo: envios.filter((e) => !e.cuerpo?.length).map((e) => `${e.caso} · ${e.metodo} ${e.url.split('?')[0]}`),
  muestras,
}, null, 2));
// trampas para buscar en el panel
fs.writeFileSync(path.join(OUT, 'trampas.txt'), `Corrida ${RUN}\nBuscar en Recordings / Heatmaps (URL contiene): ZQX${RUN}\n` + TODOS.flatMap((n) => CASOS.map((c) => `${n} ${c}: ${t(n, c)}`)).join('\n') + '\n');
process.exit(0);
