// CLARITY-1B · laboratorio SIN interceptar pedidos del navegador.
//
// Playwright desactiva la caché HTTP cuando hay rutas interceptadas (ctx.route),
// así que para medir la recarga completa con caché real todo se resuelve con
// servidores locales y mapeo de dominios:
//   - la tienda (dist) en los hosts reales, con encabezados de caché elegibles;
//   - supabase.lab.test: simulador de Supabase que reproduce los HAR grabados
//     (lecturas) y responde 200 a storefront-track / track-event sin salir;
//   - opcional: www.clarity.ms / z.clarity.ms con un doble de Clarity.
// El build tiene que hacerse con VITE_SUPABASE_URL=https://supabase.lab.test:<puerto>.
//
// También sirve de forma independiente para el laboratorio con Clarity real o
// con un iPhone (ver CLARITY1B_LABORATORIO.md):
//   node scripts/clarity-e2e/laboratorio.mjs <dist> <dir HAR> <dir cert> [puerto tienda] [puerto supabase]
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { conLlave, servir } from './comun.mjs';
import { esSintetica, tiendaSintetica } from './tienda-sintetica.mjs';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
  'access-control-allow-headers': 'apikey, authorization, content-type, x-client-info, prefer, accept-profile, content-profile, range',
  'access-control-max-age': '3600',
};

/** Índice de los HAR por método + ruta + query + cuerpo (sin el host real). */
export function indiceHar(dir) {
  if (esSintetica(dir)) return tiendaSintetica();
  const mapa = new Map();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.har'))) {
    for (const e of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).log.entries) {
      const u = new URL(e.request.url);
      const clave = `${e.request.method} ${u.pathname}${u.search} ${e.request.postData?.text ?? ''}`;
      if (!mapa.has(clave)) mapa.set(clave, e.response);
    }
  }
  return mapa;
}

/**
 * Simulador de Supabase. `log` recibe cada pedido (para medir y para no enviar nada real).
 * `opciones.llave`: settings.clarity del payload de la tienda ('activo' por defecto,
 * o LAB_LLAVE_CLARITY, vacía = sin el campo). Puede ser una función.
 */
export function simuladorSupabase(port, cert, hars, log = [], opciones = {}) {
  const llave = () => {
    const v = typeof opciones.llave === 'function' ? opciones.llave() : opciones.llave;
    if (v !== undefined) return v;
    const e = process.env.LAB_LLAVE_CLARITY;
    return e === undefined ? undefined : e === '' ? null : e;
  };
  const srv = https.createServer({ key: fs.readFileSync(cert.key), cert: fs.readFileSync(cert.crt) }, (req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    let cuerpo = '';
    req.on('data', (c) => (cuerpo += c));
    req.on('end', () => {
      const u = new URL(req.url, 'https://x');
      const t = Date.now();
      if (/\/functions\/v1\/(storefront-track|track-event)/.test(u.pathname)) {
        log.push({ t, tipo: 'track', url: u.pathname, cuerpo });
        res.writeHead(200, { ...CORS, 'content-type': 'application/json' });
        return res.end('{}');
      }
      // CLARITY V1: clarity_config_tienda (única fuente de activación), como la base:
      // {p} sólo para los hosts minoristas de RSW con la llave del laboratorio activa.
      if (/\/rpc\/clarity_config_tienda$/.test(u.pathname)) {
        let host = null;
        try { host = JSON.parse(cuerpo || '{}').p_host ?? null; } catch {}
        log.push({ t, tipo: 'clarity', url: u.pathname, host });
        const v = llave();
        const activa = v === undefined || v === 'activo';
        const hosts = (process.env.LAB_HOSTS_CLARITY || 'www.rosariosportwear.com,rosariosportwear.procurva.app').split(',');
        const p = opciones.proyecto || process.env.CLARITY_E2E_PROYECTO || 'labprueba01';
        res.writeHead(200, { ...CORS, 'content-type': 'application/json' });
        return res.end(JSON.stringify(activa && hosts.includes(host) ? { p } : null));
      }
      const r = hars.get(`${req.method} ${u.pathname}${u.search} ${cuerpo}`);
      log.push({ t, tipo: r ? 'supabase' : 'faltante', url: u.pathname, ...(r ? {} : { metodo: req.method, search: u.search, cuerpo: cuerpo.slice(0, 300) }) });
      if (!r) { res.writeHead(404, { ...CORS, 'content-type': 'application/json' }); return res.end('{"message":"no grabado"}'); }
      let body = r.content?.text ?? '';
      if (r.content?.encoding === 'base64') body = Buffer.from(body, 'base64');
      if (/\/rpc\/get_storefront_by_/.test(u.pathname)) {
        try {
          body = JSON.stringify(conLlave(JSON.parse(String(body)), llave()));
        } catch {
          /* respuesta no JSON: se sirve tal cual */
        }
      }
      res.writeHead(r.status, { ...CORS, 'content-type': r.content?.mimeType || 'application/json' });
      res.end(body);
    });
  });
  return new Promise((ok) => srv.listen(port, process.env.LAB_HOST_BIND || '127.0.0.1', () => ok(srv)));
}

/**
 * Páginas SÓLO del laboratorio (nunca existen en la tienda): fijan el consentimiento
 * en un dispositivo físico mientras el aviso de privacidad no esté programado.
 */
export function paginasLaboratorio(req, res) {
  const u = new URL(req.url, 'https://x');
  const estado = u.pathname === '/__lab/aceptar' ? 'granted' : u.pathname === '/__lab/rechazar' ? 'denied' : null;
  if (!estado) return false;
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Laboratorio</title><p style="font:16px system-ui;padding:24px">Laboratorio: consentimiento = <b>${estado}</b>. Volviendo a la tienda…</p><script>localStorage.setItem('pc_consent',JSON.stringify({v:1,c:{comportamiento:{e:'${estado}',aviso: 3, ts:Date.now()}}}));setTimeout(function(){location.replace('/')},800)</script>`);
  return true;
}

/** Reglas de resolución para Chromium: hosts del laboratorio a 127.0.0.1, el resto sensible a ninguna parte. */
export function reglasHosts({ tienda = ['www.rosariosportwear.com', 'rosariosportwear.procurva.app', 'mayoristarosario.procurva.app', 'indumentaria-vr.procurva.app'], dobleClarity = false } = {}) {
  const r = [...tienda.map((h) => `MAP ${h} 127.0.0.1`), 'MAP supabase.lab.test 127.0.0.1'];
  // Nada real: ni Supabase de producción, ni Google, ni Meta, ni fuentes externas.
  for (const h of ['*.supabase.co', '*.google-analytics.com', '*.googletagmanager.com', '*.doubleclick.net', '*.googleadservices.com', '*.facebook.com', '*.facebook.net', 'fonts.googleapis.com', 'fonts.gstatic.com', '*.tiktok.com'])
    r.push(`MAP ${h} ~NOTFOUND`);
  if (dobleClarity) r.push('MAP www.clarity.ms 127.0.0.1', 'MAP *.clarity.ms 127.0.0.1', 'MAP c.bing.com 127.0.0.1');
  // Versión forzada del script (tag-forzado.mjs): sólo el tag pasa por el servidor local.
  else if (process.env.CLARITY_E2E_TAG_FORZADO) r.push('MAP www.clarity.ms 127.0.0.1');
  return r.join(', ');
}

// ── Uso independiente ────────────────────────────────────────────────────────
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [dist, harDir, certDir, pTienda = '8443', pSupa = '8460'] = process.argv.slice(2);
  const cert = { key: path.join(certDir, 'lab.key'), crt: path.join(certDir, 'lab.crt') };
  const log = [];
  await servir(path.resolve(dist), Number(pTienda), cert, 'vercel', paginasLaboratorio);
  await simuladorSupabase(Number(pSupa), cert, indiceHar(harDir), log);
  console.log(`Tienda: https://<host del laboratorio>:${pTienda}  ·  Supabase simulado: https://supabase.lab.test:${pSupa}`);
  console.log('Ctrl+C para cortar. Los envíos de analítica quedan en el registro local, nunca salen.');
  setInterval(() => {
    const faltan = log.filter((l) => l.tipo === 'faltante').length;
    if (faltan) console.log(`pedidos no grabados hasta ahora: ${faltan}`);
  }, 30000).unref();
}

/**
 * Huella SPKI del certificado del laboratorio, para Chromium
 * (--ignore-certificate-errors-spki-list). Con ignoreHTTPSErrors Chromium acepta
 * la conexión pero NO guarda nada en la caché HTTP (todo vuelve con 200): las
 * pruebas de caché tienen que confiar en el certificado, no ignorar el error.
 */
export function huellaCertificado(certDir) {
  const x = new crypto.X509Certificate(fs.readFileSync(path.join(certDir, 'lab.crt')));
  return crypto.createHash('sha256').update(x.publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
}
