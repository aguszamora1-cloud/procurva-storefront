/**
 * COMBOS de productos · piezas comunes de las pruebas en navegador
 * (plantillas.mjs, reglas.mjs, paridad.mjs y rendimiento.mjs).
 *
 * Todo es sintético: Supabase simulado (../classic-fix-01/mock.mjs), fotos
 * generadas y cualquier host externo cortado. Nunca contra producción.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { installMock, MOCK_URL } from '../classic-fix-01/mock.mjs';
import { cerrarImagenes, imagen } from '../classic-fix-01/imagenes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PW_DIR = process.env.PW_DIR || path.resolve(HERE, '../..');
export const { chromium } = createRequire(path.join(PW_DIR, 'package.json'))('playwright');
export const SOLO = process.env.SOLO ? new RegExp(process.env.SOLO) : null;
export const outDir = (nombre) => {
  const dir = path.resolve(process.env.OUT || path.join(HERE, '../../node_modules/.cache', nombre));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
export { installMock, MOCK_URL, cerrarImagenes };

export const VIEWPORTS = {
  escritorio: { viewport: { width: 1440, height: 900 } },
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

export const COMPANY = '00000000-0000-4000-8000-00000000c1a5';
export const ORDER_ID = '99999999-9999-4999-8999-999999999999';
export const COMBO_ID = 'cccccccc-0000-4000-8000-000000000001';
export const REMERA = '11111111-1111-4111-8111-111111111111';
export const ESTAMPADA = '11111111-1111-4111-8111-111111111112';
export const SHORT = '11111111-1111-4111-8111-222222222222';
export const GORRA = '11111111-1111-4111-8111-333333333333';
export const CAMPERA = '11111111-1111-4111-8111-444444444444';
export const V_REMERA = '22222222-2222-4222-8222-000000000001';
export const V_ESTAMPADA = '22222222-2222-4222-8222-000000000011';
export const V_SHORT_AZUL_M = '22222222-2222-4222-8222-000000000002';
export const V_SHORT_AZUL_L = '22222222-2222-4222-8222-000000000003';
export const V_SHORT_ROJO_M = '22222222-2222-4222-8222-000000000004';
export const V_SHORT_ROJO_L = '22222222-2222-4222-8222-000000000005';
export const V_GORRA = '22222222-2222-4222-8222-000000000006';
export const V_CAMPERA_S = '22222222-2222-4222-8222-000000000007';
export const V_CAMPERA_M = '22222222-2222-4222-8222-000000000008';
export const ACCOUNT = { name: 'Banco Ejemplo', alias: 'tienda.prueba.mp', cbu: '', holder: 'Tienda de Prueba', cuit: '', details: '' };
export const RETIRO = { id: 'retiro', name: 'Retiro en el local', isPickup: true, pickupAddress: 'Calle Falsa 123', cost: 0, isActive: true };
export const K_CART = 'procurva_storefront_cart_v1';
export const K_CUPON = `procurva_saved_coupon:${COMPANY}`;

export const imagenes = {
  'remera.jpg': await imagen(800, 1000, 'Remera'),
  'estampada.jpg': await imagen(800, 1000, 'Estampada', 40),
  'short.jpg': await imagen(800, 1000, 'Short', 20),
  'gorra.jpg': await imagen(800, 1000, 'Gorra', 60),
  'campera.jpg': await imagen(800, 1000, 'Campera', 80),
};
const img = (n) => `${MOCK_URL}/img/${n}.jpg`;
const base = {
  company_id: COMPANY, description: 'Producto sintético para pruebas.', status: 'Activo', compare_at_price: null, product_media: [],
  catalog_visible: true, created_at: '2026-11-20T12:00:00-03:00', is_featured: true, is_new_arrival: true, track_stock: true,
};
const v = (id, size, color, stock) => ({ id, company_id: COMPANY, size, color, stock, price: null, sku: null, image_url: null });

export const remera = {
  ...base, id: REMERA, name: 'Remera lisa', retail_price: 20000, retail_price_transfer: 18000, retail_price_card: 20000, wholesale_price: 12000,
  image_url: img('remera'), images: [img('remera')], categories: ['Remeras'], product_variants: [v(V_REMERA, 'Único', 'Negro', 9)],
};
export const estampada = {
  ...base, id: ESTAMPADA, name: 'Remera estampada', retail_price: 22000, retail_price_transfer: 19800, retail_price_card: 22000, wholesale_price: 13000,
  image_url: img('estampada'), images: [img('estampada')], categories: ['Remeras'], product_variants: [v(V_ESTAMPADA, 'Único', 'Blanco', 4)],
};
export const short = {
  ...base, id: SHORT, name: 'Short deportivo', retail_price: 15000, retail_price_transfer: 13500, retail_price_card: 15000, wholesale_price: 9000,
  image_url: img('short'), images: [img('short')], categories: ['Shorts'],
  product_variants: [v(V_SHORT_AZUL_M, 'M', 'Azul', 3), v(V_SHORT_AZUL_L, 'L', 'Azul', 0), v(V_SHORT_ROJO_M, 'M', 'Rojo', 2), v(V_SHORT_ROJO_L, 'L', 'Rojo', 1)],
};
export const gorra = {
  ...base, id: GORRA, name: 'Gorra trucker', retail_price: 10000, retail_price_transfer: 9000, retail_price_card: 10000, wholesale_price: 6000,
  image_url: img('gorra'), images: [img('gorra')], categories: ['Accesorios'], product_variants: [v(V_GORRA, 'Único', 'Negro', 8)],
};
export const campera = {
  ...base, id: CAMPERA, name: 'Campera rompeviento', retail_price: 60000, retail_price_transfer: 54000, retail_price_card: 60000, wholesale_price: 36000,
  image_url: img('campera'), images: [img('campera')], categories: ['Camperas'], product_variants: [v(V_CAMPERA_S, 'S', 'Verde', 6), v(V_CAMPERA_M, 'M', 'Verde', 6)],
};
export const PRODUCTOS = [remera, estampada, short, gorra, campera];

/** «Remera + short por $30.000»: no acumula con promos, sí con cupones, todos los medios. */
export const combo = (extra = {}) => ({
  id: COMBO_ID, company_id: COMPANY, name: 'Remera + short', slug: 'remera-short', description: 'Armá tu conjunto.', badge_text: null, image_url: null,
  groups: [
    { id: 'g1', label: 'Remera', qty: 1, items: [{ type: 'category', id: 'Remeras' }] },
    { id: 'g2', label: 'Short', qty: 1, items: [{ type: 'category', id: 'Shorts' }] },
  ],
  benefit_type: 'price', benefit_value: 30000, benefit_target: 'all', benefit_group_id: null, channel: 'retail', payment_methods: null,
  stackable_with_promotions: false, stackable_with_coupons: true, starts_at: null, ends_at: null, is_active: true, apply_in_store: true, apply_in_pos: true, revision: 1,
  ...extra,
});

/** Líneas guardadas en el carrito, como las deja la ficha de cada producto. */
export const linea = {
  remera: (qty = 1) => ({ product_id: REMERA, variant_id: V_REMERA, name: remera.name, categories: ['Remeras'], size: 'Único', color: 'Negro', unit_price: 20000, unit_price_cash: 18000, qty, image_url: remera.image_url }),
  estampada: (qty = 1) => ({ product_id: ESTAMPADA, variant_id: V_ESTAMPADA, name: estampada.name, categories: ['Remeras'], size: 'Único', color: 'Blanco', unit_price: 22000, unit_price_cash: 19800, qty, image_url: estampada.image_url }),
  short: (qty = 1) => ({ product_id: SHORT, variant_id: V_SHORT_AZUL_M, name: short.name, categories: ['Shorts'], size: 'M', color: 'Azul', unit_price: 15000, unit_price_cash: 13500, qty, image_url: short.image_url }),
  shortRojo: (qty = 1) => ({ product_id: SHORT, variant_id: V_SHORT_ROJO_M, name: short.name, categories: ['Shorts'], size: 'M', color: 'Rojo', unit_price: 15000, unit_price_cash: 13500, qty, image_url: short.image_url }),
  gorra: (qty = 1) => ({ product_id: GORRA, variant_id: V_GORRA, name: gorra.name, categories: ['Accesorios'], size: 'Único', color: 'Negro', unit_price: 10000, unit_price_cash: 9000, qty, image_url: gorra.image_url }),
};

/**
 * Datos del Supabase simulado. `s` = settings de la tienda, `tienda` = campos de
 * la tienda (canal), `tablas` = tablas extra o pisadas, `rpc` = respuestas de RPC.
 */
export function datos({ combos = [combo()], sinTabla = false, s = {}, tienda = {}, tablas = {}, rpc = {}, envios = [RETIRO], productos = PRODUCTOS } = {}) {
  return {
    tienda: {
      company_id: COMPANY, name: 'Tienda de Prueba', plan: 'PROFESIONAL', store_type: 'retail', mode: 'retail', store_key: 'retail',
      slug: 'prueba', requires_password: false, active: true, message: null, shipping_message: null, logo_url: null, product_filter: null,
      ...tienda,
      settings: {
        color_primary: '#111111', color_accent: '#111111', newsletter_popup_enabled: false, require_delivery_time: false,
        transfer_enabled: true, transfer_account: ACCOUNT, whatsapp: '5493415550000',
        // Sin bloque de outfits en la ficha: es lo que exige una plantilla completa (lib/templateApp).
        sections: { outfits: false }, complementary_block: { mostrarOutfit: false },
        ...s,
      },
    },
    tablas: { products: productos, ecommerce_combos: combos, catalog_category_order: [], catalog_banners: [], catalog_custom_sections: [], ...tablas },
    tablasInexistentes: sinTabla ? ['ecommerce_combos'] : [],
    envios,
    imagenes,
    rpc: { create_catalog_order_dedup: ORDER_ID, ...rpc },
  };
}

// ── Registro de verificaciones ────────────────────────────────────────────────
const results = [];
export const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${detail ? ` — ${detail}` : ''}`);
  return Boolean(ok);
};
export async function cerrar(browser, out) {
  await browser.close();
  await cerrarImagenes();
  const malas = results.filter((r) => !r.ok);
  console.log(`\n${results.length - malas.length}/${results.length} verificaciones OK${out ? ` · capturas en ${out}` : ''}`);
  if (malas.length) console.log(malas.map((m) => `  FALLA ${m.name}`).join('\n'));
  process.exit(malas.length ? 1 : 0);
}

// ── Ayudas de página ──────────────────────────────────────────────────────────
export const quieto = async (page, ms = 500) => {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
};
export const texto = (loc) => loc.first().innerText().then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
export const pesos = (t) => Number((t.match(/\$\s?([\d.]+)/)?.[1] ?? '').replace(/\./g, ''));
export const num = (t) => Number(String(t).replace(/[^\d]/g, ''));

/** Primer elemento VISIBLE de un localizador (las plantillas repiten botones en barras fijas). */
export async function visible(loc) {
  const n = await loc.count();
  for (let i = 0; i < n; i++) if (await loc.nth(i).isVisible().catch(() => false)) return loc.nth(i);
  return loc.first();
}

/**
 * Textos de los elementos que están A LA VISTA: con tamaño y dentro del ancho de
 * la pantalla (el carrito lateral cerrado sigue en el DOM, corrido fuera de pantalla).
 */
export const aLaVista = (loc) =>
  loc.evaluateAll((els) => {
    const vw = document.documentElement.clientWidth;
    return els
      .filter((el) => {
        const b = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return b.width > 0 && b.height > 0 && b.right > 0 && b.left < vw && st.visibility !== 'hidden';
      })
      .map((el) => el.innerText.replace(/\s+/g, ' ').trim());
  });

/** Completa el selector de un grupo dentro de `scope`: producto, color y talle (lo que haga falta). */
export async function elegir(scope, { producto, color, size } = {}) {
  const picker = scope.locator('[data-combo-picker]').first();
  await picker.waitFor({ timeout: 10000 });
  await elegirTarjeta(picker, { producto, color });
  if (size) await picker.getByRole('group', { name: 'Talle' }).getByRole('button', { name: size, exact: true }).click();
  return picker;
}

/**
 * Hay una tarjeta por color («Short - Azul»): el color se elige tocando su
 * tarjeta. Si el producto tiene un solo color, la tarjeta es la del producto.
 */
export async function elegirTarjeta(picker, { producto, color } = {}) {
  if (color) {
    let card = picker.locator(`[data-combo-card$="::${color}"]`);
    if (producto) card = card.filter({ hasText: new RegExp(producto) });
    if (await card.count()) return card.first().click();
  }
  if (producto) await picker.getByRole('button', { name: new RegExp(producto) }).first().click();
  if (color && (await picker.getByRole('group', { name: 'Color' }).count()))
    await picker.getByRole('group', { name: 'Color' }).getByRole('button', { name: color, exact: true }).click();
}

/** Datos del comprador, retiro en el local y el medio de pago pedido. */
export async function completarCheckout(page, metodo = 'transferencia') {
  await page.locator('input[name="name"]').waitFor({ timeout: 15000 });
  await page.fill('input[name="name"]', 'Ana Prueba');
  await page.fill('input[name="tel"]', '3415550000');
  await page.fill('input[name="email"]', 'ana@example.com');
  const retiro = page.getByText('Retiro en el local').first();
  if (await retiro.count()) await retiro.click().catch(() => {});
  await page.locator(`input[name="metodo-pago"][value="${metodo}"]`).check({ force: true });
  await page.waitForTimeout(300);
}
export const confirmar = async (page) => (await visible(page.getByRole('button', { name: /confirmar pedido|pagar|ir a pagar|continuar/i }))).click();

/** Texto visible de la página sin emojis (la interfaz sólo usa íconos). */
export async function sinEmojis(page) {
  const malos = await page.evaluate(() => {
    const out = new Set();
    for (const ch of document.body.innerText) if (/\p{Emoji_Presentation}/u.test(ch) || ch === '️') out.add(ch);
    return Array.from(out);
  });
  return { ok: malos.length === 0, detalle: malos.join(' ') };
}

/** La página no se desborda a lo ancho y las piezas de combo entran en la pantalla. */
export async function sinDesborde(page) {
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const fuera = [];
    for (const el of document.querySelectorAll('[data-combo-hint], [data-combo-suggestion], [data-combo-picker], [data-combo-note], [data-combo-savings], [data-combo-total], [data-combo-slot]')) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 && b.height === 0) continue;
      // Lo que está ENTERO fuera de la pantalla es un carrito lateral cerrado (vive ahí a
      // propósito); desborde es lo que se ve y se corta contra un borde.
      if (b.right <= 0 || b.left >= vw) continue;
      if (b.left < -1 || b.right > vw + 1) fuera.push(`${el.getAttributeNames().find((a) => a.startsWith('data-combo'))} ${Math.round(b.left)}..${Math.round(b.right)} de ${vw}`);
    }
    return { ancho: document.documentElement.scrollWidth, vw, fuera };
  });
  return { ok: r.ancho <= r.vw + 1 && r.fuera.length === 0, detalle: `ancho ${r.ancho}/${r.vw}${r.fuera.length ? ` · fuera: ${r.fuera.join(', ')}` : ''}` };
}

/**
 * Contrato del pedido para las líneas de combo (lo que verifica el servidor):
 * combo_id, combo_group, combo_sets [{s,q}] con Σq = quantity, price, price_card
 * y price_original; cada juego con la cantidad exacta de cada grupo; ninguna
 * unidad en dos juegos; y las unidades por variante iguales a las del carrito.
 * Devuelve { ok, detalle, deCombo, comunes, juegos }.
 */
export function contrato(pedido, { comboRow = combo(), unidades } = {}) {
  const items = pedido?.items ?? [];
  const deCombo = items.filter((l) => 'combo_id' in l);
  const comunes = items.filter((l) => !('combo_id' in l));
  const fallas = [];
  const grupos = new Map(comboRow.groups.map((g) => [g.id, g.qty]));
  const juegos = new Map();
  for (const l of deCombo) {
    if (l.combo_id !== comboRow.id) fallas.push(`combo_id ${l.combo_id}`);
    if (!grupos.has(l.combo_group)) fallas.push(`combo_group ${l.combo_group}`);
    if (!Array.isArray(l.combo_sets) || l.combo_sets.some((x) => !Number.isInteger(x.s) || !Number.isInteger(x.q) || x.q < 1)) fallas.push('combo_sets mal formado');
    const suma = (l.combo_sets ?? []).reduce((s, x) => s + x.q, 0);
    if (suma !== l.quantity) fallas.push(`Σq ${suma} ≠ quantity ${l.quantity}`);
    if (new Set((l.combo_sets ?? []).map((x) => x.s)).size !== (l.combo_sets ?? []).length) fallas.push('juego repetido en una línea');
    if (!Number.isInteger(l.price) || l.price < 0) fallas.push(`price ${l.price}`);
    if (!Number.isInteger(l.price_card) || l.price_card < l.price) fallas.push(`price_card ${l.price_card} < price ${l.price}`);
    if (!Number.isInteger(l.price_original) || l.price_original < l.price) fallas.push(`price_original ${l.price_original} < price ${l.price}`);
    if (l.source !== 'suelto') fallas.push(`source ${l.source}`);
    for (const { s, q } of l.combo_sets ?? []) {
      const j = juegos.get(s) ?? juegos.set(s, { porGrupo: new Map(), total: 0 }).get(s);
      j.porGrupo.set(l.combo_group, (j.porGrupo.get(l.combo_group) ?? 0) + q);
      j.total += l.price * q;
    }
  }
  for (const [s, j] of juegos) for (const [g, qty] of grupos) if ((j.porGrupo.get(g) ?? 0) !== qty) fallas.push(`juego ${s}: grupo ${g} con ${j.porGrupo.get(g) ?? 0} de ${qty}`);
  for (const l of comunes) for (const k of ['combo_group', 'combo_sets']) if (k in l) fallas.push(`línea común con ${k}`);
  if (unidades) {
    const porVariante = new Map();
    for (const l of items) porVariante.set(l.variant_id, (porVariante.get(l.variant_id) ?? 0) + l.quantity);
    for (const [variante, qty] of Object.entries(unidades)) if ((porVariante.get(variante) ?? 0) !== qty) fallas.push(`variante ${variante.slice(-4)}: ${porVariante.get(variante) ?? 0} de ${qty}`);
    if (porVariante.size !== Object.keys(unidades).length) fallas.push(`variantes ${porVariante.size} de ${Object.keys(unidades).length}`);
  }
  const resumen = items.map((l) => `${l.name} ×${l.quantity} $${l.price}${l.combo_id ? ` [${l.combo_group} ${JSON.stringify(l.combo_sets)} orig ${l.price_original} tarj ${l.price_card}]` : ''}`).join(' · ');
  return { ok: fallas.length === 0, detalle: fallas.length ? `${fallas.join('; ')} · ${resumen}` : resumen, deCombo, comunes, juegos };
}

/** El desglose del pedido cierra: lista − promos − pago − cupón + envío = total. */
export function desgloseCierra(p) {
  const pb = p?.price_breakdown ?? {};
  const cuenta = pb.list_subtotal - pb.promo_discount - pb.payment_discount - pb.coupon_discount + pb.shipping;
  return { ok: cuenta === pb.total && pb.total === p?.total, detalle: JSON.stringify({ lista: pb.list_subtotal, promo: pb.promo_discount, pago: pb.payment_discount, cupon: pb.coupon_discount, envio: pb.shipping, total: pb.total, pedido: p?.total, combos: pb.combos, nombre: pb.promo_name }) };
}
