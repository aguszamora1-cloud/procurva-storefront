/**
 * STOREFRONT-PERF-01 · Recorrido de compra completo, main contra la rama, en Classic y Mostrador.
 *
 * Con Supabase SIMULADO (e2e/combos/comun.mjs): nada llega a producción. En cada tema y pantalla hace
 * el mismo recorrido en los dos builds y exige que coincidan el texto visible de cada paso, las
 * lecturas a Supabase y el pedido que recibe el servidor simulado:
 *   portada → productos → ficha (color y talle) → agregar → carrito → página del combo → checkout → pedido
 *
 *   BASE=<rama> BASE_REF=<main> PW_DIR=<carpeta con playwright> node scripts/perf/recorrido-compra.mjs
 */
import {
  chromium, installMock, VIEWPORTS, K_CART, ORDER_ID, SHORT, datos, linea, check, cerrar, quieto, visible, completarCheckout, confirmar,
} from '../../e2e/combos/comun.mjs';

const { BASE, BASE_REF } = process.env;
if (!BASE || !BASE_REF) { console.error('Faltan BASE y BASE_REF'); process.exit(2); }
const TEMAS = {
  classic: { s: {}, es: () => !document.querySelector('.ms') },
  mostrador: {
    s: { template: { id: 'mostrador', version: 2 }, sections: { outfits: false, trustBadges: false, reels: false, probador: false } },
    es: () => !!document.querySelector('.ms'),
  },
};
const browser = await chromium.launch();
const leer = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
/** Igual que e2e/combos/paridad.mjs: id al azar del pedido, sello de tiempo y puerto local. */
const normal = (v, base) => {
  if (Array.isArray(v)) return v.map((x) => normal(x, base));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'captured_at' && !(k === 'id' && 'items' in v)).map(([k, x]) => [k, normal(x, base)]));
  return typeof v === 'string' ? v.split(base).join('http://tienda') : v;
};

async function recorrer(base, tema, vista) {
  const pedidos = [];
  const errores = [];
  const lecturas = {};
  const pasos = {};
  const ctx = await browser.newContext(VIEWPORTS[vista]);
  await installMock(ctx, datos({ s: TEMAS[tema].s, rpc: { create_catalog_order_dedup: (b) => (pedidos.push(b), ORDER_ID) } }), { base });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('request', (q) => {
    const m = q.method() !== 'OPTIONS' && q.url().match(/\/rest\/v1\/((?:rpc\/)?[a-z_0-9]+)/);
    if (m) lecturas[m[1]] = (lecturas[m[1]] || 0) + 1;
  });
  const ir = async (ruta, paso) => {
    await page.goto(base + ruta);
    await quieto(page, 1200);
    pasos[paso] = await leer(page);
  };
  await ir('/', 'portada');
  const esTema = await page.evaluate(TEMAS[tema].es);
  await ir('/productos', 'productos');
  await ir(`/producto/${SHORT}`, 'ficha');
  for (const n of [/^azul$/i, /^(talle )?m$/i]) {
    const op = await visible(page.getByRole('radio', { name: n }).or(page.getByRole('button', { name: n })));
    await op.evaluate((el) => el.click(), null, { timeout: 8000 }); // en Classic el radio es sr-only dentro de su etiqueta
  }
  await (await visible(page.getByRole('button', { name: /agregar (al|a la)|añadir|sumar al/i }))).click({ timeout: 8000 });
  await quieto(page, 900);
  pasos['ficha con el producto agregado'] = await leer(page);
  const guardado = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), K_CART)) || '[]');
  await ir('/combo/remera-short', 'página del combo');
  // Remera + short: el combo se tiene que aplicar en el carrito y en el pedido.
  await page.evaluate(([k, extra]) => localStorage.setItem(k, JSON.stringify([...JSON.parse(localStorage.getItem(k) || '[]'), extra])), [K_CART, linea.remera(1)]);
  await ir('/carrito', 'carrito');
  await (await visible(page.getByRole('link', { name: /finalizar|checkout|iniciar compra|pagar/i }).or(page.getByRole('button', { name: /finalizar|iniciar compra/i })))).click({ timeout: 8000 });
  await page.waitForURL(/\/checkout/, { timeout: 10000 });
  await quieto(page, 900);
  await completarCheckout(page);
  pasos.checkout = await leer(page);
  await confirmar(page);
  for (let i = 0; i < 40 && !pedidos.length; i++) await page.waitForTimeout(250);
  await quieto(page, 900);
  pasos['después del pedido'] = await leer(page);
  await ctx.close();
  return { pasos, pedido: normal(pedidos[0] ?? null, base), n: pedidos.length, errores, lecturas, esTema, guardado };
}

try {
  for (const tema of Object.keys(TEMAS)) {
    for (const vista of ['celular', 'escritorio']) {
      const id = `${tema} · ${vista}`;
      const a = await recorrer(BASE_REF, tema, vista);
      const b = await recorrer(BASE, tema, vista);
      check(`[${id}] los dos pintan ${tema}`, a.esTema && b.esTema);
      for (const p of Object.keys(a.pasos)) {
        const igual = a.pasos[p] === b.pasos[p] && a.pasos[p].length > 40;
        let det = `${a.pasos[p].length} caracteres`;
        if (!igual) { let k = 0; while (a.pasos[p][k] === b.pasos[p]?.[k] && k < a.pasos[p].length) k++; det = `main «${a.pasos[p].slice(k, k + 120)}» ≠ rama «${b.pasos[p]?.slice(k, k + 120)}»`; }
        check(`[${id}] ${p}: mismo texto`, igual, det);
      }
      check(`[${id}] la ficha guarda la misma línea`, a.guardado.length === 1 && JSON.stringify(a.guardado) === JSON.stringify(b.guardado), `${a.guardado[0]?.name} ${a.guardado[0]?.color}/${a.guardado[0]?.size}`);
      check(`[${id}] un pedido, idéntico`, a.n === 1 && b.n === 1 && JSON.stringify(a.pedido) === JSON.stringify(b.pedido), `total ${b.pedido?.p_order?.total}`);
      check(`[${id}] el pedido lleva el combo`, (b.pedido?.p_order?.items ?? []).filter((l) => l.combo_id).length === 2);
      const dif = [...new Set([...Object.keys(a.lecturas), ...Object.keys(b.lecturas)])].filter((k) => a.lecturas[k] !== b.lecturas[k]);
      check(`[${id}] mismas lecturas`, dif.length === 0, dif.map((k) => `${k} ${a.lecturas[k] || 0}/${b.lecturas[k] || 0}`).join(', ') || `${Object.keys(a.lecturas).length} distintas`);
      check(`[${id}] sin errores de página`, !a.errores.length && !b.errores.length, [...a.errores, ...b.errores].join(' | ').slice(0, 200));
    }
  }
} catch (e) {
  check('el recorrido termina sin errores', false, String(e?.stack ?? e).slice(0, 700));
} finally {
  await cerrar(browser);
}
