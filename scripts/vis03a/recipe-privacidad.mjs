/**
 * VIS-03.A.7b · Privacidad, Clarity, vista previa y fuentes en el host de recetas (navegador).
 *
 * Corre contra el servidor de recetas (`npm run dev:recipe`) levantado con el techo de
 * build de Clarity prendido SÓLO para esta prueba:
 *
 *   VITE_CLARITY_ENABLED=1 VITE_CLARITY_BUSQUEDA_RESUELTA=1 VITE_DEV_SLUG=<tienda> npm run dev:recipe -- --port 5499
 *   node scripts/vis03a/recipe-privacidad.mjs --url http://localhost:5499 --salida <dir>
 *
 * Nada sale de la máquina hacia Clarity ni hacia terceros:
 *  - la respuesta del servidor (clarity_config_tienda) es un doble: habilita o no el host;
 *  - el script de Clarity es un doble que sólo deja una marca;
 *  - píxeles y analítica de terceros se cortan y se cuentan;
 *  - las escrituras las corta la guarda de la entrada de recetas, y además la red.
 * No cambia ninguna configuración ni activa Clarity en ninguna tienda.
 *
 * Qué comprueba:
 *   1. Sin elección: aviso y enlace del pie visibles, Clarity sin pedir.
 *   2. Aceptado: Clarity se pide una vez, también al navegar.
 *   3. Modificado desde el pie: el aviso reabre con la elección actual.
 *   4. Revocado: se corta, se recarga y el documento nuevo no pide Clarity.
 *   5. Rechazado de entrada: nunca se pide.
 *   6. Rutas y parámetros excluidos: no se pide aunque esté aceptado. Cada pedido se atribuye a su documento (CDP);
 *      6z es el control: en una ruta no excluida el documento nuevo sí lo pide y el arnés lo ve (H0.3).
 *   7. Host sin Clarity: ni aviso, ni enlace, ni el código del aviso.
 *   7c. Sin arnés, la salvedad de Clarity no se prende por URL, almacenamiento, cookie ni marca tardía (H0.2).
 *   8. Vista previa: banner del onboarding, sin Clarity, sin analítica y sin escrituras.
 *   9. Fuentes: preconnect antes de la hoja, sin repetir al navegar.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const argv = process.argv.slice(2);
const arg = (name, def = null) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const URL_BASE = (arg('--url') || '').replace(/\/$/, '');
const OUT = resolve(arg('--salida', 'recipe-privacidad-salida'));
if (!URL_BASE) {
  console.error('Uso: --url http://localhost:5499 [--salida dir]');
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');

const PROYECTO = 'labrecipe01';
const AVISO = 'section[data-pc-aviso-privacidad]';
const ENLACE = '.a2-ft__priv';
const READ_RPC = /\/rest\/v1\/rpc\/(get_|tryon|storefront_coupon|catalog_cart|clarity_config_tienda)/;
const TERCEROS = /googletagmanager|google-analytics|googleadservices|doubleclick|facebook\.(com|net)|analytics\.tiktok|c\.bing\.com/;

const resultados = [];
async function caso(nombre, fn) {
  const t0 = Date.now();
  try {
    const detalle = await fn();
    resultados.push({ nombre, ok: true, ms: Date.now() - t0, detalle: detalle ?? null });
    console.log(`ok    ${nombre}${detalle ? ` · ${detalle}` : ''}`);
  } catch (e) {
    resultados.push({ nombre, ok: false, ms: Date.now() - t0, error: String(e?.stack || e).slice(0, 1500) });
    console.log(`FALLA ${nombre}\n      ${String(e?.message || e).split('\n')[0]}`);
  }
}
const cierto = (c, m) => { if (!c) throw new Error(m); };
const igual = (a, b, m) => { if (a !== b) throw new Error(`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };

/**
 * Contexto de navegador. `clarity`: lo que responde el servidor para este host (true = habilitado).
 * `activada`: el montaje como tienda activada (con analítica), marca que sólo puede poner el arnés.
 */
async function contexto(browser, { clarity = true, activada = false, movil = false, marca = true } = {}) {
  const ctx = await browser.newContext(movil ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'es-AR' } : { viewport: { width: 1440, height: 900 }, locale: 'es-AR' });
  const red = { tag: [], origen: [], clarityOtros: [], terceros: [], escrituras: [], consultas: 0, gestor: 0, cortadasPorGuarda: [] };
  // Chromium automatizado se anuncia con navigator.webdriver y Clarity no carga ahí: para probar el camino real se apaga la marca.
  await ctx.addInitScript(({ activada, marca }) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    // La consulta de Clarity (lectura) tiene que llegar a la red, donde este arnés la responde con un doble.
    if (marca) window.__pcRecipeArnes = { activada, clarity: true };
  }, { activada, marca });
  await ctx.route('**/*', async (r) => {
    const req = r.request();
    const u = req.url();
    const m = req.method();
    if (/\/rest\/v1\/rpc\/clarity_config_tienda/.test(u)) {
      red.consultas += 1;
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(clarity ? { p: PROYECTO } : null) });
    }
    if (/www\.clarity\.ms\/tag\//.test(u)) {
      red.tag.push(u);
      return r.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.__pcClarityDoble = (window.__pcClarityDoble || 0) + 1;' });
    }
    if (/clarity\.ms/.test(u)) { red.clarityOtros.push(u); return r.abort(); }
    if (TERCEROS.test(u)) { red.terceros.push(u.split('?')[0]); return r.abort(); }
    if (/supabase\.co\//.test(u) && (/\/functions\/v1\//.test(u) || (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS' && !READ_RPC.test(u)))) {
      red.escrituras.push(`${m} ${u.split('?')[0]}`);
      return r.abort();
    }
    if (/AvisoPrivacidadGestor/.test(u)) red.gestor += 1;
    return r.continue();
  });
  const page = await ctx.newPage();
  // De cada pedido a Clarity se guarda QUÉ DOCUMENTO lo hizo (CDP): un pedido que sale del inicio aceptado y llega
  // a la red cuando el arnés ya navegó no es un pedido de la ruta excluida (H0.3).
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  cdp.on('Network.requestWillBeSent', (e) => {
    if (/clarity\.ms/.test(e.request.url)) red.origen.push({ url: e.request.url, documento: e.documentURL, iniciador: e.initiator?.stack?.callFrames?.[0]?.functionName || e.initiator?.type || '' });
  });
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e).slice(0, 300)));
  page.on('console', (msg) => {
    const t = msg.text();
    if (/pedido cortado/.test(t)) red.cortadasPorGuarda.push(t.replace(/^\[[^\]]+\] pedido cortado: /, '').slice(0, 160));
  });
  return { ctx, page, red, errores };
}

const abrir = async (page, ruta = '/') => {
  await page.goto(`${URL_BASE}${ruta}`, { waitUntil: 'load' });
  await page.waitForSelector('.tpl-atelier2, .tpl-classic-surface', { timeout: 30000 });
};
/** Espera a que la carga diferida de Clarity haya tenido su oportunidad (ocio del navegador, hasta 3 s). */
const oportunidad = (page) => page.waitForTimeout(5000);
const diag = (page) => page.evaluate(() => window.__pcClarityDiag ?? null).catch(() => null);
const tieneTag = (page) => page.evaluate(() => !!document.getElementById('pc-clarity-tag')).catch(() => false);
/**
 * La etiqueta <script> aparece en el documento ANTES de que su pedido llegue al contador del arnés (son dos avisos
 * distintos del navegador). Leer el contador apenas aparece la etiqueta es una carrera: se espera hasta 5 s a que
 * el pedido esté contado. No afirma nada: el número exacto lo comprueba cada caso después.
 */
const esperarPedidos = async (page, red, n) => { for (let i = 0; i < 100 && red.tag.length < n; i++) await page.waitForTimeout(50); };
const visible = (page, sel) => page.locator(sel).first().isVisible().catch(() => false);
const consentimiento = (page) => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('pc_consent') || 'null')?.c?.comportamiento?.e ?? null; } catch { return null; } });
const esperarAviso = (page) => page.waitForSelector(AVISO, { state: 'visible', timeout: 15000 });
const boton = (page, nombre) => page.getByRole('button', { name: `${nombre} Microsoft Clarity` });
/** El popup de novedades de la tienda (el de Classic) tapa la página: se cierra como lo haría un visitante. */
const cerrarPopup = async (page) => {
  const cerrar = page.locator('.tpl-store--bare button[aria-label="Cerrar"]').first();
  if (await cerrar.isVisible().catch(() => false)) {
    await cerrar.click();
    await page.waitForTimeout(400);
  }
};
const abrirPreferencias = async (page) => {
  await cerrarPopup(page);
  await page.locator(ENLACE).first().scrollIntoViewIfNeeded();
  await page.locator(ENLACE).first().click();
};
const irPorSpa = async (page, ruta) => {
  await page.evaluate((r) => { window.history.pushState({}, '', r); window.dispatchEvent(new PopStateEvent('popstate')); }, ruta);
  await page.waitForTimeout(800);
};

const browser = await chromium.launch();

// ── 1 a 4 · una misma visita: sin elección → acepta → revisa → revoca → vuelve a aceptar ──────────
{
  const { ctx, page, red, errores } = await contexto(browser);
  await caso('1 · sin elección: aviso y enlace del pie visibles; Clarity no se pide', async () => {
    await abrir(page);
    await esperarAviso(page);
    await oportunidad(page);
    cierto(await visible(page, ENLACE), 'el pie no ofrece «Preferencias de privacidad»');
    igual(await page.locator(ENLACE).first().innerText(), 'Preferencias de privacidad', 'texto del enlace');
    igual(red.tag.length, 0, 'pedidos al script de Clarity antes de elegir');
    cierto(!(await tieneTag(page)), 'hay etiqueta de Clarity sin consentimiento');
    igual(await consentimiento(page), null, 'consentimiento guardado sin elegir');
    const d = await diag(page);
    igual(d?.motivo, 'sin_consentimiento', 'motivo');
    await page.screenshot({ path: resolve(OUT, 'aviso-escritorio.png') });
    await irPorSpa(page, '/productos');
    await oportunidad(page);
    igual(red.tag.length, 0, 'pedidos al script al navegar sin elegir');
    cierto(await visible(page, AVISO), 'el aviso desapareció sin que se elija');
    return `motivo ${d?.motivo}`;
  });

  await caso('2 · aceptado: Clarity se pide una sola vez, también al navegar', async () => {
    await boton(page, 'Aceptar').click();
    await page.waitForSelector(AVISO, { state: 'detached', timeout: 5000 });
    igual(await consentimiento(page), 'granted', 'consentimiento');
    await page.waitForFunction(() => !!document.getElementById('pc-clarity-tag'), null, { timeout: 12000 });
    await esperarPedidos(page, red, 1);
    igual(red.tag.length, 1, 'pedidos al script');
    cierto(red.tag[0].endsWith(`/tag/${PROYECTO}`), `proyecto pedido: ${red.tag[0]}`);
    igual(await page.evaluate(() => document.body.getAttribute('data-clarity-mask')), 'true', 'el documento va enmascarado');
    await irPorSpa(page, '/');
    await irPorSpa(page, '/productos');
    await oportunidad(page);
    igual(red.tag.length, 1, 'pedidos al script después de navegar');
    igual(await page.evaluate(() => document.querySelectorAll('#pc-clarity-tag').length), 1, 'etiquetas en el documento');
    return 'un pedido, una etiqueta';
  });

  await caso('3 · modificado: el enlace del pie reabre el aviso con la elección actual', async () => {
    await abrirPreferencias(page);
    await esperarAviso(page);
    const texto = await page.locator(AVISO).innerText();
    cierto(/Tu elección actual: aceptaste/.test(texto), `no muestra la elección actual: ${texto.slice(0, 200)}`);
    await page.screenshot({ path: resolve(OUT, 'preferencias-escritorio.png') });
    return 'muestra «aceptaste»';
  });

  await caso('4 · revocado: se corta, se recarga y el documento nuevo no pide Clarity', async () => {
    const antes = await page.evaluate(() => performance.timeOrigin);
    await Promise.all([page.waitForEvent('load', { timeout: 15000 }), boton(page, 'Rechazar').click()]);
    await page.waitForSelector('.tpl-atelier2', { timeout: 30000 });
    const despues = await page.evaluate(() => performance.timeOrigin);
    cierto(despues !== antes, 'la página no se recargó al revocar');
    igual(await consentimiento(page), 'denied', 'consentimiento');
    await oportunidad(page);
    igual(red.tag.length, 1, 'pedidos al script (sólo el de antes de revocar)');
    cierto(!(await tieneTag(page)), 'quedó la etiqueta de Clarity después de revocar');
    cierto(!(await visible(page, AVISO)), 'el aviso volvió a aparecer solo con una elección vigente');
    cierto(await visible(page, ENLACE), 'el enlace del pie tiene que seguir para poder cambiar de opinión');
    const cookies = (await ctx.cookies()).filter((c) => /^_cl(ck|sk)$/.test(c.name));
    igual(cookies.length, 0, 'cookies de Clarity después de revocar');
    return `motivo ${(await diag(page))?.motivo}`;
  });

  await caso('3b · modificado otra vez: de rechazado a aceptado desde el pie', async () => {
    await abrirPreferencias(page);
    await esperarAviso(page);
    cierto(/Tu elección actual: rechazaste/.test(await page.locator(AVISO).innerText()), 'no muestra «rechazaste»');
    await boton(page, 'Aceptar').click();
    await page.waitForFunction(() => !!document.getElementById('pc-clarity-tag'), null, { timeout: 12000 });
    await esperarPedidos(page, red, 2);
    igual(red.tag.length, 2, 'pedidos al script (uno por documento con consentimiento)');
    igual(await consentimiento(page), 'granted', 'consentimiento');
    return 'vuelve a cargar';
  });

  await caso('6a · aceptado y entra al checkout: carga completa y ese documento no pide Clarity', async () => {
    const antes = await page.evaluate(() => performance.timeOrigin);
    const pedidos = red.tag.length;
    await Promise.all([
      page.waitForEvent('load', { timeout: 20000 }),
      page.evaluate(() => { const a = document.createElement('a'); a.href = '/checkout'; a.textContent = 'x'; document.body.appendChild(a); a.click(); }),
    ]);
    await page.waitForTimeout(1500);
    cierto((await page.evaluate(() => performance.timeOrigin)) !== antes, 'entró al checkout sin carga completa');
    await oportunidad(page);
    igual(red.tag.length, pedidos, 'pedidos al script dentro del checkout');
    cierto(!(await tieneTag(page)), 'etiqueta de Clarity en el checkout');
    cierto(!(await visible(page, AVISO)), 'el aviso aparece solo en el checkout');
    return 'sin Clarity en /checkout';
  });
  igual(errores.length, 0, `errores de página: ${errores.join(' | ')}`);
  await ctx.close();
}

// ── 5 · rechazado de entrada ─────────────────────────────────────────────────────────────────────
{
  const { ctx, page, red } = await contexto(browser, { movil: true });
  await caso('5 · rechazado de entrada (celular): Clarity nunca se pide', async () => {
    await abrir(page);
    await esperarAviso(page);
    await page.screenshot({ path: resolve(OUT, 'aviso-celular.png') });
    await boton(page, 'Rechazar').click();
    await page.waitForSelector(AVISO, { state: 'detached', timeout: 5000 });
    igual(await consentimiento(page), 'denied', 'consentimiento');
    await oportunidad(page);
    await irPorSpa(page, '/productos');
    await oportunidad(page);
    igual(red.tag.length, 0, 'pedidos al script');
    cierto(!(await tieneTag(page)), 'etiqueta de Clarity');
    await page.locator(ENLACE).first().scrollIntoViewIfNeeded();
    const caja = await page.locator(ENLACE).first().boundingBox();
    cierto(caja && caja.height >= 44, `el enlace mide ${caja?.height} px de alto en celular (mínimo 44)`);
    await page.screenshot({ path: resolve(OUT, 'pie-celular.png') });
    return `motivo ${(await diag(page))?.motivo} · enlace ${Math.round(caja.height)} px`;
  });
  await ctx.close();
}

// ── 6 · rutas y parámetros excluidos, con consentimiento ya aceptado ─────────────────────────────
for (const ruta of ['/checkout', '/resena/abc123', '/?coupon=HOLA', '/productos?q=remera']) {
  const { ctx, page, red } = await contexto(browser);
  await caso(`6 · aceptado, entrada directa a ${ruta}: Clarity no se pide`, async () => {
    await abrir(page, '/');
    await esperarAviso(page);
    await boton(page, 'Aceptar').click();
    await page.waitForFunction(() => !!document.getElementById('pc-clarity-tag'), null, { timeout: 12000 });
    await esperarPedidos(page, red, 1);
    igual(red.tag.length, 1, 'pedidos al script en el inicio aceptado');
    const pedidos = red.tag.length;
    await page.goto(`${URL_BASE}${ruta}`, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    await oportunidad(page);
    igual(red.tag.length, pedidos, 'pedidos al script en la ruta excluida');
    cierto(!(await tieneTag(page)), 'etiqueta de Clarity en la ruta excluida');
    const d = await diag(page);
    // Vuelve al inicio sin recargar: el documento ya tuvo una URL sensible y sigue sin cargar.
    await irPorSpa(page, '/');
    await oportunidad(page);
    igual(red.tag.length, pedidos, 'pedidos al script al volver al inicio en el mismo documento');
    // Además del conteo: ningún pedido a Clarity pudo salir de otro documento que no sea el inicio aceptado.
    const ajenos = red.origen.filter((o) => o.documento !== `${URL_BASE}/`);
    igual(ajenos.length, 0, `pedidos a Clarity hechos por otro documento (${ajenos.map((o) => o.documento).join(', ')})`);
    igual(red.origen.length, red.tag.length + red.clarityOtros.length, 'pedidos vistos por CDP y por el arnés');
    return `motivo ${d?.motivo}${d?.contaminado ? ' · documento marcado' : ''}`;
  });
  await ctx.close();
}

// ── 6z · control del propio arnés (H0.3): un documento nuevo que SÍ puede cargar Clarity se cuenta y se atribuye ──
{
  const { ctx, page, red } = await contexto(browser);
  await caso('6z · control: aceptado, entrada directa a /productos (no excluida): el documento nuevo sí pide Clarity y queda atribuido', async () => {
    await abrir(page, '/');
    await esperarAviso(page);
    await boton(page, 'Aceptar').click();
    await page.waitForFunction(() => !!document.getElementById('pc-clarity-tag'), null, { timeout: 12000 });
    await esperarPedidos(page, red, 1);
    igual(red.tag.length, 1, 'pedidos al script en el inicio aceptado');
    await page.goto(`${URL_BASE}/productos`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!document.getElementById('pc-clarity-tag'), null, { timeout: 12000 });
    await esperarPedidos(page, red, 2);
    igual(red.tag.length, 2, 'pedidos al script con el documento nuevo');
    const ajenos = red.origen.filter((o) => o.documento !== `${URL_BASE}/`);
    igual(ajenos.length, 1, 'pedidos atribuidos a otro documento');
    igual(ajenos[0].documento, `${URL_BASE}/productos`, 'documento que hizo el pedido');
    return 'el conteo y la atribución ven el pedido de un documento nuevo';
  });
  await ctx.close();
}

// ── 7 · host sin Clarity ─────────────────────────────────────────────────────────────────────────
{
  const { ctx, page, red } = await contexto(browser, { clarity: false });
  await caso('7 · host sin Clarity: ni aviso, ni enlace en el pie, ni el código del aviso', async () => {
    await abrir(page);
    await oportunidad(page);
    await irPorSpa(page, '/productos');
    await oportunidad(page);
    cierto(red.consultas >= 1, 'no se consultó al servidor');
    cierto(!(await visible(page, AVISO)), 'aparece el aviso');
    igual(await page.locator(ENLACE).count(), 0, 'enlaces de preferencias en el pie');
    igual(red.gestor, 0, 'descargas del código del aviso');
    igual(red.tag.length, 0, 'pedidos al script');
    igual((await diag(page))?.llave, 'cerrada', 'llave');
    return `pie: «${(await page.locator('.a2-ft__legal').innerText()).trim()}»`;
  });
  await ctx.close();
}

// ── 7b · uso normal de la entrada (sin la marca del arnés) ───────────────────────────────────────
{
  const { ctx, page, red } = await contexto(browser, { marca: false });
  await caso('7b · uso normal (npm run dev:recipe, sin arnés): la guarda corta la consulta de Clarity; ni aviso ni Clarity', async () => {
    await abrir(page);
    await oportunidad(page);
    igual(red.consultas, 0, 'consultas de Clarity que llegaron a la red');
    cierto(red.cortadasPorGuarda.some((x) => /clarity_config_tienda/.test(x)), `la guarda no registró el corte: ${red.cortadasPorGuarda.join(' | ')}`);
    cierto(!(await visible(page, AVISO)), 'aparece el aviso');
    igual(await page.locator(ENLACE).count(), 0, 'enlaces de preferencias en el pie');
    igual(red.tag.length, 0, 'pedidos al script');
    igual(red.escrituras.length, 0, 'escrituras en la red');
    return `${red.cortadasPorGuarda.length} pedido(s) cortado(s) por la guarda`;
  });
  await ctx.close();
}

// ── 7c · la salvedad de Clarity no se prende desde afuera ────────────────────────────────────────
{
  const { ctx, page, red } = await contexto(browser, { marca: false });
  await caso('7c · sin arnés, pidiéndolo por URL, almacenamiento, cookie y marca tardía: la consulta de Clarity sigue cortada', async () => {
    // Todo lo que puede poner un visitante o un enlace: parámetros, hash, almacenamiento y cookies con el nombre de la marca.
    await ctx.addCookies([{ name: '__pcRecipeArnes', value: 'clarity', url: URL_BASE }, { name: 'pc_recipe_arnes', value: '1', url: URL_BASE }]);
    await ctx.addInitScript(() => {
      try {
        for (const s of [localStorage, sessionStorage]) {
          s.setItem('__pcRecipeArnes', JSON.stringify({ clarity: true, activada: true }));
          s.setItem('pcRecipeArnes', 'clarity');
        }
        window.name = '__pcRecipeArnes={"clarity":true}';
      } catch { /* sin almacenamiento */ }
    });
    const pedido = '__pcRecipeArnes=1&__pcRecipeArnes[clarity]=true&__pcRecipeArnes.clarity=true&clarity=true&arnes=1&pc_recipe_arnes=clarity&activada=true';
    await abrir(page, `/?${pedido}#__pcRecipeArnes.clarity=true`);
    await oportunidad(page);
    igual(red.consultas, 0, 'consultas de Clarity que llegaron a la red (con parámetros)');
    cierto(red.cortadasPorGuarda.some((x) => /clarity_config_tienda/.test(x)), `la guarda no registró el corte: ${red.cortadasPorGuarda.join(' | ')}`);
    // Marca puesta DESPUÉS de cargar (consola, extensión, script de terceros): la guarda ya decidió.
    await page.evaluate(() => { window.__pcRecipeArnes = { clarity: true, activada: true }; });
    await cerrarPopup(page);
    await page.evaluate((q) => { history.pushState({}, '', `/productos?${q}`); window.dispatchEvent(new PopStateEvent('popstate')); }, pedido);
    await page.waitForTimeout(1500);
    const directa = await page.evaluate(async () => {
      // Un pedido a mano a la misma consulta, con la marca ya puesta: también lo corta la guarda.
      try {
        const r = await fetch('https://kmafsugiixkpmqxgetug.supabase.co/rest/v1/rpc/clarity_config_tienda', { method: 'POST', body: '{}' });
        return `respondió ${r.status}`;
      } catch (e) { return `cortado: ${String(e).slice(0, 80)}`; }
    });
    await oportunidad(page);
    igual(red.consultas, 0, 'consultas de Clarity que llegaron a la red (con marca tardía y pedido a mano)');
    cierto(!(await visible(page, AVISO)), 'aparece el aviso');
    igual(await page.locator(ENLACE).count(), 0, 'enlaces de preferencias en el pie');
    igual(red.tag.length, 0, 'pedidos al script de Clarity');
    igual(red.terceros.length, 0, 'analítica de terceros (sigue siendo vista previa de desarrollo)');
    igual(red.escrituras.length, 0, 'escrituras en la red');
    return `pedido a mano: ${directa}`;
  });
  await ctx.close();
}

// ── 8 · vistas previas ───────────────────────────────────────────────────────────────────────────
{
  // Referencia: el montaje como tienda activada, sin vista previa. Acá la analítica SÍ intenta salir (y se corta).
  const ref = await contexto(browser, { activada: true });
  let intentosRef = 0;
  await caso('8a · referencia sin vista previa (montaje como tienda activada): la analítica intenta salir y se corta', async () => {
    await abrir(ref.page);
    await esperarAviso(ref.page);
    await boton(ref.page, 'Aceptar').click();
    await ref.page.waitForFunction(() => !!document.getElementById('pc-clarity-tag'), null, { timeout: 12000 });
    await irPorSpa(ref.page, '/productos');
    await oportunidad(ref.page);
    intentosRef = ref.red.cortadasPorGuarda.length + ref.red.terceros.length;
    cierto(intentosRef > 0, 'la referencia no intentó mandar analítica: la comparación con la vista previa no probaría nada');
    igual(ref.red.escrituras.length, 0, `escrituras que pasaron la guarda y llegaron a la red: ${ref.red.escrituras.join(' | ')}`);
    return `${ref.red.cortadasPorGuarda.length} cortadas por la guarda, ${ref.red.terceros.length} a terceros cortadas, 0 llegaron a Supabase`;
  });
  await ref.ctx.close();

  for (const [nombre, ruta, banner] of [['onboarding (?preview=1)', '/?preview=1', true], ['diseñador (?pc_preview=1)', '/?pc_preview=1', false]]) {
    const { ctx, page, red } = await contexto(browser, { activada: true });
    await caso(`8 · vista previa del ${nombre}: sin Clarity, sin analítica, sin escrituras`, async () => {
      // Aunque el visitante ya hubiera aceptado en esta tienda.
      await ctx.addInitScript(() => { try { localStorage.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e: 'granted', aviso: 3, ts: Date.now() } } })); } catch { /* sin almacenamiento */ } });
      await abrir(page, ruta);
      await oportunidad(page);
      igual(await consentimiento(page), 'granted', 'la prueba necesita el consentimiento aceptado');
      const hayBanner = await page.getByText('Producto de ejemplo').first().isVisible().catch(() => false);
      igual(hayBanner, banner, 'banner «Producto de ejemplo»');
      if (banner) await page.screenshot({ path: resolve(OUT, 'banner-vista-previa.png') });
      await irPorSpa(page, '/productos');
      await oportunidad(page);
      igual(await page.getByText('Producto de ejemplo').first().isVisible().catch(() => false), banner, 'el banner después de navegar');
      igual(red.tag.length, 0, 'pedidos al script de Clarity');
      cierto(!(await tieneTag(page)), 'etiqueta de Clarity');
      cierto(!(await visible(page, AVISO)), 'el aviso aparece solo en una vista previa');
      igual(red.terceros.length, 0, `pedidos a terceros: ${red.terceros.join(' | ')}`);
      igual(red.cortadasPorGuarda.length, 0, `intentos de escritura: ${red.cortadasPorGuarda.join(' | ')}`);
      igual(red.escrituras.length, 0, `escrituras en la red: ${red.escrituras.join(' | ')}`);
      return `motivo ${(await diag(page))?.motivo} · referencia ${intentosRef} intentos, acá 0`;
    });
    await ctx.close();
  }

  // Vista previa de desarrollo (el modo normal de la entrada): sin analítica aunque no haya marca de vista previa.
  const dev = await contexto(browser);
  await caso('8b · vista previa de desarrollo (modo normal de la entrada): la analítica no se monta', async () => {
    await abrir(dev.page);
    await irPorSpa(dev.page, '/productos');
    await oportunidad(dev.page);
    igual(dev.red.terceros.length, 0, `pedidos a terceros: ${dev.red.terceros.join(' | ')}`);
    cierto(!dev.red.cortadasPorGuarda.some((x) => /storefront-track|track-event|meta-capi/.test(x)), `la analítica intentó salir: ${dev.red.cortadasPorGuarda.join(' | ')}`);
    igual(dev.red.escrituras.length, 0, 'escrituras en la red');
    return `${dev.red.cortadasPorGuarda.length} intentos de escritura`;
  });
  await dev.ctx.close();
}

// ── 9 · fuentes ──────────────────────────────────────────────────────────────────────────────────
{
  const { ctx, page } = await contexto(browser, { clarity: false });
  await caso('9 · fuentes: preconnect antes de la hoja, una vez, también después de navegar', async () => {
    const leer = () => page.evaluate(() => [...document.head.querySelectorAll('link[rel="preconnect"], link[rel="stylesheet"][data-tpl-fonts]')].map((l) => `${l.rel} ${new URL(l.href).origin}${l.crossOrigin ? ' crossorigin' : ''}`));
    await abrir(page);
    const esperado = ['preconnect https://fonts.googleapis.com', 'preconnect https://fonts.gstatic.com crossorigin', 'stylesheet https://fonts.googleapis.com'];
    igual(JSON.stringify(await leer()), JSON.stringify(esperado), 'enlaces de fuentes en el documento');
    for (const r of ['/productos', '/carrito', '/']) await irPorSpa(page, r);
    igual(JSON.stringify(await leer()), JSON.stringify(esperado), 'enlaces de fuentes después de navegar');
    const hoja = await page.evaluate(() => document.head.querySelector('link[rel="stylesheet"][data-tpl-fonts]').href);
    igual(new URL(hoja).searchParams.get('display'), 'swap', 'display');
    return esperado.join(' → ');
  });
  await ctx.close();
}

await browser.close();
const fallas = resultados.filter((r) => !r.ok);
writeFileSync(resolve(OUT, 'resultados.json'), JSON.stringify(resultados, null, 2));
console.log(`\n${resultados.length - fallas.length} de ${resultados.length} casos bien. Evidencia en ${OUT}`);
process.exit(fallas.length ? 1 : 0);
