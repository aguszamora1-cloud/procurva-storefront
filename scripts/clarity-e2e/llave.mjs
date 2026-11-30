// CLARITY-1C.4 · pruebas en navegador del apagado de emergencia (llave de la tienda).
//
// Uso: node scripts/clarity-e2e/llave.mjs <dir dists> <dir HAR> <dir cert> <dir salida>
// <dir dists>: dist-B (rama, build apagado) y dist-C (rama, laboratorio RSW).
// Clarity es el DOBLE del laboratorio: nunca sale nada. La llave
// (settings.clarity del payload) la pone el laboratorio en cada respuesta.
import fs from 'node:fs';
import path from 'node:path';
import { chromium, servir, cargarHars, contexto, abrir, esperarCarga, diag, tieneTag } from './comun.mjs';

const [DISTS, HARDIR, CERTDIR, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const PUERTOS = { B: 8454, C: 8455 };
const servidores = [];
for (const [v, p] of Object.entries(PUERTOS)) servidores.push(await servir(path.join(DISTS, `dist-${v}`), p, cert));
const hars = cargarHars(HARDIR);
const MAP = ['www.rosariosportwear.com', 'rosariosportwear.procurva.app'].map((h) => `MAP ${h} 127.0.0.1`).join(', ');
const browser = await chromium.launch({ args: [`--host-resolver-rules=${MAP}`] });
const url = (v, ruta = '/') => `https://www.rosariosportwear.com:${PUERTOS[v]}${ruta}`;

const resultados = [];
async function caso(nombre, fn) {
  const t0 = Date.now();
  try {
    const detalle = await fn();
    resultados.push({ nombre, ok: true, ms: Date.now() - t0, detalle: detalle ?? null });
    console.log(`ok    ${nombre}`);
  } catch (e) {
    resultados.push({ nombre, ok: false, ms: Date.now() - t0, error: String(e?.stack || e).slice(0, 1500) });
    console.log(`FALLA ${nombre}\n      ${String(e?.message || e).split('\n')[0]}`);
  }
}
const cierto = (c, m) => { if (!c) throw new Error(m); };
const tiendaPintada = (page) => page.locator('header').first().isVisible().catch(() => false);
const AVISO = 'section[data-pc-aviso-privacidad]';

await caso('L1 control: con la llave "activo" y consentimiento, Clarity carga una vez', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C'));
  await esperarCarga(page);
  cierto(await tieneTag(page), 'no cargó');
  cierto(registro.tag.length === 1, `pedidos del tag: ${registro.tag.length}`);
  const d = await diag(page);
  await ctx.close();
  return d;
});

for (const [nombre, llave] of [['sin el campo', null], ['"apagado"', 'apagado'], ['"Activo" (mayúscula)', 'Activo'], ['true', true]]) {
  await caso(`L2 llave ${nombre}: no carga y la tienda funciona igual`, async () => {
    const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted', llave });
    const page = await ctx.newPage();
    await abrir(page, url('C'));
    await esperarCarga(page);
    cierto(!(await tieneTag(page)), 'cargó');
    cierto(registro.tag.length === 0, `pedidos del tag: ${registro.tag.length}`);
    cierto(await tiendaPintada(page), 'la tienda no pintó');
    const d = await diag(page);
    cierto(d?.motivo === 'llave_cerrada' && d?.llave === 'cerrada', `diag: ${JSON.stringify(d)}`);
    cierto(registro.erroresPagina.length === 0, `errores: ${registro.erroresPagina.join(' | ')}`);
    await ctx.close();
    return d;
  });
}

await caso('L3 apagado en caliente: se cierra la llave y la próxima carga ya no trae Clarity (con caché de la tienda)', async () => {
  let llave = 'activo';
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted', llave: () => llave });
  const page = await ctx.newPage();
  await abrir(page, url('C'));
  await esperarCarga(page);
  cierto(await tieneTag(page), 'antes del apagado no cargó');
  const cache = await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('procurva_store_config')).length);
  cierto(cache > 0, 'no hay caché de la tienda: la prueba no cubre ese camino');
  llave = 'apagado'; // un solo UPDATE en la base, sin deploy
  const antes = registro.tag.length;
  await page.reload({ waitUntil: 'load' });
  await esperarCarga(page);
  cierto(!(await tieneTag(page)), 'después del apagado cargó');
  cierto(registro.tag.length === antes, `pedidos del tag después: ${registro.tag.length - antes}`);
  await abrir(page, url('C', '/productos'));
  await esperarCarga(page);
  cierto(!(await tieneTag(page)), 'cargó en otra ruta');
  cierto(await tiendaPintada(page), 'la tienda no pintó');
  await ctx.close();
  return { cacheDeLaTienda: cache, pedidosTagDespues: registro.tag.length - antes };
});

await caso('L4 RPC caída con la tienda en caché: la tienda pinta y Clarity no carga', async () => {
  let falla = false;
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted', rpcTiendaFalla: () => falla });
  const page = await ctx.newPage();
  await abrir(page, url('C'));
  await esperarCarga(page);
  cierto(await tieneTag(page), 'control: no cargó');
  falla = true;
  const antes = registro.tag.length;
  await page.reload({ waitUntil: 'load' });
  await esperarCarga(page);
  cierto(await tiendaPintada(page), 'la tienda no pintó desde la caché');
  cierto(!(await tieneTag(page)), 'cargó sin payload fresco');
  cierto(registro.tag.length === antes, 'pidió el tag');
  const d = await diag(page);
  cierto(d?.llave === 'cerrada', `diag: ${JSON.stringify(d)}`);
  await ctx.close();
  return d;
});

await caso('L5 la llave llega tarde (Supabase lento, caché presente): Clarity espera y carga una sola vez', async () => {
  const c2 =await contexto(browser, { hars, consentimiento: 'granted', latenciaSupabase: 3000 });
  const p2 = await c2.ctx.newPage();
  await abrir(p2, url('C'));
  await p2.waitForTimeout(1200);
  const temprano = await diag(p2);
  await p2.waitForTimeout(7000);
  cierto(await tieneTag(p2), 'no cargó al llegar la llave');
  cierto(c2.registro.tag.length === 1, `pedidos del tag: ${c2.registro.tag.length}`);
  // Con caché de la tienda: recarga, el primer pintado sale de sessionStorage y la llave llega 3 s después.
  const antes = c2.registro.tag.length;
  await p2.reload({ waitUntil: 'load' });
  await p2.waitForTimeout(1500);
  const conCache = await diag(p2);
  cierto(conCache?.llave === 'sin_respuesta' && !(await tieneTag(p2)), `con caché cargó antes de la llave: ${JSON.stringify(conCache)}`);
  await p2.waitForTimeout(7000);
  cierto(await tieneTag(p2), 'no cargó al llegar la llave con caché');
  cierto(c2.registro.tag.length - antes === 1, `pedidos del tag con caché: ${c2.registro.tag.length - antes}`);
  await c2.ctx.close();
  return { temprano, conCache, pedidos: c2.registro.tag.length };
});

// V1: el pie y el aviso dependen de la respuesta del servidor. Un host sin Clarity
// (llave cerrada) no muestra nada de Clarity: ni aviso, ni enlace en el pie, ni tag.
await caso('L6 llave cerrada: ni aviso ni enlace de Clarity en el pie, y no carga', async () => {
  const { ctx, registro } = await contexto(browser, { hars, llave: null, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C'));
  await page.waitForTimeout(3500);
  cierto(!(await page.locator(AVISO).isVisible().catch(() => false)), 'el aviso apareció con la llave cerrada');
  await page.locator('footer').first().scrollIntoViewIfNeeded().catch(() => {});
  const pie = await page.locator('footer button').filter({ hasText: /Preferencias de privacidad/ }).count();
  cierto(pie === 0, 'el pie ofrece preferencias de Clarity en un host sin Clarity');
  cierto(!(await tieneTag(page)) && registro.tag.length === 0, 'pidió el tag');
  cierto(registro.clarityRpc.length >= 1, 'no consultó al servidor');
  await ctx.close();
});

await caso('L7 control con llave "activo" y sin consentimiento: el aviso aparece solo', async () => {
  const { ctx } = await contexto(browser, { hars });
  const page = await ctx.newPage();
  await abrir(page, url('C'));
  await page.locator(AVISO).waitFor({ state: 'visible', timeout: 15000 });
  await ctx.close();
});

await caso('L8 build apagado (dist-B) con la llave "activo": no carga ni muestra el aviso', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('B'));
  await esperarCarga(page);
  cierto(!(await tieneTag(page)) && registro.tag.length === 0, 'cargó');
  cierto(!(await page.locator(AVISO).count()), 'hay aviso');
  cierto((await diag(page)) === null, 'instaló el diagnóstico');
  await ctx.close();
});

await browser.close();
for (const s of servidores) s.close();
const bien = resultados.filter((r) => r.ok).length;
fs.writeFileSync(path.join(OUT, 'resultado-llave.json'), JSON.stringify({ fecha: new Date().toISOString(), bien, total: resultados.length, resultados }, null, 2));
console.log(`\n${bien}/${resultados.length} · LLAVE E2E`);
process.exit(bien === resultados.length ? 0 : 1);
