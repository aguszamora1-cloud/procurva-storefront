// CLARITY V1 · tag del laboratorio con una versión del script FORZADA.
//
// Para qué: Microsoft puede servirle a producción una versión de clarity.js que al
// proyecto de laboratorio todavía no le llegó (PROCEDIMIENTO.md, «Límite conocido»).
// Este servidor responde www.clarity.ms/tag/<id> con el tag REAL de Microsoft (lo pide
// en el momento) cambiando sólo la versión del script y, si se pide, el destino «report».
// El script (scripts.clarity.ms/<versión>/clarity.js) y los envíos siguen yendo a Microsoft.
//
// Uso (queda escuchando; cortar con Ctrl+C):
//   node scripts/clarity-e2e/tag-forzado.mjs <dir cert> <versión> [--report=<url>] [--log=<archivo>]
// y en las pruebas: CLARITY_E2E_TAG_FORZADO=1 (laboratorio.mjs resuelve www.clarity.ms a 127.0.0.1)
// y CLARITY_E2E_VERSION_FORZADA=<versión> (vigilancia.mjs registra esa versión y su sha256).
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';

const [CERTDIR, VERSION, ...flags] = process.argv.slice(2);
const opt = (k) => { const a = flags.find((f) => f.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
if (!CERTDIR || !/^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,4}(-[a-z0-9]{1,20})?$/.test(VERSION || '')) { console.error('uso: tag-forzado.mjs <dir cert> <versión> [--report=<url>] [--log=<archivo>]'); process.exit(2); }
const REPORT = opt('report'), LOG = opt('log');
const anotar = (o) => { const l = JSON.stringify({ t: new Date().toISOString(), ...o }); if (LOG) fs.appendFileSync(LOG, l + '\n'); console.log(l); };

function tagReal(ruta) {
  return new Promise((ok) => {
    https.get('https://www.clarity.ms' + ruta, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/147.0 Safari/537.36' }, timeout: 15000 }, (r) => {
      const b = []; r.on('data', (c) => b.push(c)); r.on('end', () => ok({ status: r.statusCode, tipo: r.headers['content-type'], texto: Buffer.concat(b).toString('utf8') }));
    }).on('error', (e) => ok({ status: 0, texto: '', error: String(e.message) })).on('timeout', function () { this.destroy(new Error('tiempo agotado')); });
  });
}

const srv = https.createServer({ key: fs.readFileSync(path.join(CERTDIR, 'lab.key')), cert: fs.readFileSync(path.join(CERTDIR, 'lab.crt')) }, async (req, res) => {
  const u = new URL(req.url, 'https://www.clarity.ms');
  if (req.method !== 'GET' || !/^\/tag\/[a-z0-9]{6,16}$/.test(u.pathname)) { res.writeHead(404); return res.end(); }
  const real = await tagReal(u.pathname);
  const m = /scripts\.clarity\.ms\/([^/"]+)\/clarity\.js/.exec(real.texto);
  if (real.status !== 200 || !m || !real.texto.includes('{"projectId"')) { anotar({ ruta: u.pathname, error: `tag real ${real.status} ${real.error || ''}` }); res.writeHead(502); return res.end(); }
  let texto = real.texto.split(`scripts.clarity.ms/${m[1]}/clarity.js`).join(`scripts.clarity.ms/${VERSION}/clarity.js`);
  const reportReal = /"report":"([^"]*)"/.exec(texto)?.[1] ?? null;
  if (REPORT) {
    texto = reportReal !== null ? texto.split(`"report":"${reportReal}"`).join(`"report":${JSON.stringify(REPORT)}`)
      : texto.replace(/\{"projectId":"([a-z0-9]+)",/, (_, p) => `{"projectId":"${p}","report":${JSON.stringify(REPORT)},`);
  }
  anotar({ ruta: u.pathname, versionReal: m[1], versionServida: VERSION, reportReal, reportServido: REPORT ?? reportReal });
  res.writeHead(200, { 'content-type': real.tipo || 'application/x-javascript', 'cache-control': 'no-store' });
  res.end(texto);
});
srv.on('error', (e) => { console.error('no se pudo escuchar en 127.0.0.1:443: ' + e.message); process.exit(1); });
srv.listen(443, '127.0.0.1', () => anotar({ evento: 'escuchando', version: VERSION, report: REPORT }));
