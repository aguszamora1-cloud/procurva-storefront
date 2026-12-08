#!/usr/bin/env node
/**
 * LEG · Sirve un build de producción (dist/) como lo hace Vercel para la tienda: primero
 * el archivo; si no existe, el documento de la SPA (app.html). Con gzip, para que los
 * tiempos se parezcan a producción. Sólo para las mediciones de e2e/leg-integ (J4).
 *
 *   node e2e/leg-integ/servir-dist.mjs <carpeta dist> <puerto>
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';

const [dir, puerto] = [path.resolve(process.argv[2] ?? 'dist'), Number(process.argv[3] ?? 5411)];
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' };
const cache = new Map();

http.createServer((req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let archivo = path.join(dir, ruta);
  if (!archivo.startsWith(dir) || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) {
    if (ruta.startsWith('/assets/')) { res.writeHead(404); return res.end(); }
    archivo = path.join(dir, 'app.html');
  }
  let c = cache.get(archivo);
  if (!c) {
    const crudo = fs.readFileSync(archivo);
    const texto = /\.(html|js|css|svg|json)$/.test(archivo);
    c = { cuerpo: texto ? zlib.gzipSync(crudo) : crudo, gzip: texto, tipo: TIPOS[path.extname(archivo)] ?? 'application/octet-stream' };
    cache.set(archivo, c);
  }
  res.writeHead(200, { 'content-type': c.tipo, ...(c.gzip ? { 'content-encoding': 'gzip' } : {}), 'cache-control': archivo.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' });
  res.end(c.cuerpo);
}).listen(puerto, '127.0.0.1', () => console.log(`dist ${dir} en http://127.0.0.1:${puerto}`));
