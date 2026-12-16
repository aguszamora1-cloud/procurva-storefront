// STOREFRONT-PERF-01 · Análisis de las filmaciones de ab-vivo.mjs (corrida 0 de cada brazo).
//
// Por perfil y página, y para cada brazo (A main, B rama, P producción):
//  - estados visuales ANTES de destapar (cuántas pantallas distintas ve el cliente mientras carga:
//    lo esperado es blanco → pantalla de carga; más estados = parpadeo);
//  - cambios visuales DESPUÉS de destapar (cuánto se sigue "completando" la pantalla y hasta cuándo);
//  - diferencia píxel a píxel de la captura final entre A y B (y A y P);
//  - una tira de cuadros por brazo (PNG) para revisarla a ojo.
//
// Uso: PLAYWRIGHT_DIR=<carpeta con node_modules/playwright> node scripts/perf/film-analisis.mjs <salida de ab-vivo>
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2];
const req = createRequire(path.join(process.env.PLAYWRIGHT_DIR || process.cwd(), 'package.json'));
const { chromium } = req('playwright');
const { PNG, jpegjs } = req('playwright-core/lib/utilsBundle');

const leerJpg = (f) => jpegjs.decode(fs.readFileSync(f), { useTArray: true });
const leerPng = (f) => PNG.sync.read(fs.readFileSync(f));

// Huella gruesa: grilla 24x24 de luminancia (para comparar cuadros entre sí sin ruido de JPEG).
function huella(img) {
  const G = 24, out = new Float32Array(G * G);
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    let s = 0, n = 0;
    const x0 = Math.floor((gx * img.width) / G), x1 = Math.floor(((gx + 1) * img.width) / G);
    const y0 = Math.floor((gy * img.height) / G), y1 = Math.floor(((gy + 1) * img.height) / G);
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const i = (y * img.width + x) * 4;
      s += 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2]; n++;
    }
    out[gy * G + gx] = n ? s / n : 0;
  }
  return out;
}
// Distancia: fracción de celdas que cambian más de 6 niveles de luminancia.
const distancia = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 6) d++; return d / a.length; };
const esBlanco = (h) => h.every((v) => v > 247);

// Píxeles distintos entre dos PNG del mismo tamaño (umbral 32 por canal).
function difPixeles(fa, fb) {
  const a = leerPng(fa), b = leerPng(fb);
  if (a.width !== b.width || a.height !== b.height) return { distintos: null, nota: `tamaños distintos ${a.width}x${a.height} / ${b.width}x${b.height}` };
  let d = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (Math.abs(a.data[i] - b.data[i]) > 32 || Math.abs(a.data[i + 1] - b.data[i + 1]) > 32 || Math.abs(a.data[i + 2] - b.data[i + 2]) > 32) d++;
  }
  return { distintos: +((100 * d) / (a.width * a.height)).toFixed(2) };
}

function analizarBrazo(dir) {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'cuadros.json'), 'utf8'));
  const cuadros = meta.cuadros.sort((a, b) => a.t - b.t).map((c) => ({ ...c, h: huella(leerJpg(path.join(dir, c.archivo))) }));
  const antes = cuadros.filter((c) => c.t < meta.destapado);
  const despues = cuadros.filter((c) => c.t >= meta.destapado);
  // Estados distintos antes de destapar (cuadros consecutivos que cambian más de un 5 %).
  const estadosAntes = [];
  for (const c of antes) {
    const prev = estadosAntes[estadosAntes.length - 1];
    if (!prev || distancia(prev.h, c.h) > 0.05) estadosAntes.push(c);
  }
  // Después de destapar: cambios grandes (>5 %) y el último momento en que algo cambió.
  let cambios = 0, ultimoCambio = meta.destapado, prev = antes[antes.length - 1];
  const hitos = [];
  for (const c of despues) {
    if (prev && distancia(prev.h, c.h) > 0.05) { cambios++; ultimoCambio = c.t; hitos.push(c); }
    prev = c;
  }
  return {
    destapado: meta.destapado, lcp: meta.lcp,
    estadosAntes: estadosAntes.map((c) => `${c.t}${esBlanco(c.h) ? ' blanco' : ''}`),
    cambiosDespues: cambios, estableDesde: ultimoCambio,
    seleccion: [
      ...estadosAntes.slice(-2),
      ...(despues[0] ? [despues[0]] : []),
      ...[300, 1000, 2000].map((d) => despues.filter((c) => c.t <= meta.destapado + d).pop()).filter(Boolean),
      ...(cuadros.length ? [cuadros[cuadros.length - 1]] : []),
    ].filter((c, i, arr) => arr.findIndex((x) => x.archivo === c.archivo) === i).map((c) => ({ t: c.t, archivo: c.archivo })),
  };
}

const informe = [];
const browser = await chromium.launch();
const pagina = await browser.newPage({ viewport: { width: 1800, height: 900 } });
const filmDir = path.join(BASE, 'film');
for (const perfil of fs.readdirSync(filmDir)) {
  for (const pag of fs.readdirSync(path.join(filmDir, perfil))) {
    const dirPag = path.join(filmDir, perfil, pag);
    const brazos = fs.readdirSync(dirPag).filter((b) => fs.existsSync(path.join(dirPag, b, 'cuadros.json'))).sort();
    const fila = { perfil, pagina: pag };
    for (const b of brazos) fila[b] = analizarBrazo(path.join(dirPag, b));
    if (brazos.includes('A') && brazos.includes('B')) fila.finalAvsB = difPixeles(path.join(dirPag, 'A', 'final.png'), path.join(dirPag, 'B', 'final.png'));
    if (brazos.includes('A') && brazos.includes('P')) fila.finalAvsP = difPixeles(path.join(dirPag, 'A', 'final.png'), path.join(dirPag, 'P', 'final.png'));
    informe.push(fila);
    // Tira de cuadros: una fila por brazo, con el tiempo de cada cuadro.
    const alto = perfil === 'celular' ? 300 : 190;
    const html = `<html><body style="margin:0;font:12px sans-serif;background:#eee">${brazos.map((b) => `
      <div style="display:flex;gap:6px;padding:6px;align-items:flex-start"><div style="width:70px;font-weight:bold">${b === 'A' ? 'A main' : b === 'B' ? 'B rama' : 'P prod'}<br>destapa ${fila[b].destapado} ms</div>
      ${fila[b].seleccion.map((c) => `<figure style="margin:0;text-align:center"><img style="height:${alto}px;border:${c.t >= fila[b].destapado ? '2px solid #0a0' : '2px solid #999'}" src="file:///${path.resolve(dirPag, b, c.archivo).replace(/\\/g, '/')}"><figcaption>${c.t} ms</figcaption></figure>`).join('')}</div>`).join('')}</body></html>`;
    const htmlFile = path.join(dirPag, 'tira.html');
    fs.writeFileSync(htmlFile, html);
    await pagina.goto('file:///' + path.resolve(htmlFile).replace(/\\/g, '/'));
    await pagina.screenshot({ path: path.join(dirPag, 'tira.png'), fullPage: true });
  }
}
await browser.close();
fs.writeFileSync(path.join(BASE, 'film-analisis.json'), JSON.stringify(informe, null, 2));
for (const f of informe) {
  console.log(`\n${f.perfil} · ${f.pagina}`);
  for (const b of ['A', 'B', 'P']) if (f[b]) console.log(`  ${b}: destapa ${f[b].destapado} · antes [${f[b].estadosAntes.join(' → ')}] · después ${f[b].cambiosDespues} cambios, estable desde ${f[b].estableDesde}`);
  if (f.finalAvsB) console.log(`  final A vs B: ${JSON.stringify(f.finalAvsB)} · A vs P: ${JSON.stringify(f.finalAvsP)}`);
}
