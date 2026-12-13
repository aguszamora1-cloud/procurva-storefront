/**
 * VIS-03.A.5b · recorridos comerciales de los filtros de Atelier 2, PRENDIDOS (receta DEV).
 *
 *   node scripts/vis03a/atelier2-filtros-recorridos.mjs --tienda rosario=http://localhost:5491 --tienda desdeabajo=http://localhost:5492 [--salida carpeta]
 *
 * Cada URL es un servidor de desarrollo de la rama con VITE_DEV_SLUG de esa tienda. Entra con
 * `?pc_dev_tpl=atelier&pc_dev_atelier=2&pc_dev_a2_filtros=1`, en escritorio (1440) y celular (390).
 * Sólo lectura, como atelier2-identidad.mjs: escrituras, funciones y terceros cortados; píxel simulado.
 *
 * Recorridos (cada uno con sus comprobaciones; «no aplica» si la tienda no tiene el dato):
 *   1 color: elegir y quitar (conteo de la opción = conteo del catálogo; chip; URL con replace)
 *   2 dos marcas (O dentro del filtro)
 *   3 segmento (oculto si la vista tiene menos de 2)
 *   4 precio con los dos extremos, con uno solo, y mínimo > máximo (error, no aplica); desde A.10 en ?precio_min= / ?precio_max=, como Classic
 *   5 talle + color en la misma variante (conteo cruzado de la hoja = conteo final)
 *   6 filtro + «Mostrar más» + abrir una tarjeta + «atrás» (filtro, tanda y scroll vuelven)
 *   7 URL vieja con un valor que no existe (se ignora)
 *   8 sin resultados + «Quitar filtros» (vuelve el total)
 *   9 «Ver todos» con búsqueda y búsqueda sin resultados
 *  10 teclado: abrir con Enter, foco adentro, Tab atrapado, Escape, foco vuelve a «Filtrar»
 *  11 apagado: sin el parámetro no aparece ninguna sección nueva
 * En todos: carrito sin tocar, sin eventos de compra del píxel, opciones con nombre accesible,
 * historial sin crecer al filtrar y tiempo del clic a la lista nueva.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const req = createRequire(import.meta.url);
const { chromium } = req(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Usuario/Desktop/PROYECTOS/ProCurva/node_modules/playwright');

const args = process.argv.slice(2);
const stores = [];
let outDir = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--tienda') { const [id, url] = args[++i].split('='); stores.push({ id, url }); }
  else if (args[i] === '--salida') outDir = args[++i];
}
if (!stores.length) { console.error('Falta --tienda id=URL'); process.exit(2); }
if (outDir) mkdirSync(outDir, { recursive: true });

const Q = 'pc_dev_tpl=atelier&pc_dev_atelier=2';
const ON = `${Q}&pc_dev_a2_filtros=1`;
const READ_RPC = /\/rest\/v1\/rpc\/(get_|tryon|storefront_coupon|catalog_cart)/;
const VIEWPORTS = [
  { id: 'escritorio', width: 1440, height: 900, mobile: false },
  { id: 'celular', width: 390, height: 844, mobile: true },
];
const stats = { blocked: 0, thirdParty: 0, writes: [] };
const results = [];
let failures = 0;

function record(store, vp, n, name, status, detail = '') {
  results.push({ tienda: store, pantalla: vp, recorrido: n, nombre: name, estado: status, detalle: detail });
  if (status === 'FALLA') failures++;
  console.log(`${status === 'OK' ? '✔' : status === 'FALLA' ? '✖' : '·'} [${store} ${vp}] ${n} ${name}: ${status}${detail ? ` — ${detail}` : ''}`);
}

async function newContext(browser, vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 1, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
  await ctx.route('**/*', (r) => {
    const q = r.request();
    const u = new URL(q.url());
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    const supabase = u.hostname.endsWith('.supabase.co');
    if (!local && !supabase && !/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) { stats.thirdParty++; return r.abort(); }
    if (supabase && (/\/functions\/v1\//.test(u.pathname) || (!['GET', 'HEAD', 'OPTIONS'].includes(q.method()) && !READ_RPC.test(u.pathname)))) { stats.blocked++; stats.writes.push(`${q.method()} ${u.pathname}`); return r.abort(); }
    return r.continue();
  });
  await ctx.addInitScript(() => {
    const calls = [];
    Object.defineProperty(window, '__vis03aFbq', { value: calls });
    Object.defineProperty(window, 'fbq', { value: (...a) => calls.push(JSON.parse(JSON.stringify(a))), writable: false, configurable: false });
    // R17 (08/12): el scroll en el instante real del clic (Playwright puede volver a desplazar
    // el elemento entre la medición previa y el clic). Es lo que la tienda guarda para volver.
    window.__vis03aClickY = null;
    addEventListener('pointerdown', () => { window.__vis03aClickY = Math.round(scrollY); }, true);
  });
  return ctx;
}

const url = (base, path, extra = '') => `${base}${path}${path.includes('?') ? '&' : '?'}${ON}${extra}`;

async function ready(page) {
  await page.waitForFunction(() => {
    const t = document.querySelector('.a2-cat__h .a2-muted')?.textContent ?? '';
    return /\d+ producto/.test(t) && (document.querySelector('.a2-card') || document.querySelector('.a2-empty'));
  }, null, { timeout: 30_000 });
  await page.waitForTimeout(150);
}
const shownCount = (page) => page.evaluate(() => Number((document.querySelector('.a2-cat__h .a2-muted')?.textContent ?? '').match(/(\d+) producto/)?.[1] ?? NaN));
const cardCount = (page) => page.locator('.a2-grid--cat .a2-card').count();
const search = (page) => page.evaluate(() => new URLSearchParams(location.search));
const params = async (page) => page.evaluate(() => Object.fromEntries([...new URLSearchParams(location.search).keys()].map((k) => [k, new URLSearchParams(location.search).getAll(k)])));
const histLen = (page) => page.evaluate(() => history.length);

async function openSheet(page) {
  await page.locator('.a2-tools__f').click();
  await page.locator('.a2-flt[role="dialog"]').waitFor();
}
async function closeSheet(page) {
  await page.locator('.a2-flt [aria-label="Cerrar filtros"]').click();
  await page.locator('.a2-flt[role="dialog"]').waitFor({ state: 'detached' });
}
/** Opciones de una sección de la hoja: etiqueta, conteo, deshabilitada, elegida. */
async function options(page, legend) {
  return page.evaluate((legend) => {
    const fs = [...document.querySelectorAll('.a2-flt fieldset')].find((f) => f.querySelector('legend')?.textContent === legend);
    if (!fs) return null;
    return [...fs.querySelectorAll('button.a2-opt')].map((b) => ({
      label: [...b.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim(),
      n: Number(b.querySelector('.a2-opt__n')?.textContent ?? NaN),
      disabled: b.disabled,
      pressed: b.getAttribute('aria-pressed') === 'true',
      name: b.textContent.trim(),
    }));
  }, legend);
}
async function clickOption(page, legend, label) {
  const fs = page.locator('.a2-flt fieldset', { has: page.locator('legend', { hasText: new RegExp(`^${legend}$`) }) });
  const btn = fs.locator('button.a2-opt').filter({ hasText: label }).first();
  const t0 = Date.now();
  await btn.click();
  await page.waitForTimeout(50);
  return Date.now() - t0;
}
async function sideEffects(page) {
  return page.evaluate(() => ({
    cart: localStorage.getItem('procurva_storefront_cart_v1'),
    buys: (window.__vis03aFbq || []).filter((c) => c[0] === 'track' && ['AddToCart', 'InitiateCheckout', 'Purchase', 'AddPaymentInfo'].includes(c[1])).length,
  }));
}

async function runStore(browser, store, vp) {
  const ctx = await newContext(browser, vp);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const S = store.id, V = vp.id;
  const timings = [];
  try {
    await page.goto(url(store.url, '/productos'));
    await ready(page);
    const total = await shownCount(page);
    const h0 = await histLen(page);

    // 1 · color
    await openSheet(page);
    const colors = await options(page, 'Color');
    if (!colors) record(S, V, 1, 'color', 'no aplica', 'sin sección de color');
    else {
      const pick = colors.find((o) => !o.disabled && o.n > 0 && o.n < total) ?? colors.find((o) => !o.disabled && o.n > 0);
      timings.push(await clickOption(page, 'Color', pick.label));
      await closeSheet(page);
      const c = await shownCount(page);
      const p = await params(page);
      const chip = await page.locator(`.a2-chip--x[aria-label^="Quitar color ${pick.label}"]`).count();
      const okAdd = c === pick.n && p.color?.length === 1 && chip === 1 && (await histLen(page)) === h0;
      await page.locator(`.a2-chip--x[aria-label^="Quitar color ${pick.label}"]`).click();
      await page.waitForTimeout(100);
      const back = await shownCount(page);
      const p2 = await params(page);
      record(S, V, 1, 'color', okAdd && back === total && !p2.color ? 'OK' : 'FALLA', `«${pick.label}» opción ${pick.n} → catálogo ${c}; chip ${chip}; quitar → ${back}/${total}; ${colors.length} colores en la hoja (${colors.filter((o) => o.disabled).length} deshabilitados), historial ${await histLen(page)}/${h0}`);
      // a11y: cada opción con nombre y aria-pressed
      const unnamed = colors.filter((o) => !o.name).length;
      record(S, V, '1a', 'opciones con nombre y estado', unnamed === 0 ? 'OK' : 'FALLA', `${unnamed} sin nombre`);
    }

    // 2 · dos marcas
    await openSheet(page);
    const brands = await options(page, 'Marca');
    if (!brands || brands.filter((o) => !o.disabled && o.n > 0).length < 2) { record(S, V, 2, 'dos marcas', 'no aplica', brands ? `${brands.length} marcas` : 'sin sección de marca'); }
    else {
      const [a, b] = brands.filter((o) => !o.disabled && o.n > 0);
      await clickOption(page, 'Marca', a.label);
      const afterA = await options(page, 'Marca');
      const nb = afterA.find((o) => o.label === b.label).n;
      await clickOption(page, 'Marca', b.label);
      await closeSheet(page);
      const c = await shownCount(page);
      const p = await params(page);
      const ok = c === a.n + b.n && p.marca?.length === 2 && nb === b.n;
      record(S, V, 2, 'dos marcas', ok ? 'OK' : 'FALLA', `«${a.label}» ${a.n} + «${b.label}» ${b.n} → ${c} (O dentro de marca; el conteo de «${b.label}» con «${a.label}» elegida: ${nb})`);
      await page.goto(url(store.url, '/productos'));
      await ready(page);
    }

    // 3 · segmento
    await openSheet(page);
    const segs = await options(page, 'Segmento');
    if (!segs) record(S, V, 3, 'segmento', 'no aplica', 'la vista tiene menos de 2 segmentos: sección oculta');
    else {
      const s = segs.find((o) => !o.disabled && o.n > 0);
      await clickOption(page, 'Segmento', s.label);
      const segs2 = await options(page, 'Segmento');
      await closeSheet(page);
      const c = await shownCount(page);
      const single = segs2.filter((o) => o.pressed).length === 1;
      record(S, V, 3, 'segmento', c === s.n && single ? 'OK' : 'FALLA', `«${s.label}» ${s.n} → ${c}; uno solo elegido: ${single}`);
      await page.goto(url(store.url, '/productos'));
      await ready(page);
      await openSheet(page);
    }

    // 4 · precio
    const priceFs = page.locator('.a2-flt fieldset', { has: page.locator('legend', { hasText: /^Precio$/ }) });
    if (!(await priceFs.count())) { record(S, V, 4, 'precio', 'no aplica', 'sin rango'); await closeSheet(page); }
    else {
      const lo = Number(await priceFs.locator('input[name="min"]').getAttribute('placeholder'));
      const hi = Number(await priceFs.locator('input[name="max"]').getAttribute('placeholder'));
      const mid = Math.round((lo + hi) / 2);
      const urlBefore = page.url();
      await priceFs.locator('input[name="min"]').fill(String(lo));
      await priceFs.locator('input[name="max"]').fill(String(mid));
      await page.waitForTimeout(150);
      const typedNoApply = page.url() === urlBefore;
      await priceFs.locator('input[name="max"]').press('Enter');
      await page.waitForTimeout(100);
      const p = await params(page);
      const cBoth = await shownCount(page);
      await priceFs.locator('input[name="min"]').fill('');
      await priceFs.locator('input[name="max"]').fill('');
      await priceFs.locator('input[name="min"]').fill(String(mid));
      await priceFs.getByRole('button', { name: 'Aplicar' }).click();
      await page.waitForTimeout(100);
      const p1 = await params(page);
      const cOne = await shownCount(page);
      await priceFs.locator('input[name="min"]').fill(String(hi));
      await priceFs.locator('input[name="max"]').fill(String(lo));
      await priceFs.getByRole('button', { name: 'Aplicar' }).click();
      await page.waitForTimeout(100);
      const alert = await page.locator('.a2-pf__e[role="alert"]').count();
      const p3 = await params(page);
      await closeSheet(page);
      // A.10: el precio se escribe como Classic (precio_min / precio_max) y el `precio` viejo no queda en la URL.
      const pr = (q) => `${q.precio_min?.[0] ?? ''}-${q.precio_max?.[0] ?? ''}${q.precio ? ' +precio' : ''}`;
      const ok = typedNoApply && pr(p) === `${lo}-${mid}` && pr(p1) === `${mid}-` && alert === 1 && pr(p3) === `${mid}-` && cBoth > 0 && cBoth <= total && cOne <= total;
      record(S, V, 4, 'precio', ok ? 'OK' : 'FALLA', `rango ${lo}–${hi}: ${lo}-${mid} → ${cBoth}, desde ${mid} → ${cOne}; mín>máx → aviso ${alert}, URL sin cambio (${pr(p3)})`);
      await page.goto(url(store.url, '/productos'));
      await ready(page);
    }

    // 5 · talle + color en la misma variante
    await openSheet(page);
    const sizes = await options(page, 'Talle');
    if (!sizes || !colors) { record(S, V, 5, 'talle + color', 'no aplica', 'sin talles o sin colores'); await closeSheet(page); }
    else {
      const sz = sizes[0].label;
      await clickOption(page, 'Talle', sz);
      const cols = await options(page, 'Color');
      const pick = cols.find((o) => !o.disabled && o.n > 0);
      if (!pick) { record(S, V, 5, 'talle + color', 'no aplica', `ningún color en talle ${sz}`); await closeSheet(page); }
      else {
        await clickOption(page, 'Color', pick.label);
        await closeSheet(page);
        const c = await shownCount(page);
        const p = await params(page);
        record(S, V, 5, 'talle + color', c === pick.n && p.talle?.[0] === sz && p.color?.length === 1 ? 'OK' : 'FALLA', `talle ${sz} + «${pick.label}» opción ${pick.n} → ${c}; deshabilitados con el talle: ${cols.filter((o) => o.disabled).length}`);
        // «Limpiar filtros» con 2 activos quita también el talle
        await page.locator('.a2-tools__a .a2-chip:not(.a2-chip--x)', { hasText: 'Limpiar filtros' }).click();
        await page.waitForTimeout(100);
        const p2 = await params(page);
        record(S, V, '5b', '«Limpiar filtros» quita todo', !p2.talle && !p2.color && (await shownCount(page)) === total ? 'OK' : 'FALLA', JSON.stringify(Object.keys(p2)));
      }
    }

    // 6 · filtro + «Mostrar más» + tarjeta + atrás
    await page.goto(url(store.url, '/productos'));
    await ready(page);
    await openSheet(page);
    const all = (await options(page, 'Color')) ?? [];
    const big = all.filter((o) => o.n > 24).sort((a, b) => b.n - a.n)[0];
    if (!big) { record(S, V, 6, 'filtro + «Mostrar más» + atrás', 'no aplica', 'ningún color con más de 24 productos'); await closeSheet(page); }
    else {
      await clickOption(page, 'Color', big.label);
      await closeSheet(page);
      await page.locator('.a2-more button').click();
      await page.waitForFunction(() => document.querySelectorAll('.a2-grid--cat .a2-card').length > 24);
      const n1 = await cardCount(page);
      const card = page.locator('.a2-grid--cat .a2-card').nth(Math.min(n1 - 1, 27));
      const name = (await card.locator('.a2-card__n').textContent()).trim();
      await card.locator('.a2-card__n').scrollIntoViewIfNeeded();
      const yAntes = await page.evaluate(() => Math.round(scrollY));
      const u0 = page.url();
      await card.locator('.a2-card__n').click();
      await page.waitForURL((u) => u.pathname.startsWith('/producto/'));
      // Referencia: el scroll en el instante del clic (R17), no el medido antes de clickear.
      const y0 = await page.evaluate(() => window.__vis03aClickY);
      await page.waitForTimeout(400);
      await page.goBack();
      await ready(page);
      await page.waitForTimeout(600);
      const n2 = await cardCount(page);
      const y1 = await page.evaluate(() => Math.round(scrollY));
      const ok = page.url() === u0 && n2 === n1 && typeof y0 === 'number' && Math.abs(y1 - y0) < 80;
      record(S, V, 6, 'filtro + «Mostrar más» + atrás', ok ? 'OK' : 'FALLA', `«${big.label}» ${big.n}: ${n1} tarjetas, abre «${name}», vuelve con ${n2}, scroll en el clic ${y0}${y0 !== yAntes ? ` (antes de clickear ${yAntes})` : ''}→${y1}, URL igual ${page.url() === u0}`);
    }

    // 7 · URL vieja con un valor que no existe
    await page.goto(url(store.url, '/productos', '&color=zzz-no-existe&marca=nadie&segmento=xx&precio=abc'));
    await ready(page);
    const c7 = await shownCount(page);
    const chips7 = await page.locator('.a2-chip--x').count();
    record(S, V, 7, 'URL con valores inexistentes', c7 === total && chips7 === 0 ? 'OK' : 'FALLA', `${c7}/${total}, chips ${chips7}`);

    // 8 · sin resultados + «Quitar filtros»
    const priceOn = await page.goto(url(store.url, '/productos')).then(() => ready(page)).then(() => openSheet(page)).then(() => page.locator('.a2-pf').count());
    if (colors && priceOn) {
      // Un color y un precio «desde» por encima del máximo: no puede haber resultados.
      await clickOption(page, 'Color', colors[0].label);
      const hiP = Number(await page.locator('.a2-pf input[name="max"]').getAttribute('placeholder'));
      await page.locator('.a2-pf input[name="min"]').fill(String(hiP * 10 + 1));
      await page.locator('.a2-pf').getByRole('button', { name: 'Aplicar' }).click();
      await page.waitForTimeout(100);
      await closeSheet(page);
      await page.locator('.a2-empty').waitFor();
      const empty = await page.locator('.a2-empty').textContent();
      const hasMsg = /No hay productos con estos filtros\./.test(empty);
      await page.locator('.a2-empty button', { hasText: 'Quitar filtros' }).click();
      await ready(page);
      const c8 = await shownCount(page);
      const p8 = await params(page);
      record(S, V, 8, 'sin resultados + «Quitar filtros»', hasMsg && c8 === total && !p8.color && !p8.precio && !p8.precio_min && !p8.precio_max ? 'OK' : 'FALLA', `mensaje ${hasMsg}; después ${c8}/${total}`);
    } else { record(S, V, 8, 'sin resultados', 'no aplica'); await closeSheet(page).catch(() => {}); }

    // 9 · «Ver todos» con búsqueda
    await openSheet(page);
    const more = page.locator('.a2-flt__more');
    if (!(await more.count())) { record(S, V, 9, '«Ver todos» + búsqueda', 'no aplica', `${(await options(page, 'Color'))?.length ?? 0} colores (24 o menos)`); }
    else {
      const label = await more.textContent();
      const nAll = Number(label.match(/\((\d+)\)/)?.[1]);
      await more.click();
      const expanded = await more.getAttribute('aria-expanded');
      const shown = (await options(page, 'Color')).length;
      const sample = (await options(page, 'Color'))[Math.floor(shown / 2)].label;
      const q = sample.slice(0, 3);
      await page.locator('.a2-flt__q input').fill(q);
      const found = await options(page, 'Color');
      const allMatch = found.every((o) => o.label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')));
      await page.locator('.a2-flt__q input').fill('qqqzzz');
      const none = await page.locator('.a2-flt p.a2-muted', { hasText: 'No hay colores con ese nombre.' }).count();
      await more.click();
      const back = (await options(page, 'Color')).length;
      const ok = expanded === 'true' && shown === nAll && found.length > 0 && allMatch && none === 1 && back <= 25;
      record(S, V, 9, '«Ver todos» + búsqueda', ok ? 'OK' : 'FALLA', `${label.trim()}: muestra ${shown}; «${q}» → ${found.length} (todos coinciden: ${allMatch}); sin coincidencias → aviso ${none}; «Ver menos» → ${back}`);
    }
    await closeSheet(page);

    // 10 · teclado
    await page.locator('.a2-tools__f').focus();
    await page.keyboard.press('Enter');
    await page.locator('.a2-flt[role="dialog"]').waitFor();
    await page.waitForTimeout(100);
    const inside = await page.evaluate(() => !!document.activeElement?.closest('.a2-flt'));
    let trapped = true;
    for (let i = 0; i < 80; i++) { await page.keyboard.press('Tab'); if (!(await page.evaluate(() => !!document.activeElement?.closest('.a2-flt')))) { trapped = false; break; } }
    await page.keyboard.press('Escape');
    await page.locator('.a2-flt[role="dialog"]').waitFor({ state: 'detached' });
    await page.waitForTimeout(100);
    const returned = await page.evaluate(() => document.activeElement?.classList.contains('a2-tools__f'));
    record(S, V, 10, 'teclado', inside && trapped && returned ? 'OK' : 'FALLA', `foco adentro ${inside}; Tab atrapado ${trapped}; Escape → foco en «Filtrar» ${returned}`);

    // 11 · apagado
    await page.goto(`${store.url}/productos?${Q}`);
    await ready(page);
    await page.locator('.a2-tools__f').click().catch(() => {});
    const legends = await page.evaluate(() => [...document.querySelectorAll('.a2-flt legend')].map((l) => l.textContent));
    const offOk = !legends.some((l) => ['Color', 'Marca', 'Segmento', 'Precio'].includes(l));
    record(S, V, 11, 'sin el parámetro: apagado', offOk ? 'OK' : 'FALLA', `secciones: ${legends.join(', ') || '(sin hoja)'}`);

    const fx = await sideEffects(page);
    // La tienda guarda «[]» apenas carga el catálogo (igual en la base 8ef09c1, sin filtros): vacío = null o
    // una lista sin líneas. Cualquier línea en el carrito es falla.
    let lineas = NaN;
    try { lineas = fx.cart === null ? 0 : (Array.isArray(JSON.parse(fx.cart)) ? JSON.parse(fx.cart).length : NaN); } catch { /* NaN = falla */ }
    record(S, V, 'Σ', 'carrito y eventos de compra', lineas === 0 && fx.buys === 0 ? 'OK' : 'FALLA', `carrito ${fx.cart === null ? 'sin guardar' : `${fx.cart.length} B, ${Number.isNaN(lineas) ? 'ilegible' : `${lineas} línea(s)`}`}; eventos de compra ${fx.buys}`);
    record(S, V, 'Σ', 'errores de la página', errors.length === 0 ? 'OK' : 'FALLA', errors.slice(0, 3).join(' | '));
    if (timings.length) record(S, V, 'Σ', 'clic a lista nueva (ms)', 'info', timings.join(', '));
    if (outDir) await page.screenshot({ path: resolve(outDir, `${S}-${V}-final.png`) });
  } catch (e) {
    record(S, V, '!', 'excepción', 'FALLA', e.message.split('\n')[0]);
    if (outDir) await page.screenshot({ path: resolve(outDir, `${S}-${V}-error.png`) }).catch(() => {});
  }
  await ctx.close();
}

/** Capturas con la hoja abierta y filtros elegidos, para mirar a ojo (muchos colores, deshabilitados). */
async function shots(browser, store, vp) {
  if (!outDir) return;
  const ctx = await newContext(browser, vp);
  const page = await ctx.newPage();
  await page.goto(url(store.url, '/productos'));
  await ready(page);
  await openSheet(page);
  await page.screenshot({ path: resolve(outDir, `${store.id}-${vp.id}-hoja.png`), fullPage: false });
  const more = page.locator('.a2-flt__more');
  if (await more.count()) { await more.click(); await page.screenshot({ path: resolve(outDir, `${store.id}-${vp.id}-hoja-todos.png`) }); await more.click(); }
  const cols = await options(page, 'Color');
  if (cols?.length) { await clickOption(page, 'Color', cols[0].label); await page.screenshot({ path: resolve(outDir, `${store.id}-${vp.id}-hoja-elegido.png`) }); }
  await closeSheet(page);
  await page.screenshot({ path: resolve(outDir, `${store.id}-${vp.id}-chips.png`) });
  await ctx.close();
}

const browser = await chromium.launch();
for (const s of stores) for (const vp of VIEWPORTS) { await runStore(browser, s, vp); await shots(browser, s, vp); }
await browser.close();
console.log(`\nEscrituras cortadas: ${stats.blocked} (${[...new Set(stats.writes)].join(', ') || 'ninguna'}); terceros cortados: ${stats.thirdParty}`);
const fails = results.filter((r) => r.estado === 'FALLA').length;
console.log(`${results.filter((r) => r.estado === 'OK').length} OK · ${fails} FALLA · ${results.filter((r) => r.estado === 'no aplica').length} no aplica`);
if (outDir) writeFileSync(resolve(outDir, 'resultados.json'), JSON.stringify({ results, stats }, null, 2));
process.exit(fails ? 1 : 0);
