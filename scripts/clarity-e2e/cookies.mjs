// CLARITY-1C.2 · cookies, identificadores y consentimiento con el script REAL.
//
// Página SINTÉTICA del laboratorio (no la tienda). Perfil de navegador limpio por
// corrida. Se registra todo lo que hace el script de Microsoft:
//   - pedidos a *.clarity.ms / *.bing.com en orden, con tiempo relativo y si
//     ocurren antes o después de la señal de consentimiento;
//   - Set-Cookie de cada respuesta (aunque el navegador la descartara) y las
//     cookies que efectivamente quedan, con dominio y vencimiento;
//   - localStorage / sessionStorage del sitio;
//   - en cada envío: usuario, sesión y número de página (encabezado "e") y los
//     tipos de evento (clics, desplazamiento, consentimiento, etc.).
// Recorrido: carga → clics (normal, repetidos, sobre texto) → desplazamiento →
// navegación SPA → evento y etiqueta → carga completa a otra página → pestaña
// nueva → día siguiente simulado (pestaña nueva tras cerrar todo).
//
// Configuración del proyecto: la que esté guardada en el panel (se lee del tag:
// "track"). Señal de consentimiento: --analytics=granted|denied (ads siempre denied).
// La tienda NUNCA carga Clarity si el comprador rechaza: "denied" es sólo una
// prueba sintética autorizada (CLARITY-1C.2, configuración C).
//
// Uso: node scripts/clarity-e2e/cookies.mjs <projectId> <dir cert> <salida> --config=A|B|C --analytics=granted|denied
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import https from 'node:https';
import { chromium, servir } from './comun.mjs';
import { reglasHosts, huellaCertificado } from './laboratorio.mjs';

const [PROJECT, CERTDIR, OUT, ...flags] = process.argv.slice(2);
const opt = (k, d) => (flags.find((f) => f.startsWith(`--${k}=`)) || `=${d}`).split('=')[1];
const CONFIG = opt('config', '?');
const ANALYTICS = opt('analytics', 'granted');
if (!/^[a-z0-9]{6,16}$/.test(PROJECT || '') || !['granted', 'denied'].includes(ANALYTICS)) { console.error('uso: cookies.mjs <projectId> <cert> <salida> --config=A --analytics=granted'); process.exit(2); }
const DIR = path.join(OUT, `config-${CONFIG}`);
fs.mkdirSync(DIR, { recursive: true });

// Configuración vigente del proyecto, tal como la entrega Microsoft.
const tagCfg = await new Promise((ok) => https.get(`https://www.clarity.ms/tag/${PROJECT}`, { headers: { 'user-agent': 'Mozilla/5.0 Chrome/147.0' } }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => { const m = /\{"projectId".*\}/.exec(b); ok(m ? JSON.parse(m[0]) : null); }); }));
console.log('tag:', JSON.stringify(tagCfg));

const PAGINA = (titulo) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Laboratorio ${titulo}</title>
<script>
  window.__t0 = performance.now();
  window.clarity = window.clarity || function(){ (window.clarity.q = window.clarity.q || []).push(arguments); };
  // Mismo orden que la tienda: la señal de consentimiento queda en la cola ANTES de inyectar el script.
  clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: '${ANALYTICS}' });
  window.__consentEn = performance.now();
  (function(){ var s = document.createElement('script'); s.async = true; s.src = 'https://www.clarity.ms/tag/${PROJECT}';
    window.__colaAlInyectar = (window.clarity.q || []).map(function(a){ return a[0]; });
    window.__inyectadoEn = performance.now(); document.head.appendChild(s); })();
</script></head>
<body style="font:16px system-ui;padding:24px">
<h1>Laboratorio sintético · ${titulo}</h1>
<p id="texto">Texto de relleno sin datos reales. Párrafo sobre el que se hace clic sin respuesta.</p>
<p><a id="destino" href="/__lab/cookies/pagina2">Ir a otra página</a> · <button id="b" onclick="this.dataset.n=(+this.dataset.n||0)+1">Botón</button></p>
<div style="height:2400px;background:linear-gradient(#fff,#eee)"></div>
</body></html>`;
function paginas(req, res) {
  const u = new URL(req.url, 'https://x');
  if (!u.pathname.startsWith('/__lab/cookies')) return false;
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(PAGINA(u.pathname.split('/').pop()));
  return true;
}
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const vacio = path.join(DIR, '_vacio'); fs.mkdirSync(vacio, { recursive: true }); fs.writeFileSync(path.join(vacio, 'app.html'), 'lab');
const srv = await servir(vacio, 8443, cert, 'vercel', paginas);
// Navegador sin políticas extra: Chromium de Playwright no bloquea cookies de terceros
// por defecto. Igual se registran los Set-Cookie para ver lo que el script INTENTA.
const browser = await chromium.launch({ args: [`--host-resolver-rules=${reglasHosts()}`, `--ignore-certificate-errors-spki-list=${huellaCertificado(CERTDIR)}`] });
const BASE = 'https://www.rosariosportwear.com:8443';
const ES_MS = /(^|\.)clarity\.ms$|(^|\.)bing\.com$/;

const ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'es-AR', viewport: { width: 1280, height: 800 } });
await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
const T0 = Date.now();
const pedidos = [];
let paso = 'inicio';
ctx.on('request', (r) => {
  let u; try { u = new URL(r.url()); } catch { return; }
  if (!ES_MS.test(u.hostname)) return;
  pedidos.push({ ms: Date.now() - T0, paso, metodo: r.method(), host: u.hostname, ruta: u.pathname, cuerpo: r.postDataBuffer(), setCookie: [] , status: null, obj: r });
});
ctx.on('response', async (r) => {
  const p = pedidos.find((x) => x.obj === r.request());
  if (!p) return;
  p.status = r.status();
  try { const sc = (await r.headersArray()).filter((h) => h.name.toLowerCase() === 'set-cookie').map((h) => h.value.split(';').slice(0, 1)[0].split('=')[0] + ' | ' + (h.value.match(/domain=([^;]+)/i)?.[1] || u0(r.url())) + ' | ' + (h.value.match(/(expires=[^;]+|max-age=\d+)/i)?.[1] || 'sesión')); p.setCookie.push(...sc); } catch {}
});
const u0 = (s) => { try { return new URL(s).hostname; } catch { return ''; } };
const esperar = (p, ms) => p.waitForTimeout(ms);
async function en(nombre, fn) { paso = nombre; await fn(); }
async function almacen(p) { return p.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage), cola: window.__colaAlInyectar, consentEn: window.__consentEn, inyectadoEn: window.__inyectadoEn })).catch(() => null); }

let p = await ctx.newPage();
const fotos = {};
await en('1-carga', async () => { await p.goto(`${BASE}/__lab/cookies/pagina1`); await esperar(p, 8000); fotos.orden = await almacen(p); });
await en('2-interaccion', async () => {
  await p.click('#b'); await esperar(p, 800);
  for (let i = 0; i < 5; i++) await p.click('#b', { delay: 10 });          // clics repetidos (frustración)
  for (let i = 0; i < 3; i++) await p.click('#texto');                    // clics sin respuesta
  for (let y = 0; y < 6; y++) { await p.mouse.wheel(0, 400); await esperar(p, 250); }
  await esperar(p, 4000);
});
await en('3-spa', async () => { await p.evaluate(() => history.pushState({}, '', '/__lab/cookies/spa')); await esperar(p, 3000); await p.click('#b'); await esperar(p, 3000); });
await en('4-evento', async () => { await p.evaluate(() => { window.clarity('event', 'lab_evento'); window.clarity('set', 'tipo_pagina', 'producto'); }); await esperar(p, 4000); });
await en('5-pagina2', async () => { await p.click('#destino'); await p.waitForURL(/pagina2/); await esperar(p, 7000); fotos.pagina2 = await almacen(p); });
await en('6-pestana', async () => { const p2 = await ctx.newPage(); await p2.goto(`${BASE}/__lab/cookies/pestana`); await esperar(p2, 7000); await p2.close(); });
const cookiesAntesDeCerrar = await ctx.cookies();
await en('7-cierre', async () => { await p.close(); });
// "Día siguiente": misma persona (mismo perfil), todas las pestañas cerradas, vuelve.
await en('8-vuelve', async () => { const p3 = await ctx.newPage(); await p3.goto(`${BASE}/__lab/cookies/vuelve`); await esperar(p3, 7000); fotos.vuelve = await almacen(p3); await p3.close(); });
const cookiesFinal = await ctx.cookies();
await ctx.close(); await browser.close(); srv.close();

// ── Análisis ────────────────────────────────────────────────────────────────
const TIPOS = { 0: 'Metric', 1: 'Dimension', 4: 'Baseline', 5: 'Discover', 6: 'Mutation', 7: 'Region', 8: 'Document', 9: 'Click', 10: 'Scroll', 11: 'Resize', 12: 'MouseMove', 13: 'MouseDown', 14: 'MouseUp', 22: 'Timeline', 24: 'Custom', 25: 'Ping', 26: 'Unload', 28: 'Visibility', 29: 'Navigation', 34: 'Variable', 36: 'Summary', 37: 'Box', 43: 'Snapshot', 47: 'Consent' };
function decod(buf) {
  if (!buf?.length) return null;
  for (const f of [(b) => b, zlib.gunzipSync, zlib.inflateSync, zlib.inflateRawSync, zlib.brotliDecompressSync]) {
    try { const j = JSON.parse(f(buf).toString('utf8')); if (j && j.e) return j; } catch {}
  }
  return null;
}
const subidas = [];
let noDecod = 0;
for (const x of pedidos.filter((x) => x.cuerpo?.length)) {
  const j = decod(x.cuerpo);
  if (!j) { noDecod++; continue; }
  const tipos = {};
  const consent = [];
  for (const a of j.a || []) { const t = TIPOS[a[1]] || `t${a[1]}`; tipos[t] = (tipos[t] || 0) + 1; if (a[1] === 47) consent.push(a.slice(2)); }
  subidas.push({ paso: x.paso, ms: x.ms, usuario: j.e[5], sesion: j.e[6], pagina: j.e[7], url: String(j.e[11] || '').replace(/^https:\/\/[^/]+/, ''), tipos, consent });
}
const porPaso = {};
for (const s of subidas) { const k = s.paso; porPaso[k] ||= { usuarios: new Set(), sesiones: new Set(), paginas: new Set(), tipos: {} }; porPaso[k].usuarios.add(s.usuario); porPaso[k].sesiones.add(s.sesion); porPaso[k].paginas.add(s.pagina); for (const [t, n] of Object.entries(s.tipos)) porPaso[k].tipos[t] = (porPaso[k].tipos[t] || 0) + n; }
const fmt = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { usuarios: [...v.usuarios], sesiones: [...v.sesiones], paginas: [...v.paginas], tipos: v.tipos }]));
const idDe = (paso, campo) => [...(porPaso[paso]?.[campo] || [])].join(',');
const continuidad = {
  'misma sesión tras navegación SPA': idDe('1-carga', 'sesiones') === idDe('3-spa', 'sesiones'),
  'misma sesión tras carga completa (página 2)': !!idDe('5-pagina2', 'sesiones') && idDe('1-carga', 'sesiones') === idDe('5-pagina2', 'sesiones'),
  'mismo usuario en pestaña nueva': !!idDe('6-pestana', 'usuarios') && idDe('1-carga', 'usuarios') === idDe('6-pestana', 'usuarios'),
  'mismo usuario al volver (perfil reabierto)': !!idDe('8-vuelve', 'usuarios') && idDe('1-carga', 'usuarios') === idDe('8-vuelve', 'usuarios'),
};
const cookies = (lista) => lista.map((c) => ({ nombre: c.name, dominio: c.domain, vence: c.expires > 0 ? new Date(c.expires * 1000).toISOString().slice(0, 10) : 'sesión', tercero: !/rosariosportwear\.com$/.test(c.domain.replace(/^\./, '')) }));
const sync = pedidos.filter((x) => /c\.gif$/.test(x.ruta)).map((x) => `${x.ms} ms · ${x.paso} · ${x.host}${x.ruta} · ${x.status}`);
const resultado = {
  fecha: new Date().toISOString(), config: CONFIG, senal: { ad_Storage: 'denied', analytics_Storage: ANALYTICS },
  tagDelProyecto: tagCfg,
  ordenDeInicializacion: { colaAlInyectarElScript: fotos.orden?.cola, consentEnMs: Math.round(fotos.orden?.consentEn ?? -1), inyectadoEnMs: Math.round(fotos.orden?.inyectadoEn ?? -1) },
  pedidos: pedidos.map((x) => `${x.ms} ms · ${x.paso} · ${x.metodo} ${x.host}${x.ruta} · ${x.status ?? '-'}${x.cuerpo?.length ? ` · ${x.cuerpo.length} B` : ''}${x.setCookie.length ? ` · Set-Cookie: ${x.setCookie.join(' ; ')}` : ''}`),
  sincronizacion: sync,
  setCookieIntentados: [...new Set(pedidos.flatMap((x) => x.setCookie))],
  cookiesAntesDeCerrar: cookies(cookiesAntesDeCerrar), cookiesFinal: cookies(cookiesFinal),
  almacenamiento: { pagina1: fotos.orden && { local: fotos.orden.local, session: fotos.orden.session }, pagina2: fotos.pagina2 && { local: fotos.pagina2.local, session: fotos.pagina2.session }, vuelve: fotos.vuelve && { local: fotos.vuelve.local, session: fotos.vuelve.session } },
  senalesDeConsentimientoTransmitidas: [...new Set(subidas.flatMap((s) => s.consent.map((c) => JSON.stringify(c))))],
  subidas: subidas.length, noDecodificadas: noDecod,
  porPaso: fmt(porPaso), continuidad,
};
fs.writeFileSync(path.join(DIR, 'cookies.json'), JSON.stringify(resultado, null, 2));
console.log(JSON.stringify({ config: CONFIG, senal: resultado.senal, track: tagCfg?.track, orden: resultado.ordenDeInicializacion, sincronizacion: sync, cookiesFinal: resultado.cookiesFinal.map((c) => `${c.nombre}@${c.dominio}(${c.vence})`), almacenamiento: resultado.almacenamiento, consent: resultado.senalesDeConsentimientoTransmitidas, subidas: subidas.length, noDecod, continuidad, tiposPaso2: porPaso['2-interaccion']?.tipos }, null, 1));
