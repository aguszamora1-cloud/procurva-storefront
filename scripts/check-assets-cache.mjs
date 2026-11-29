// Verificación posterior al build: la caché inmutable de /assets (vercel.json)
// sólo es segura si TODO lo que se publica en /assets tiene hash en el nombre
// y si un archivo faltante nunca se responde con algo guardable.
//
// Falla el build si:
//   1. hay en dist/assets un archivo sin hash de contenido en el nombre;
//   2. existe public/assets (Vite lo copia tal cual, sin hash);
//   3. alguna regla de headers pone "immutable" fuera de /assets/(.*);
//   4. el primer rewrite no manda /assets faltantes a /api/asset-faltante,
//      o esa función no responde 404 + no-store;
//   5. falta dist/app.html o quedó dist/index.html.
//
// Uso: node scripts/check-assets-cache.mjs [carpetaDist]
import fs from 'node:fs';
import path from 'node:path';

const dist = process.argv[2] || 'dist';
const errores = [];
const HASH = /-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/;

const assets = path.join(dist, 'assets');
if (!fs.existsSync(assets)) errores.push(`no existe ${assets}`);
else {
  for (const f of fs.readdirSync(assets, { recursive: true })) {
    const p = path.join(assets, f);
    if (fs.statSync(p).isFile() && !HASH.test(path.basename(f))) errores.push(`sin hash en /assets: ${f}`);
  }
}
if (fs.existsSync('public/assets')) errores.push('existe public/assets: esos archivos se publican sin hash y quedarían inmutables');

const cfg = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
for (const regla of cfg.headers || []) {
  for (const h of regla.headers || []) {
    if (/immutable/i.test(h.value) && regla.source !== '/assets/(.*)') errores.push(`immutable fuera de /assets: ${regla.source}`);
  }
}
const primero = (cfg.rewrites || [])[0];
if (!primero || primero.source !== '/assets/:path*' || primero.destination !== '/api/asset-faltante') {
  errores.push('el primer rewrite tiene que ser /assets/:path* → /api/asset-faltante (antes del catch-all de la SPA)');
}
const fn = fs.existsSync('api/asset-faltante.ts') ? fs.readFileSync('api/asset-faltante.ts', 'utf8') : '';
if (!/status\(404\)/.test(fn) || !/'no-store'/.test(fn)) errores.push('api/asset-faltante.ts tiene que responder 404 con Cache-Control no-store');

if (!fs.existsSync(path.join(dist, 'app.html'))) errores.push('falta dist/app.html');
if (fs.existsSync(path.join(dist, 'index.html'))) errores.push('quedó dist/index.html (el HTML no tiene que ser estático en "/")');

if (errores.length) {
  console.error('check:assets-cache FALLÓ\n - ' + errores.join('\n - '));
  process.exit(1);
}
console.log(`check:assets-cache OK (${fs.readdirSync(assets).length} archivos con hash en ${assets})`);
