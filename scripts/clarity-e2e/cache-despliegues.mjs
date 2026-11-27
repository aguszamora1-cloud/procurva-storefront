// CLARITY-1C · caché de /assets entre deploys consecutivos y rollback.
//
// Emula el ruteo de Vercel con el vercel.json del repo (sin interceptar nada en
// el navegador, para que la caché HTTP de Chromium funcione de verdad):
//   - primero el sistema de archivos; si no existe, los rewrites en orden
//     (documentado: "precedence is given to the filesystem prior to rewrites");
//   - las reglas de headers se aplican por la ruta pedida, también a respuestas
//     reescritas y a 404 (Vercel NO lo documenta: se asume el peor caso);
//   - si responde una función, su Cache-Control gana sobre vercel.json
//     (documentado en "Cache-Control headers");
//   - se ignoran los rewrites con "has" (bots por user-agent).
//
// Variantes:
//   produccion  vercel.json de origin/main (sin headers: max-age=0 + ETag)
//   inmutable   + /assets inmutable, SIN rewrite de faltantes (commit 4d605a5)
//   corregida   + rewrite /assets/:path* → /api/asset-faltante (404 no-store)
//
// Escenario por variante, en un mismo perfil de navegador:
//   1. deploy N: abrir "/" (quedan los assets de N en caché);
//   2. deploy N+1: una pestaña vieja pide un chunk de N que ya no existe;
//   3. recarga normal en N+1: tiene que traer el HTML nuevo;
//   4. rollback a N: el chunk de N tiene que volver a cargar;
//   5. segunda visita: cuántos pedidos a /assets salen a la red.
//
// Uso: node scripts/clarity-e2e/cache-despliegues.mjs <distN> <distN+1> <cert> <salida>
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { chromium } from './comun.mjs';
import { reglasHosts, huellaCertificado } from './laboratorio.mjs';

const [DIST_N, DIST_N1] = process.argv.slice(2, 4).map((d) => path.resolve(d));
const [CERTDIR, OUT] = process.argv.slice(4);
fs.mkdirSync(OUT, { recursive: true });
const cert = { key: fs.readFileSync(path.join(CERTDIR, 'lab.key')), cert: fs.readFileSync(path.join(CERTDIR, 'lab.crt')) };

const actual = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
const VARIANTES = {
  produccion: { ...actual, headers: [], rewrites: actual.rewrites.filter((r) => r.destination !== '/api/asset-faltante') },
  inmutable: { ...actual, rewrites: actual.rewrites.filter((r) => r.destination !== '/api/asset-faltante') },
  corregida: actual,
};

function aRegex(src) {
  const r = src.replace(/:\w+\(/g, '(').replace(/:\w+\*/g, '(.*)').replace(/\.(?!\*)/g, '\\.');
  return new RegExp('^' + r + '$');
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

function servidor(port) {
  const estado = { dist: DIST_N, cfg: null, log: [] };
  const srv = https.createServer(cert, (req, res) => {
    const u = new URL(req.url, 'https://x');
    const ruta = decodeURIComponent(u.pathname);
    let archivo = path.join(estado.dist, ruta);
    let funcion = null;
    if (!archivo.startsWith(estado.dist) || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) {
      archivo = null;
      for (const rw of estado.cfg.rewrites) {
        if (rw.has) continue;
        if (aRegex(rw.source).test(ruta)) {
          if (rw.destination.startsWith('/api/')) funcion = rw.destination;
          else archivo = path.join(estado.dist, rw.destination);
          break;
        }
      }
    }
    let status = 200, h = {}, cuerpo = null;
    if (funcion === '/api/asset-faltante') { status = 404; h = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }; cuerpo = 'Not found\n'; }
    else if (funcion) { h = { 'content-type': 'text/plain', 'cache-control': 'public, max-age=0, must-revalidate' }; cuerpo = 'fn'; }
    else if (!archivo) { status = 404; h = { 'content-type': 'text/plain', 'cache-control': 'public, max-age=0, must-revalidate' }; cuerpo = 'Not found'; }
    else {
      const st = fs.statSync(archivo);
      h = { 'content-type': MIME[path.extname(archivo)] || 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate', etag: `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"` };
    }
    // headers de vercel.json por ruta pedida (peor caso); la función manda en Cache-Control
    for (const regla of estado.cfg.headers || []) {
      if (!aRegex(regla.source).test(ruta)) continue;
      for (const { key, value } of regla.headers) {
        if (funcion && key.toLowerCase() === 'cache-control') continue;
        h[key.toLowerCase()] = value;
      }
    }
    if (archivo && h.etag && req.headers['if-none-match'] === h.etag) {
      estado.log.push({ ruta, status: 304, tipo: h['content-type'], cc: h['cache-control'] });
      res.writeHead(304, h); return res.end();
    }
    estado.log.push({ ruta, status, tipo: h['content-type'], cc: h['cache-control'] });
    res.writeHead(status, h);
    if (cuerpo !== null) return res.end(cuerpo);
    fs.createReadStream(archivo).pipe(res);
  });
  return new Promise((ok) => srv.listen(port, '127.0.0.1', () => ok({ srv, estado })));
}

const chunksDe = (dist) => fs.readdirSync(path.join(dist, 'assets'));
const viejos = chunksDe(DIST_N).filter((f) => f.endsWith('.js') && !chunksDe(DIST_N1).includes(f));
// un chunk perezoso de N que no exista en N+1 y que la home no cargue
const CHUNK = viejos.find((f) => /^Resena-/.test(f)) || viejos.find((f) => /^(CheckoutResult|CustomPage|PromoPage)-/.test(f));
if (!CHUNK) throw new Error('no hay un chunk perezoso que cambie de hash entre N y N+1');

const browser = await chromium.launch({ args: [`--host-resolver-rules=${reglasHosts()}`, `--ignore-certificate-errors-spki-list=${huellaCertificado(CERTDIR)}`] });
const resultados = {};
let port = 8470;
for (const [nombre, cfg] of Object.entries(VARIANTES)) {
  const { srv, estado } = await servidor(port);
  estado.cfg = cfg;
  const base = `https://www.rosariosportwear.com:${port}`;
  port++;
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const importar = async (page) => page.evaluate(async (u) => { try { await import(u); return 'ok'; } catch (e) { return 'error: ' + String(e.message || e).slice(0, 90); } }, `/assets/${CHUNK}`);
  const htmlIndex = async (page) => page.evaluate(() => document.querySelector('script[type=module][src*="/assets/index-"]')?.getAttribute('src'));
  const r = { chunk: CHUNK };

  // 1. deploy N
  estado.dist = DIST_N;
  let p = await ctx.newPage();
  await p.goto(base + '/', { waitUntil: 'load' });
  r.n_index = await htmlIndex(p);
  const pestañaVieja = p;

  // 2. deploy N+1; la pestaña vieja pide un chunk de N
  estado.dist = DIST_N1;
  estado.log.length = 0;
  r.n1_chunk_viejo = await importar(pestañaVieja);
  r.n1_respuesta = estado.log.find((x) => x.ruta === `/assets/${CHUNK}`) || null;

  // 3. recarga normal en N+1
  p = await ctx.newPage();
  await p.goto(base + '/', { waitUntil: 'load' });
  r.n1_index = await htmlIndex(p);
  r.n1_html_nuevo = r.n1_index !== r.n_index;
  await p.close();

  // 4. rollback a N; pestaña nueva, mismo perfil
  estado.dist = DIST_N;
  estado.log.length = 0;
  p = await ctx.newPage();
  await p.goto(base + '/', { waitUntil: 'load' });
  r.rb_index = await htmlIndex(p);
  r.rb_chunk = await importar(p);
  r.rb_chunk_pedido_a_red = estado.log.some((x) => x.ruta === `/assets/${CHUNK}`);
  await p.close();

  // 5. segunda visita en N: pedidos de /assets que salen a la red
  estado.log.length = 0;
  p = await ctx.newPage();
  await p.goto(base + '/', { waitUntil: 'load' });
  await p.waitForTimeout(300);
  r.visita2_html = estado.log.filter((x) => x.ruta === '/').length;
  r.visita2_assets_a_red = estado.log.filter((x) => x.ruta.startsWith('/assets/')).length;
  r.visita2_log = estado.log.slice();
  await p.close();
  await pestañaVieja.close();

  r.cc_asset = (await (async () => { estado.log.length = 0; const q = await ctx.newPage(); const resp = await q.goto(base + r.n_index); const v = resp.headers()['cache-control']; await q.close(); return v; })());
  r.cc_html = (await (async () => { const q = await ctx.newPage(); const resp = await q.goto(base + '/productos'); const v = resp.headers()['cache-control']; await q.close(); return v; })());
  resultados[nombre] = r;
  await ctx.close();
  srv.close();
}
await browser.close();

fs.writeFileSync(path.join(OUT, 'cache-despliegues.json'), JSON.stringify(resultados, null, 2));
console.table(Object.fromEntries(Object.entries(resultados).map(([k, r]) => [k, {
  'N+1: chunk viejo': r.n1_chunk_viejo.startsWith('ok') ? 'ok' : 'falla',
  'N+1: respuesta': r.n1_respuesta ? `${r.n1_respuesta.status} ${r.n1_respuesta.tipo?.split(';')[0]} | ${r.n1_respuesta.cc}` : '-',
  'N+1: HTML nuevo': r.n1_html_nuevo,
  'rollback: chunk': r.rb_chunk.startsWith('ok') ? 'ok' : 'FALLA',
  '2ª visita: assets a red': r.visita2_assets_a_red,
  'CC asset': r.cc_asset,
  'CC HTML': r.cc_html,
}])));
const malo = resultados.corregida;
const ok = malo.rb_chunk === 'ok' && malo.n1_html_nuevo && malo.n1_respuesta?.status === 404 && malo.n1_respuesta?.cc === 'no-store'
  && /immutable/.test(malo.cc_asset) && !/immutable/.test(malo.cc_html) && malo.visita2_assets_a_red === 0;
console.log(ok ? 'CORREGIDA: OK' : 'CORREGIDA: FALLA');
process.exit(ok ? 0 : 1);
