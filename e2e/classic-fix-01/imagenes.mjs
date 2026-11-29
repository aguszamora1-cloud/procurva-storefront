/**
 * Fotos sintéticas para las pruebas (degradé + rótulo con la medida). Se dibujan
 * con un canvas en un navegador headless: nada de fotos reales en el repo.
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PW_DIR = process.env.PW_DIR || path.resolve(HERE, '../..');
const { chromium } = createRequire(path.join(PW_DIR, 'package.json'))('playwright');

let browserP = null;
const cache = new Map();

export async function imagen(w, h, rotulo, tono = 210) {
  const key = `${w}x${h}:${rotulo}:${tono}`;
  if (cache.has(key)) return cache.get(key);
  browserP ??= chromium.launch();
  const b = await browserP;
  const page = await b.newPage({ viewport: { width: w, height: h } });
  await page.setContent(
    `<body style="margin:0"><div style="width:${w}px;height:${h}px;background:linear-gradient(135deg,hsl(${tono},25%,35%),hsl(${tono + 40},30%,70%));display:flex;align-items:center;justify-content:center;font:700 ${Math.round(Math.min(w, h) / 10)}px sans-serif;color:#fff">${rotulo} ${w}×${h}</div></body>`,
  );
  const buf = await page.screenshot({ type: 'jpeg', quality: 70 });
  await page.close();
  cache.set(key, buf);
  return buf;
}

export async function cerrarImagenes() {
  if (browserP) await (await browserP).close();
  browserP = null;
}
