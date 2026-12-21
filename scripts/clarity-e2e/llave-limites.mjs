// CLARITY · límites del apagado de emergencia: qué pasa con lo que YA está abierto.
//
// Complementa llave.mjs (L1–L8, documentos nuevos). Acá se mide, sin prometer nada:
//   L9  sesión con Clarity cargado + apagado + navegación por la SPA
//   L10 pestaña en segundo plano durante el apagado
//   L11 página restaurada con «Atrás» (caché de ida y vuelta) después del apagado
//   L12 sin conexión durante el apagado y vuelta de la conexión
//   L13 orden en un documento nuevo: el tag nunca se pide antes de la llave
// Clarity es el DOBLE del laboratorio (nunca sale nada). La llave la pone el laboratorio.
//
// Uso: node scripts/clarity-e2e/llave-limites.mjs <dir dists> <dir HAR o sintetica> <dir cert> <dir salida>
// <dir dists>: dist-C (rama, laboratorio RSW).
import fs from 'node:fs';
import path from 'node:path';
import { chromium, servir, cargarHars, contexto as contextoBase, abrir, esperarCarga, tieneTag } from './comun.mjs';

// Los HAR anteriores a B2 no tienen la RPC del gestor. Sin configuración
// el piloto acotado impide cargar incluso al simular una elección vigente.
async function contexto(navegador, opciones) {
  const lab = await contextoBase(navegador, opciones);
  await lab.ctx.route(/\/rest\/v1\/rpc\/leg_consent_config(?:\?|$)/, r => r.fulfill({
    json: { gestor:true, modo:'activo', version:2, vigencia_dias:182,
      categorias:['analitica','comportamiento','publicidad'], analitica_propia:'requiere_consentimiento' },
  }));
  return lab;
}

const [DISTS, HARDIR, CERTDIR, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const PUERTO = 8458;
const servidores = [await servir(path.join(DISTS, 'dist-C'), PUERTO, cert)];
const hars = cargarHars(HARDIR);
const MAP = ['www.rosariosportwear.com', 'rosariosportwear.procurva.app'].map((h) => `MAP ${h} 127.0.0.1`).join(', ');
const browser = await chromium.launch({ args: [`--host-resolver-rules=${MAP}, MAP * ~NOTFOUND`] });
const url = (ruta = '/', host = 'www.rosariosportwear.com') => `https://${host}:${PUERTO}${ruta}`;

const resultados = [];
async function caso(nombre, fn) {
  const t0 = Date.now();
  try {
    const detalle = await fn();
    resultados.push({ nombre, ok: true, ms: Date.now() - t0, detalle: detalle ?? null });
    console.log(`ok    ${nombre}${detalle?.resumen ? ' · ' + detalle.resumen : ''}`);
  } catch (e) {
    resultados.push({ nombre, ok: false, ms: Date.now() - t0, error: String(e?.stack || e).slice(0, 1500) });
    console.log(`FALLA ${nombre}\n      ${String(e?.message || e).split('\n')[0]}`);
  }
}
const cierto = (c, m) => { if (!c) throw new Error(m); };
/** Envíos del doble de Clarity hechos por una página concreta, con hora. */
function enviosDe(page) {
  const lista = [];
  page.on('request', (r) => { if (/clarity\.ms\/collect/.test(r.url())) lista.push(Date.now()); });
  return lista;
}
const recientes = (lista, desde) => lista.filter((t) => t >= desde).length;
const irPorSpa = async (page, ruta) => {
  await page.evaluate((r) => { history.pushState({}, '', r); dispatchEvent(new PopStateEvent('popstate')); }, ruta);
  await page.waitForTimeout(1500);
};

await caso('L9 sesión con Clarity + apagado + navegación por la SPA: sigue hasta la próxima carga completa', async () => {
  let llave = 'activo';
  const { ctx } = await contexto(browser, { hars, consentimiento: 'granted', llave: () => llave });
  const page = await ctx.newPage();
  const envios = enviosDe(page);
  await abrir(page, url('/')); await esperarCarga(page);
  cierto(await tieneTag(page), 'no cargó antes del apagado');
  llave = 'apagado';
  const tApagado = Date.now();
  await irPorSpa(page, '/productos');
  await irPorSpa(page, '/');
  await page.waitForTimeout(3000);
  const sigue = await tieneTag(page);
  const enviosTrasApagado = recientes(envios, tApagado);
  await page.reload({ waitUntil: 'load' }); await esperarCarga(page);
  const tRecarga = Date.now();
  await page.waitForTimeout(3000);
  const despuesDeRecargar = await tieneTag(page);
  cierto(!despuesDeRecargar && recientes(envios, tRecarga) === 0, 'después de recargar siguió');
  await ctx.close();
  return { sigueTrasNavegarPorSpa: sigue, enviosTrasApagadoAntesDeRecargar: enviosTrasApagado, despuesDeRecargar, resumen: `por SPA sigue=${sigue} (${enviosTrasApagado} envíos), tras recargar=${despuesDeRecargar}` };
});

await caso('L10 pestaña en segundo plano durante el apagado: sigue hasta su próxima carga completa', async () => {
  let llave = 'activo';
  const { ctx } = await contexto(browser, { hars, consentimiento: 'granted', llave: () => llave });
  const atras = await ctx.newPage();
  const envios = enviosDe(atras);
  await abrir(atras, url('/')); await esperarCarga(atras);
  cierto(await tieneTag(atras), 'no cargó');
  llave = 'apagado';
  const tApagado = Date.now();
  const frente = await ctx.newPage();
  await frente.bringToFront();
  await abrir(frente, url('/productos'));
  await esperarCarga(frente);
  await frente.waitForTimeout(4000);
  const frenteCarga = await tieneTag(frente);
  const atrasSigue = await tieneTag(atras);
  const enviosAtras = recientes(envios, tApagado);
  await atras.bringToFront(); await atras.reload({ waitUntil: 'load' }); await esperarCarga(atras);
  const atrasTrasRecargar = await tieneTag(atras);
  cierto(!frenteCarga, 'la pestaña nueva cargó con la llave cerrada');
  cierto(!atrasTrasRecargar, 'la pestaña de atrás siguió después de recargar');
  await ctx.close();
  return { pestañaNuevaCarga: frenteCarga, pestañaDeAtrasSigue: atrasSigue, enviosDeAtrasTrasApagado: enviosAtras, atrasTrasRecargar, resumen: `nueva=${frenteCarga}, atrás sigue=${atrasSigue} (${enviosAtras} envíos), atrás tras recargar=${atrasTrasRecargar}` };
});

await caso('L11 página restaurada con «Atrás» después del apagado', async () => {
  let llave = 'activo';
  // Playwright apaga la caché de ida y vuelta (--disable-back-forward-cache): acá se lanza sin esa bandera.
  const conBfcache = await chromium.launch({ args: [`--host-resolver-rules=${MAP}, MAP * ~NOTFOUND`], ignoreDefaultArgs: ['--disable-back-forward-cache'] });
  const { ctx } = await contexto(conBfcache, { hars, consentimiento: 'granted', llave: () => llave });
  await ctx.addInitScript(() => addEventListener('pageshow', (e) => { if (e.persisted) window.__restaurada = true; }));
  const page = await ctx.newPage();
  await abrir(page, url('/')); await esperarCarga(page);
  cierto(await tieneTag(page), 'no cargó');
  // Sale a otro host (fuera del piloto) por carga completa y vuelve con «Atrás».
  await page.goto(url('/', 'rosariosportwear.procurva.app'), { waitUntil: 'load' });
  llave = 'apagado';
  await page.waitForTimeout(1500);
  await page.goBack({ waitUntil: 'load' });
  await page.waitForTimeout(3000);
  const restaurada = await page.evaluate(() => !!window.__restaurada).catch(() => false);
  const presente = await tieneTag(page);
  // Si restauró desde la caché, Clarity sigue (llave en memoria). Si recargó, no tiene que estar.
  cierto(restaurada || !presente, 'recargó y aun así cargó con la llave cerrada');
  await page.reload({ waitUntil: 'load' }); await esperarCarga(page);
  cierto(!(await tieneTag(page)), 'tras recargar siguió');
  await ctx.close();
  await conBfcache.close();
  return { restauradaDesdeCache: restaurada, clarityPresenteAlVolver: presente, resumen: `restaurada=${restaurada}, Clarity al volver=${presente}` };
});

await caso('L12 sin conexión durante el apagado: al volver la conexión sigue hasta la próxima carga completa', async () => {
  let llave = 'activo';
  const { ctx } = await contexto(browser, { hars, consentimiento: 'granted', llave: () => llave });
  const page = await ctx.newPage();
  const envios = enviosDe(page);
  await abrir(page, url('/')); await esperarCarga(page);
  cierto(await tieneTag(page), 'no cargó');
  await ctx.setOffline(true);
  llave = 'apagado';
  await page.waitForTimeout(3000);
  await ctx.setOffline(false);
  const tVuelta = Date.now();
  await page.waitForTimeout(4000);
  const sigue = await tieneTag(page);
  const enviosTrasVolver = recientes(envios, tVuelta);
  await page.reload({ waitUntil: 'load' }); await esperarCarga(page);
  cierto(!(await tieneTag(page)), 'tras recargar siguió');
  await ctx.close();
  return { sigueAlVolverLaConexion: sigue, enviosTrasVolver, resumen: `sigue=${sigue} (${enviosTrasVolver} envíos)` };
});

await caso('L13 documento nuevo: el tag se pide sólo después de la respuesta del servidor (clarity_config_tienda, con 1,5 s de latencia)', async () => {
  const { ctx } = await contexto(browser, { hars, consentimiento: 'granted', latenciaSupabase: 1500 });
  const page = await ctx.newPage();
  const tiempos = { rpc: null, tag: null };
  page.on('response', (r) => { if (/rpc\/clarity_config_tienda/.test(r.url()) && tiempos.rpc === null) tiempos.rpc = Date.now(); });
  page.on('request', (r) => { if (/www\.clarity\.ms\/tag\//.test(r.url()) && tiempos.tag === null) tiempos.tag = Date.now(); });
  await abrir(page, url('/')); await esperarCarga(page);
  cierto(tiempos.rpc && tiempos.tag, `rpc=${tiempos.rpc} tag=${tiempos.tag}`);
  cierto(tiempos.tag >= tiempos.rpc, `el tag se pidió ${tiempos.rpc - tiempos.tag} ms ANTES de la llave`);
  await ctx.close();
  return { msEntreLlaveYTag: tiempos.tag - tiempos.rpc, resumen: `tag ${tiempos.tag - tiempos.rpc} ms después de la llave` };
});

// ── V1: pestañas abiertas. Con Clarity presente la tienda vuelve a preguntar al
// servidor (al navegar, como mucho 1/min; al volver a la pestaña; cada 5 min). Si
// el servidor dice que no, corta y recarga: el documento nuevo ya no trae Clarity.
async function apagadoEnPestana(disparar) {
  let llave = 'activo';
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted', llave: () => llave });
  const page = await ctx.newPage();
  const envios = enviosDe(page);
  let cargas = 0;
  page.on('load', () => { cargas += 1; });
  await abrir(page, url('/')); await esperarCarga(page);
  cierto(await tieneTag(page), 'no cargó antes del apagado');
  const consultasAntes = registro.clarityRpc.length;
  llave = 'apagado';
  await page.waitForTimeout(61_000); // pasa el mínimo de 1 minuto entre consultas
  const cargasAntes = cargas;
  await disparar(page);
  await page.waitForTimeout(4000);
  await esperarCarga(page);
  const tCorte = Date.now();
  await page.waitForTimeout(3000);
  const recargo = cargas > cargasAntes;
  const sigue = await tieneTag(page);
  cierto(registro.clarityRpc.length > consultasAntes, 'no volvió a consultar al servidor');
  cierto(recargo, 'no recargó la pestaña');
  cierto(!sigue && recientes(envios, tCorte) === 0, 'Clarity siguió después del corte');
  await ctx.close();
  return { consultas: registro.clarityRpc.length, recargo, sigue };
}
await caso('L14 V1 pestaña abierta + apagado en el servidor + navegación por la SPA: corta y recarga', () =>
  apagadoEnPestana((page) => irPorSpa(page, '/productos')));
await caso('L15 V1 pestaña abierta + apagado en el servidor + volver a la pestaña: corta y recarga', () =>
  apagadoEnPestana((page) => page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  })));

const ok = resultados.filter((r) => r.ok).length;
fs.writeFileSync(path.join(OUT, 'resultado-llave-limites.json'), JSON.stringify({ fecha: new Date().toISOString(), datos: HARDIR, resultados }, null, 2));
console.log(`\nLLAVE (límites): ${ok}/${resultados.length}`);
await browser.close();
for (const s of servidores) s.close();
process.exit(ok === resultados.length ? 0 : 1);
