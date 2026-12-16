#!/usr/bin/env node
/**
 * SELECTOR DE PRENDAS del combo con una lista LARGA (10 shorts con stock real
 * distinto), en escritorio y celular, con Supabase simulado (sin red real).
 *
 *   # vite local (desde la raíz del repo):
 *   VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba \
 *     npx vite --host 127.0.0.1 --port 5262 --strictPort
 *   # pruebas (PW_DIR=<carpeta con node_modules/playwright>):
 *   BASE=http://127.0.0.1:5262 OUT=<carpeta de capturas> node e2e/combos/selector.mjs
 *
 * En el panel de la ficha, el panel del carrito y la página del combo:
 *  S1 al tocar una prenda, su color y talle se abren JUSTO DEBAJO de su fila
 *     (no al final de la lista) y quedan a la vista sin desplazarse a mano;
 *  S2 la prenda elegida se destaca (aria-pressed, aro) y las demás se atenúan;
 *  S3 al cambiar de prenda se cierra el bloque anterior y se abre el de la nueva;
 *  S4 con color y talle elegidos aparece «Listo: <color> · <talle>»;
 *  S5 una prenda de un solo color y talle queda lista sola, con la misma confirmación;
 *  S6 (ficha) si falta el talle de la prenda original, el panel lo marca y se
 *     completa ahí mismo; su foto conserva la proporción (no se estira);
 *  S7 el botón de abajo dice exactamente qué falta: la prenda, su color o su talle;
 *  S8 el precio final dice con qué medios de pago se paga (configuración de la tienda).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { installMock, MOCK_URL } from '../classic-fix-01/mock.mjs';
import { cerrarImagenes, imagen } from '../classic-fix-01/imagenes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PW_DIR = process.env.PW_DIR || path.resolve(HERE, '../..');
const { chromium } = createRequire(path.join(PW_DIR, 'package.json'))('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:5262';
const OUT = path.resolve(process.env.OUT || path.join(HERE, '../../node_modules/.cache/combos-selector'));
const SOLO = process.env.SOLO ? new RegExp(process.env.SOLO) : null;
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = {
  escritorio: { viewport: { width: 1440, height: 900 } },
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

const COMPANY = '00000000-0000-4000-8000-00000000c1a5';
const REMERA = '11111111-1111-4111-8111-111111111111';
const K_CART = 'procurva_storefront_cart_v1';
const uuid = (n) => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`;
const vid = (p, n) => `44444444-4444-4444-8${String(p).padStart(3, '0')}-${String(n).padStart(12, '0')}`;

const imagenes = { 'remera.jpg': await imagen(800, 1000, 'Remera') };
for (let i = 1; i <= 10; i++) imagenes[`short${i}.jpg`] = await imagen(800, 1000, `Short ${i}`, i * 30);

const base = {
  company_id: COMPANY, description: 'Producto sintético para pruebas.', status: 'Activo', compare_at_price: null, product_media: [],
  catalog_visible: true, created_at: '2026-11-20T12:00:00-03:00', is_featured: true, is_new_arrival: true, track_stock: true,
};
const variante = (id, color, size, stock) => ({ id, company_id: COMPANY, color, size, stock, price: null, sku: null, image_url: null });

// La prenda de la ficha: tres talles, ninguno elegido de entrada.
const remera = {
  ...base, id: REMERA, name: 'Remera lisa', retail_price: 20000, retail_price_transfer: 18000, retail_price_card: 20000,
  image_url: `${MOCK_URL}/img/remera.jpg`, images: [`${MOCK_URL}/img/remera.jpg`], categories: ['Remeras'],
  product_variants: [variante(vid(0, 1), 'Blanco', 'S', 2), variante(vid(0, 2), 'Blanco', 'M', 0), variante(vid(0, 3), 'Blanco', 'L', 3)],
};
// Diez shorts: dos colores y tres talles con stock distinto; el 3 tiene un solo color y talle.
const shorts = Array.from({ length: 10 }, (_, k) => {
  const i = k + 1;
  const vs =
    i === 3
      ? [variante(vid(i, 1), 'Negro', 'Único', 4)]
      : [
          variante(vid(i, 1), 'Azul', 'S', i % 2),
          variante(vid(i, 2), 'Azul', 'M', 3),
          variante(vid(i, 3), 'Azul', 'L', 0),
          variante(vid(i, 4), 'Rojo', 'M', i % 3 === 0 ? 0 : 2),
          variante(vid(i, 5), 'Rojo', 'L', 1),
        ];
  return {
    ...base, id: uuid(i), name: `Short ${String(i).padStart(2, '0')}`, retail_price: 15000 + i * 100, retail_price_transfer: 13500 + i * 100, retail_price_card: 15000 + i * 100,
    image_url: `${MOCK_URL}/img/short${i}.jpg`, images: [`${MOCK_URL}/img/short${i}.jpg`], categories: ['Shorts'], product_variants: vs,
  };
});
const combo = {
  id: 'cccccccc-0000-4000-8000-000000000001', company_id: COMPANY, name: 'Remera + short', slug: 'remera-short', description: 'Armá tu conjunto.', badge_text: null, image_url: null,
  groups: [
    { id: 'g1', label: 'Remera', qty: 1, items: [{ type: 'category', id: 'Remeras' }] },
    { id: 'g2', label: 'Short', qty: 1, items: [{ type: 'category', id: 'Shorts' }] },
  ],
  benefit_type: 'price', benefit_value: 30000, benefit_target: 'all', benefit_group_id: null, channel: 'retail', payment_methods: null,
  stackable_with_promotions: false, stackable_with_coupons: true, starts_at: null, ends_at: null, is_active: true, apply_in_store: true, apply_in_pos: true, revision: 1,
};
const lineaRemera = {
  product_id: REMERA, variant_id: vid(0, 1), name: remera.name, categories: ['Remeras'], size: 'S', color: 'Blanco',
  unit_price: 20000, unit_price_cash: 18000, qty: 1, image_url: remera.image_url,
};

const datos = {
  tienda: {
    company_id: COMPANY, name: 'Tienda de Prueba', plan: 'PROFESIONAL', store_type: 'retail', mode: 'retail', store_key: 'retail',
    slug: 'prueba', requires_password: false, active: true, message: null, shipping_message: null, logo_url: null, product_filter: null,
    settings: { color_primary: '#111111', color_accent: '#111111', newsletter_popup_enabled: false, require_delivery_time: false, whatsapp: '5493415550000' },
  },
  tablas: { products: [remera, ...shorts], ecommerce_combos: [combo], catalog_category_order: [], catalog_banners: [], catalog_custom_sections: [] },
  envios: [],
  imagenes,
  rpc: {},
};

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const quieto = async (page, ms = 500) => {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
};
const texto = (loc) => loc.first().innerText().then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');

/** El punto de arriba del elemento se ve de verdad (nada lo tapa: pie del panel, barra fija, etc.). */
const aLaVista = (loc) =>
  loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const y = r.top + Math.min(24, r.height / 2);
    if (y < 0 || y > window.innerHeight) return false;
    const hit = document.elementFromPoint(r.left + r.width / 2, y);
    return !!hit && el.contains(hit);
  }).catch(() => false);

/**
 * S1–S5 sobre un selector de shorts dentro de `scope`. Elige el short 8 (abajo en
 * la lista larga), lo completa y cambia al short 3 (un solo color y talle).
 */
async function probarSelector(page, scope, tag, captura, cta) {
  const picker = scope.locator('[data-combo-picker="g2"]').first();
  await picker.waitFor({ timeout: 10000 });
  // Una tarjeta por color: 9 shorts en azul y rojo + el short 3 en un solo color = 19.
  const verTodas = picker.getByRole('button', { name: /Ver las 19 opciones/ });
  if (await verTodas.count()) await verTodas.click();
  const nombre = (n, color) => `Short ${String(n).padStart(2, '0')}${color ? ` - ${color}` : ''}`;
  const tarjeta = (n, color) => picker.locator('ul > li').filter({ has: page.getByText(nombre(n, color), { exact: true }) }).first();
  check(`${tag} lista larga: una tarjeta por color, las 19 a la vista`, (await picker.locator('ul > li:not([data-combo-choice])').count()) === 19);
  check(
    `${tag} S9 el short 8 aparece una vez por color y el short 3 (un color) una sola vez`,
    (await tarjeta(8, 'Azul').count()) === 1 && (await tarjeta(8, 'Rojo').count()) === 1 && (await tarjeta(3).count()) === 1,
  );
  check(`${tag} S7 sin prenda elegida el botón pide la prenda`, (await texto(cta)) === 'Elegí tu short', await texto(cta));

  // S1 · short 8 rojo
  const t8 = tarjeta(8, 'Rojo');
  await t8.locator('button').first().click();
  await page.waitForTimeout(700);
  const bloque = picker.locator('[data-combo-choice]');
  check(`${tag} S7 con la tarjeta de un color elegida el botón pide el talle`, (await texto(cta)) === 'Elegí el talle de tu short', await texto(cta));
  check(`${tag} S9 el color ya viene elegido: no se vuelve a preguntar`, (await bloque.getByRole('group', { name: 'Color' }).count()) === 0);
  check(`${tag} S1 un solo bloque de color y talle, el del short 8`, (await bloque.count()) === 1 && (await bloque.getAttribute('data-combo-choice')) === uuid(8));
  const c8 = await t8.boundingBox();
  const b8 = await bloque.boundingBox();
  const hueco = b8 && c8 ? Math.round(b8.y - (c8.y + c8.height)) : null;
  check(`${tag} S1 el bloque queda justo debajo de la fila de la tarjeta`, hueco != null && hueco >= 0 && hueco <= 32, `hueco ${hueco} px`);
  const ultima = await picker.locator('ul > li:not([data-combo-choice])').last().boundingBox();
  check(`${tag} S1 no queda al final de la lista`, !!ultima && !!b8 && b8.y < ultima.y);
  check(`${tag} S1 el bloque queda a la vista sin desplazarse a mano`, await aLaVista(bloque));

  // S2 · destacado
  const pressed = await t8.locator('button').first().getAttribute('aria-pressed');
  const opacidadOtra = await tarjeta(8, 'Azul').locator('button').first().evaluate((el) => Number(getComputedStyle(el).opacity));
  check(`${tag} S2 la elegida se destaca y las demás se atenúan`, pressed === 'true' && opacidadOtra < 1, `aria-pressed ${pressed} · opacidad otra ${opacidadOtra}`);

  // S4 · color y talle, con confirmación
  check(`${tag} S4 sin elegir todavía no dice «Listo»`, (await bloque.locator('[data-combo-ready]').count()) === 0, await texto(bloque.getByRole('status')));
  const talles = bloque.getByRole('group', { name: 'Talle' });
  check(`${tag} S4 los talles aparecen a la vista`, await aLaVista(talles));
  // Short 8 rojo: M y L con stock (el talle sin stock queda deshabilitado en el azul L).
  await talles.getByRole('button', { name: 'M', exact: true }).click();
  await page.waitForTimeout(300);
  const listo = await texto(bloque.locator('[data-combo-ready]'));
  check(`${tag} S4 confirmación con color y talle`, listo === 'Listo: Rojo · M', listo);
  check(`${tag} S7 con todo elegido el botón se habilita`, !(await cta.first().isDisabled()) && !/^Elegí/.test(await texto(cta)), await texto(cta));
  const pago = await texto(page.locator('[data-combo-pay]:visible'));
  check(`${tag} S8 el precio final dice con qué medios se paga`, pago === 'Con transferencia o efectivo', pago);
  await page.screenshot({ path: path.join(OUT, `${captura}-1-elegido.png`) });

  // S3 + S5 · cambiar al short 3 (un solo color y talle)
  const t3 = tarjeta(3);
  await t3.locator('button').first().click();
  await page.waitForTimeout(700);
  check(`${tag} S3 al cambiar se cierra el anterior y se abre el nuevo`, (await bloque.count()) === 1 && (await bloque.getAttribute('data-combo-choice')) === uuid(3));
  const c3 = await t3.boundingBox();
  const b3 = await bloque.boundingBox();
  const hueco3 = b3 && c3 ? Math.round(b3.y - (c3.y + c3.height)) : null;
  check(`${tag} S3 el nuevo bloque queda debajo de su fila`, hueco3 != null && hueco3 >= 0 && hueco3 <= 32, `hueco ${hueco3} px`);
  check(`${tag} S3 el nuevo bloque queda a la vista`, await aLaVista(bloque));
  const listo3 = await texto(bloque.locator('[data-combo-ready]'));
  check(`${tag} S5 prenda de un solo color y talle: lista sola`, listo3 === 'Listo: Negro · Único', listo3);
  await page.screenshot({ path: path.join(OUT, `${captura}-2-cambio.png`) });
}

const browser = await chromium.launch();
try {
  for (const [vista, opts] of Object.entries(VIEWPORTS)) {
    if (SOLO && !SOLO.test(vista)) continue;
    const errores = [];

    // ── Ficha: panel del combo, con la prenda original sin talle ─────────────
    {
      const tag = `[ficha · ${vista}]`;
      const ctx = await browser.newContext(opts);
      const log = await installMock(ctx, datos, { base: BASE });
      const page = await ctx.newPage();
      page.on('pageerror', (err) => errores.push(err.message));
      await page.goto(`${BASE}/producto/${REMERA}`);
      await quieto(page);
      await page.locator('[data-combo-hint="remera-short"]').first().click();
      const panel = page.locator('[data-combo-sheet] [role="dialog"]');
      await panel.waitFor({ timeout: 10000 });
      const own = panel.locator('[data-combo-own]');
      check(`${tag} S6 falta el talle de la remera: el panel lo marca`, (await own.getAttribute('data-combo-own')) === 'falta' && /Elegí el talle de tu remera para completar el combo/.test(await texto(own.getByRole('status'))), await texto(own.getByRole('status')));
      check(`${tag} S6 el talle sin stock no se puede elegir`, await own.getByRole('group', { name: 'Talle de tu prenda' }).getByRole('button', { name: 'M', exact: true }).isDisabled());
      const foto = await own.locator('img').first().boundingBox();
      const prop = foto ? foto.height / foto.width : 0;
      check(`${tag} S6 la foto de la remera conserva su proporción (4:5, sin estirarse)`, Math.abs(prop - 1.25) < 0.03, `alto/ancho ${prop.toFixed(3)}`);
      check(`${tag} S7 falta el talle de la remera: el botón lo dice`, (await texto(panel.locator('footer button'))) === 'Elegí el talle de tu remera', await texto(panel.locator('footer button')));
      await own.getByRole('group', { name: 'Talle de tu prenda' }).getByRole('button', { name: 'L', exact: true }).click();
      await page.waitForTimeout(300);
      check(`${tag} S6 se completa en el mismo panel, con confirmación`, (await own.getAttribute('data-combo-own')) === 'lista' && (await texto(own.locator('[data-combo-ready]'))) === 'Listo: Blanco · L', await texto(own.getByRole('status')));
      await probarSelector(page, panel, tag, `ficha-${vista}`, panel.locator('footer button'));
      const cta = panel.locator('footer button');
      check(`${tag} con todo elegido se puede agregar el combo`, !(await cta.isDisabled()) && /Agregar el combo/.test(await texto(cta)), await texto(cta));
      check(`${tag} sin escrituras a tablas`, log.escrituras.length === 0, log.escrituras.join(', '));
      await ctx.close();
    }

    // ── Carrito: sugerencia → panel con lo que falta ─────────────────────────
    {
      const tag = `[carrito · ${vista}]`;
      const ctx = await browser.newContext(opts);
      await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [K_CART, JSON.stringify([lineaRemera])]);
      const log = await installMock(ctx, datos, { base: BASE });
      const page = await ctx.newPage();
      page.on('pageerror', (err) => errores.push(err.message));
      await page.goto(`${BASE}/carrito`);
      await quieto(page, 800);
      const sug = page.locator('[data-combo-suggestion="remera-short"]').first();
      await sug.waitFor({ timeout: 10000 }).catch(() => {});
      await sug.getByRole('button', { name: 'Agregar' }).click();
      const panel = page.locator('[data-combo-sheet] [role="dialog"]');
      await panel.waitFor({ timeout: 10000 });
      check(`${tag} el panel no pide la remera (ya está en el carrito)`, (await panel.locator('[data-combo-own]').count()) === 0);
      await probarSelector(page, panel, tag, `carrito-${vista}`, panel.locator('footer button'));
      check(`${tag} sin escrituras a tablas`, log.escrituras.length === 0, log.escrituras.join(', '));
      await ctx.close();
    }

    // ── Página del combo ─────────────────────────────────────────────────────
    {
      const tag = `[página · ${vista}]`;
      const ctx = await browser.newContext(opts);
      const log = await installMock(ctx, datos, { base: BASE });
      const page = await ctx.newPage();
      page.on('pageerror', (err) => errores.push(err.message));
      await page.goto(`${BASE}/combo/remera-short`);
      await quieto(page, 800);
      // La remera es la única opción de su grupo: viene elegida y el botón pide su talle.
      const ctaPagina = page.locator('[data-combo-cta]:visible');
      check(`${tag} S7 la remera (única opción) ya viene elegida: el botón pide su talle`, (await texto(ctaPagina)) === 'Elegí el talle de tu remera', await texto(ctaPagina));
      await page.locator('[data-combo-slot="g1#0"] [data-combo-choice]').getByRole('group', { name: 'Talle' }).getByRole('button', { name: 'L', exact: true }).click();
      await page.waitForTimeout(400);
      await probarSelector(page, page.locator('[data-combo-slot="g2#0"]'), tag, `pagina-${vista}`, ctaPagina);
      check(`${tag} sin escrituras a tablas`, log.escrituras.length === 0, log.escrituras.join(', '));
      await ctx.close();
    }

    check(`[${vista}] sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 300));
  }
} finally {
  await browser.close();
  await cerrarImagenes?.();
}

const ok = results.filter((r) => r.ok).length;
console.log(`\n${ok}/${results.length} verificaciones OK · capturas en ${OUT}`);
for (const r of results.filter((x) => !x.ok)) console.log(`  FALLA ${r.name}`);
process.exit(ok === results.length ? 0 : 1);
