#!/usr/bin/env node
/**
 * LEG · Integración de la tienda: B0 + B1 (información legal), B2 (gestor de
 * consentimiento) y LEG-6 (cumplimiento comercial) funcionando JUNTOS, en la
 * tienda real (Classic y cada plantilla) con Supabase simulado. Nada sale a la red.
 *
 *   # vite locales (PowerShell: definir las variables con $env:). Común a todos:
 *   #   VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba
 *   # OFF    5401  nada más (como producción hoy)
 *   # TODO   5402  VITE_LEG_TIENDA=1 VITE_LEG_CONSENT=1 VITE_LEG_COMERCIAL=1 VITE_TEMPLATE_APPS=1 VITE_CLARITY_ENABLED=1 VITE_CLARITY_BUSQUEDA_RESUELTA=1
 *   # TIENDA 5403  VITE_LEG_TIENDA=1 (+ plantillas y Clarity)
 *   # CONSENT 5408 VITE_LEG_CONSENT=1
 *   # COMERCIAL 5405 VITE_LEG_COMERCIAL=1
 *   # MAIN   5406  una copia limpia de origin/main, sin nada más
 *   PW_DIR=<carpeta con node_modules/playwright> OUT=<capturas> node e2e/leg-integ/conjunto.mjs
 *   SOLO=J1,J3 para correr sólo algunas partes.
 *
 * En escritorio y celular:
 *  J1 Compra completa con las tres llaves apagadas, las tres prendidas y cada una
 *     sola: el pedido se crea y sale con los MISMOS datos en los cinco casos; con
 *     todo prendido conviven en el checkout la leyenda del precio, el CFT y la TEA,
 *     la casilla de novedades, «Recordar mis datos» y los enlaces legales, sin
 *     taparse entre sí ni tapar el botón de compra; el gestor no aparece solo.
 *  J2 Plantillas completas (Momentum, Distrito, Atelier) y Atelier 2 (vista previa
 *     de desarrollo) con todo prendido: leyenda del precio y tasas con la tipografía
 *     del renglón de cuotas, pieza legal en el pie y gestor de consentimiento.
 *  J3 Paridad: con las tres llaves apagadas la tienda es igual a main (marcado,
 *     scripts, almacenamiento, cookies, pedidos al servidor y pedido creado).
 *  J4 Rendimiento con todo prendido: CLS y LCP de inicio, ficha y checkout. Con BASE_PROD_OFF y
 *     BASE_PROD_TODO mide dos builds de producción (servir-dist.mjs; http://tienda.localhost:<puerto>).
 *  J5 El corte de emisiones no depende de que el aviso esté pintado: con el panel bloqueado no sale
 *     nada; al aceptar, sí (control).
 *  J6 La leyenda de LEG-6 no empuja desde la segunda página de la visita (copia de sesión); apagado, no hay copia.
 * Los textos son de prueba, no textos legales.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { installMock, MOCK_URL } from '../classic-fix-01/mock.mjs';
import { imagen } from '../classic-fix-01/imagenes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PW_DIR = process.env.PW_DIR || path.resolve(HERE, '../..');
const { chromium } = createRequire(path.join(PW_DIR, 'package.json'))('playwright');
const B = {
  off: process.env.BASE_OFF || 'http://127.0.0.1:5401',
  todo: process.env.BASE_TODO || 'http://127.0.0.1:5402',
  tienda: process.env.BASE_TIENDA || 'http://127.0.0.1:5403',
  consent: process.env.BASE_CONSENT || 'http://127.0.0.1:5408',
  comercial: process.env.BASE_COMERCIAL || 'http://127.0.0.1:5405',
  main: process.env.BASE_MAIN || 'http://127.0.0.1:5406',
  // J4 sobre builds de producción servidos con e2e/leg-integ/servir-dist.mjs (si no se pasan, usa los vite de desarrollo).
  prodOff: process.env.BASE_PROD_OFF || '',
  prodTodo: process.env.BASE_PROD_TODO || '',
};
const OUT = path.resolve(process.env.OUT || path.join(HERE, '../../node_modules/.cache/leg-integ'));
const SOLO = process.env.SOLO ? new Set(process.env.SOLO.split(',')) : null;
const corre = (p) => !SOLO || SOLO.has(p);
fs.mkdirSync(OUT, { recursive: true });

const VISTAS = {
  escritorio: { viewport: { width: 1440, height: 900 } },
  telefono: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

const COMPANY = '00000000-0000-4000-8000-0000001e61e6';
const ORDER_ID = '99999999-9999-4999-8999-999999999999';
const imagenes = { 'prenda.jpg': await imagen(800, 1000, 'Prenda') };
const producto = {
  id: '11111111-1111-4111-8111-111111111111', company_id: COMPANY, name: 'Remera de prueba', description: 'Producto sintético para pruebas.',
  status: 'Activo', retail_price: 36300, retail_price_transfer: null, retail_price_card: 36300, compare_at_price: null,
  image_url: `${MOCK_URL}/img/prenda.jpg`, images: [`${MOCK_URL}/img/prenda.jpg`], product_media: [], categories: ['Remeras'],
  catalog_visible: true, created_at: '2026-11-20T12:00:00-03:00', is_featured: true, is_new_arrival: true, track_stock: false,
  product_variants: [{ id: '22222222-2222-4222-8222-222222222222', size: 'Único', color: 'Negro', stock: 0, image_url: null }],
};
const ACCOUNT = { name: 'Banco Ejemplo', alias: 'tienda.prueba.mp', cbu: '', holder: 'Tienda de Prueba', cuit: '', details: '' };
const RETIRO = { id: 'retiro', name: 'Retiro en el local', isPickup: true, pickupAddress: 'Calle Falsa 123', cost: 0, isActive: true };
const COMPRADOR = { name: 'Ana Prueba', phone: '3415550000', email: 'ana@example.com' };
const VENDEDOR = {
  razon_social: 'Tienda de Prueba S.A.', cuit: '30712345671', condicion_iva: 'Responsable Inscripto',
  domicilio: 'Av. Pellegrini 1234, Rosario, Santa Fe', email: 'hola@tiendadeprueba.test', telefono: '341 555 0000',
  data_fiscal_url: 'https://servicios1.afip.gob.ar/clavefiscal/qr/response.aspx?qr=prueba', confirmado_en: '2026-12-07T22:10:00+00:00',
};
const DOCUMENTOS = [
  { tipo: 'privacidad', titulo: 'Política de privacidad', version: 3, vigente_desde: '2026-12-07T22:10:00+00:00' },
  { tipo: 'terminos', titulo: 'Términos y condiciones', version: 1, vigente_desde: '2026-12-01T15:00:00+00:00' },
];
// Textos DE PRUEBA (los reales los carga ProCurva con revisión jurídica).
const LEYENDA = 'TEXTO DE PRUEBA · importe sin impuestos: {importe}';
const CASILLA = 'TEXTO DE PRUEBA · casilla para recibir novedades de la tienda';
const COMERCIAL = {
  impuestos: { alicuota_pct: 21, leyenda: LEYENDA },
  financiacion: { cft_pct: 85.5, tea_pct: 62, sin_interes: false },
  marketing: { texto: CASILLA, version: 'v-0123456789ab' },
};
const CONSENT = { gestor: true, modo: 'activo', version: 2, vigencia_dias: 182, categorias: ['analitica', 'comportamiento', 'publicidad'], analitica_propia: 'requiere_consentimiento' };

function tienda({ plantilla = null } = {}) {
  const settings = {
    color_primary: '#111111', color_accent: '#111111', newsletter_popup_enabled: false, require_delivery_time: false,
    transfer_enabled: true, transfer_account: ACCOUNT, mercadopago_enabled: true, card_installments: 3, whatsapp: '',
    footer_text: 'Indumentaria de prueba.', meta_pixel_id: '123456789012345', ga_id: 'G-ABCD12345',
    ...(plantilla ? { template: { id: plantilla, version: 1 } } : {}),
  };
  return {
    tienda: {
      company_id: COMPANY, name: 'Tienda de Prueba', plan: 'PROFESIONAL', store_type: 'retail', mode: 'retail', store_key: 'retail',
      slug: 'prueba', requires_password: false, active: true, message: null, shipping_message: null, logo_url: null, product_filter: null, settings,
    },
    tablas: { products: [producto], catalog_category_order: [], catalog_banners: [], catalog_custom_sections: [] },
    envios: [RETIRO], imagenes,
    rpc: {
      clarity_config_tienda: { p: 'abcdefgh12' },
      leg_datos_tienda: VENDEDOR, leg_documentos_tienda: DOCUMENTOS,
      leg_solicitudes_tienda: { habilitado: true, sin_pedido: true },
      leg_consent_config: CONSENT,
      leg_consent_registrar: { ok: true, vence_en: '2027-06-07T12:00:00Z' },
      leg_consent_vincular_pedido: { ok: true },
      leg_comercial_tienda: COMERCIAL,
      leg_preferencia_registrar: { estado: 'ok' },
      create_catalog_order_dedup: ORDER_ID,
    },
  };
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${detail && !ok ? ` — ${String(detail).slice(0, 600)}` : ''}`);
};
const info = (t) => console.log(`INFO  ${t}`);

async function abrir(browser, vista, datos, base) {
  const ctx = await browser.newContext(VISTAS[vista]);
  const log = await installMock(ctx, datos, { base });
  const pedidos = [];
  ctx.on('request', (req) => {
    const u = new URL(req.url());
    let cuerpo = null;
    try { cuerpo = req.postDataJSON?.() ?? null; } catch { cuerpo = null; }
    const rpc = /\/rest\/v1\/rpc\/([a-z0-9_]+)$/i.exec(u.pathname)?.[1];
    if (rpc && req.method() === 'POST') pedidos.push({ rpc, cuerpo });
    else if (u.pathname.startsWith('/functions/v1/') && req.method() === 'POST') pedidos.push({ fn: u.pathname.slice(14), cuerpo });
  });
  await ctx.addInitScript(() => {
    window.__cls = 0;
    window.__lcp = 0;
    window.__lcpGestor = false;
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__lcp = e.startTime; window.__lcpEl = e.element ? `${e.element.tagName.toLowerCase()}${e.element.closest?.('[data-leg]') ? '[leg]' : ''} ${Math.round(e.size)} px²` : '?'; if (e.element?.closest?.('[data-pc-gestor-consentimiento]')) window.__lcpGestor = true; } }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch { /* sin medición */ }
  });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  return { ctx, page, log, pedidos, errores };
}

const quieto = async (page, ms = 1200) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(ms); };
const ir = async (page, url, ms) => { await page.goto(url); await quieto(page, ms); };
const GESTOR = 'section[data-pc-gestor-consentimiento]';
const EMOJI = /\p{Extended_Pictographic}/u;
const sinDesborde = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const de = (pedidos, clave, nombre) => pedidos.filter((p) => p[clave] === nombre);
const caja = (loc) => loc.first().boundingBox().catch(() => null);
const seCruzan = (a, b) => Boolean(a && b) && a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

async function agregar(page, base) {
  await ir(page, `${base}/producto/${producto.id}`);
  await page.getByRole('button', { name: /agregar/i }).first().click();
  await page.waitForTimeout(700);
}
async function llenar(page) {
  await page.locator('input[name="name"]').waitFor({ timeout: 10000 });
  await page.fill('input[name="name"]', COMPRADOR.name);
  await page.fill('input[name="tel"]', COMPRADOR.phone);
  await page.fill('input[name="email"]', COMPRADOR.email);
  const opcionRetiro = page.getByText('Retiro en el local').first();
  if (await opcionRetiro.count()) await opcionRetiro.click().catch(() => {});
  const transf = page.locator('input[name="metodo-pago"][value="transferencia"]');
  if (await transf.count()) await transf.check({ force: true }).catch(() => {});
}
const botonCompra = (page) => page.getByRole('button', { name: /confirmar pedido/i }).last();
async function confirmar(page) {
  await botonCompra(page).click();
  await page.waitForURL(/checkout\/success/, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(900);
}
/** El botón de compra recibe el clic en su centro (nada fijo lo tapa). */
async function botonLibre(page) {
  const b = botonCompra(page);
  await b.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  return b.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const arriba = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return Boolean(arriba) && (arriba === el || el.contains(arriba));
  });
}

// J4: los builds de producción resuelven la tienda por dominio propio. Se usa tienda.localhost:
// Chromium lo resuelve a 127.0.0.1 y lo trata como origen seguro (crypto.randomUUID existe, como en https).
const browser = await chromium.launch();
try {
  for (const vista of Object.keys(VISTAS)) {
    // ── J1 · Compra completa con cada combinación de llaves ───────────────────
    if (corre('J1')) {
      const cuerpos = {};
      for (const caso of ['off', 'todo', 'tienda', 'consent', 'comercial']) {
        const tag = `[J1 · ${caso} · ${vista}]`;
        const base = B[caso];
        const conTienda = caso === 'todo' || caso === 'tienda';
        const conConsent = caso === 'todo' || caso === 'consent';
        const conComercial = caso === 'todo' || caso === 'comercial';
        const { ctx, page, log, pedidos, errores } = await abrir(browser, vista, tienda(), base);
        await ir(page, `${base}/`);
        const gestor = page.locator(GESTOR);
        if (conConsent) {
          await gestor.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
          check(`${tag} inicio: el gestor aparece`, await gestor.isVisible().catch(() => false));
          await gestor.getByRole('button', { name: /^rechazar todo$/i }).click().catch(() => {});
          await gestor.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
        } else {
          check(`${tag} inicio: sin gestor de consentimiento`, (await gestor.count()) === 0);
        }
        check(`${tag} inicio: leyenda del precio ${conComercial ? 'presente' : 'ausente'}`, ((await page.locator('[data-leg="impuestos"]').count()) > 0) === conComercial);
        check(`${tag} inicio: pieza legal del pie ${conTienda ? 'presente' : 'ausente'}`, ((await page.locator('footer [data-pie-legal]').count()) > 0) === conTienda, String(await page.locator('[data-pie-legal]').count()));
        await agregar(page, base);
        await ir(page, `${base}/checkout`);
        await llenar(page);
        await quieto(page, 600);

        // Convivencia en el checkout
        const casilla = page.locator('[data-leg="novedades"]');
        const recordar = page.locator('[data-recordar-datos]');
        const enlaces = page.locator('[data-legal-checkout]');
        check(`${tag} checkout: casilla de novedades ${conComercial ? 'presente y desmarcada' : 'ausente'}`, conComercial ? (await casilla.isVisible()) && !(await casilla.locator('input').isChecked()) : (await casilla.count()) === 0);
        check(`${tag} checkout: «Recordar mis datos» sigue en su lugar y desmarcada`, (await recordar.isVisible()) && !(await recordar.locator('input[type="checkbox"]').first().isChecked()));
        check(`${tag} checkout: enlaces legales ${conTienda ? 'presentes' : 'ausentes'}`, conTienda ? await enlaces.isVisible() : (await enlaces.count()) === 0);
        check(`${tag} checkout: leyenda del precio bajo el total ${conComercial ? 'presente' : 'ausente'}`, ((await page.locator('[data-leg="impuestos"]').count()) > 0) === conComercial);
        const txtCheckout = (await page.locator('#root').innerText()).replace(/\s+/g, ' ');
        check(`${tag} checkout: cuotas ${conComercial ? 'con CFT y TEA y sin «sin interés»' : 'como siempre'}`, conComercial ? /CFT 85,5 % · TEA 62 %/.test(txtCheckout) && !/sin inter[eé]s/i.test(txtCheckout) : !/CFT|TEA /.test(txtCheckout), (txtCheckout.match(/[^.]{0,40}cuotas[^.]{0,60}/gi) ?? []).join(' | '));
        check(`${tag} checkout: el gestor no aparece solo`, !(await gestor.isVisible().catch(() => false)));
        if (conComercial) {
          const [a, b] = [await caja(casilla), await caja(recordar)];
          check(`${tag} checkout: la casilla de novedades y «Recordar mis datos» no se pisan`, !seCruzan(a, b) && a && b && a.y >= b.y + b.height - 1, JSON.stringify({ a, b }));
          check(`${tag} checkout: las dos casillas son independientes (marcar una no marca la otra)`, await (async () => {
            await casilla.locator('input').check();
            const otra = await recordar.locator('input[type="checkbox"]').first().isChecked();
            return !otra;
          })());
        }
        if (conTienda) {
          const [a, b] = [await caja(enlaces), await caja(botonCompra(page))];
          check(`${tag} checkout: los enlaces legales no pisan el botón de compra`, !seCruzan(a, b), JSON.stringify({ a, b }));
        }
        check(`${tag} checkout: nada tapa el botón de compra`, await botonLibre(page));
        check(`${tag} checkout: sin desborde horizontal`, await sinDesborde(page));
        const txtLeg = (await page.locator('[data-leg], [data-legal-checkout]').allInnerTexts()).join(' ');
        check(`${tag} checkout: las piezas legales no usan emojis`, !EMOJI.test(txtLeg), txtLeg);
        await page.screenshot({ path: path.join(OUT, `j1-checkout-${caso}-${vista}.png`), fullPage: true });
        if (caso === 'todo') {
          await botonCompra(page).scrollIntoViewIfNeeded();
          await page.screenshot({ path: path.join(OUT, `j1-checkout-todo-boton-${vista}.png`) });
          await casilla.scrollIntoViewIfNeeded();
          await page.screenshot({ path: path.join(OUT, `j1-checkout-todo-casillas-${vista}.png`) });
        }

        await confirmar(page);
        check(`${tag} la compra termina en la pantalla de éxito`, /checkout\/success/.test(page.url()), page.url());
        const pedido = de(pedidos, 'rpc', 'create_catalog_order_dedup');
        check(`${tag} un solo pedido creado`, pedido.length === 1, String(pedido.length));
        cuerpos[caso] = pedido[0]?.cuerpo ?? null;
        const txtPedido = JSON.stringify(cuerpos[caso] ?? {});
        check(`${tag} el pedido no lleva nada de LEG (ni consentimiento, ni casilla, ni versión de texto)`, !/consent|novedad|marketing|leg_|v-0123456789ab/i.test(txtPedido));
        const reg = de(pedidos, 'rpc', 'leg_preferencia_registrar');
        const orden = pedidos.map((p) => p.rpc ?? p.fn);
        check(`${tag} aceptación de novedades: ${conComercial ? 'email y WhatsApp, después del pedido' : 'ninguna'}`, conComercial
          ? reg.length === 2 && reg.map((r) => r.cuerpo.p_canal).sort().join() === 'email,whatsapp' && reg.every((r) => r.cuerpo.p_origen === 'checkout' && r.cuerpo.p_host === new URL(base).host) && orden.indexOf('leg_preferencia_registrar') > orden.indexOf('create_catalog_order_dedup')
          : reg.length === 0, JSON.stringify(reg.map((r) => r.cuerpo)));
        const vinc = de(pedidos, 'rpc', 'leg_consent_vincular_pedido');
        check(`${tag} vínculo con el consentimiento: ${conConsent ? 'una llamada aparte, después del pedido' : 'ninguna'}`, conConsent
          ? vinc.length >= 1 && vinc[0].cuerpo.p_pedido === ORDER_ID && orden.indexOf('leg_consent_vincular_pedido') > orden.indexOf('create_catalog_order_dedup')
          : vinc.length === 0, JSON.stringify(vinc.map((r) => r.cuerpo)));
        const legales = pedidos.filter((p) => p.rpc?.startsWith('leg_')).map((p) => p.rpc);
        if (caso === 'off') check(`${tag} con todo apagado: ninguna consulta leg_*`, legales.length === 0, legales.join(','));
        check(`${tag} todas las llamadas leg_* mandan el mismo host`, pedidos.filter((p) => p.rpc?.startsWith('leg_')).every((p) => p.cuerpo?.p_host === new URL(base).host));
        if (conConsent) check(`${tag} todo rechazado: ni Meta ni Google en toda la compra`, !log.externas.has('connect.facebook.net') && !log.externas.has('www.googletagmanager.com') && de(pedidos, 'fn', 'track-event').length === 0, [...log.externas].join(','));
        check(`${tag} sin escrituras bloqueadas, sin llamadas desconocidas y sin errores de página`, log.escrituras.length === 0 && log.desconocidas.size === 0 && errores.length === 0, `${log.escrituras.join(',')} | ${[...log.desconocidas].join(',')} | ${errores.join(' | ')}`);
        await page.screenshot({ path: path.join(OUT, `j1-exito-${caso}-${vista}.png`) });
        await ctx.close();
      }
      // El pedido sale igual en los cinco casos. Con el gestor prendido y todo rechazado no viaja la atribución
      // (igual que sin atribución): se compara sin ese campo y se informa aparte.
      const sinVolatil = (c) => {
        if (!c) return null;
        return JSON.stringify(c, (k, v) => (/^(id|order_id)$|attribution|session|visitor|dedup|idempot|client_ref|created|utm_|fbclid|fbp|fbc/i.test(k) ? undefined : v));
      };
      for (const caso of ['todo', 'tienda', 'consent', 'comercial']) {
        check(`[J1 · ${vista}] el pedido de «${caso}» es igual al de todo apagado`, sinVolatil(cuerpos[caso]) === sinVolatil(cuerpos.off) && sinVolatil(cuerpos.off) !== null, `${sinVolatil(cuerpos[caso])?.slice(0, 250)} … vs … ${sinVolatil(cuerpos.off)?.slice(0, 250)}`);
      }
      info(`[J1 · ${vista}] claves del pedido: ${Object.keys(cuerpos.off ?? {}).join(', ')}`);
    }

    // ── J2 · Plantillas completas con todo prendido ───────────────────────────
    if (corre('J2')) {
      const superficies = [
        { nombre: 'momentum', plantilla: 'momentum', query: '' },
        { nombre: 'distrito', plantilla: 'distrito', query: '' },
        { nombre: 'atelier', plantilla: 'atelier', query: '' },
        // Atelier 2 sólo existe como vista previa de desarrollo; pc_dev_capa=1 le monta la capa de privacidad.
        { nombre: 'atelier2', plantilla: null, query: '?pc_dev_tpl=atelier&pc_dev_atelier=2&pc_dev_capa=1' },
      ];
      for (const s of superficies) {
        const tag = `[J2 · ${s.nombre} · ${vista}]`;
        const { ctx, page, pedidos, errores } = await abrir(browser, vista, tienda({ plantilla: s.plantilla }), B.todo);
        await ir(page, `${B.todo}/${s.query}`, 2000);
        const gestor = page.locator(GESTOR);
        await gestor.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
        check(`${tag} el gestor de consentimiento aparece sobre la plantilla`, await gestor.isVisible().catch(() => false));
        check(`${tag} una sola capa de privacidad`, (await page.locator('section[data-pc-aviso-privacidad]').count()) === 1);
        check(`${tag} el gestor entra en pantalla`, await gestor.evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1 && r.top >= 0; }).catch(() => false));
        await page.waitForTimeout(350); // termina la entrada del aviso
        await page.screenshot({ path: path.join(OUT, `j2-gestor-${s.nombre}-${vista}.png`) });
        await gestor.getByRole('button', { name: /^rechazar todo$/i }).click().catch(() => {});
        await gestor.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
        check(`${tag} elegir cierra el gestor`, !(await gestor.isVisible().catch(() => false)));
        if (s.nombre === 'atelier2') {
          check(`${tag} vista previa: la elección NO se registra en el servidor (la guarda corta la escritura)`, de(pedidos, 'rpc', 'leg_consent_registrar').length === 0);
        } else {
          check(`${tag} la elección se registra`, de(pedidos, 'rpc', 'leg_consent_registrar').length === 1);
        }

        // Listado
        const enTarjeta = page.locator('[data-leg="impuestos"]').first();
        check(`${tag} inicio: la tarjeta del producto lleva la leyenda`, (await enTarjeta.count()) > 0 && /importe sin impuestos: \$\s?30\.000/.test(await enTarjeta.innerText().catch(() => '')), await enTarjeta.innerText().catch(() => 'sin leyenda'));
        if (await enTarjeta.count()) {
          await enTarjeta.scrollIntoViewIfNeeded();
          const estilo = await enTarjeta.evaluate((el) => {
            const c = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            const padre = el.parentElement.getBoundingClientRect();
            return { clase: el.className, familia: c.fontFamily, tam: parseFloat(c.fontSize), dentro: r.left >= padre.left - 1 && r.right <= padre.right + 1, alto: r.height, lineas: Math.round(r.height / parseFloat(c.lineHeight || '16')) };
          });
          check(`${tag} inicio: la leyenda usa el renglón de cuotas de la plantilla y no se sale de la tarjeta`, /__inst/.test(estilo.clase) && estilo.dentro && estilo.tam >= 10, JSON.stringify(estilo));
          await page.screenshot({ path: path.join(OUT, `j2-listado-${s.nombre}-${vista}.png`) });
        }
        check(`${tag} inicio: sin desborde horizontal`, await sinDesborde(page));

        // Ficha
        await ir(page, `${B.todo}/producto/${producto.id}`, 1800);
        const main = (await page.locator('#root').innerText()).replace(/\s+/g, ' ');
        check(`${tag} ficha: leyenda con el importe calculado (36.300 / 1,21 = 30.000)`, /TEXTO DE PRUEBA · importe sin impuestos: \$\s?30\.000/.test(main), main.slice(0, 300));
        const tasas = page.locator('[data-leg="tasas"]').first();
        check(`${tag} ficha: CFT y TEA junto a las cuotas`, (await tasas.innerText().catch(() => '')) === 'CFT 85,5 % · TEA 62 %', await tasas.innerText().catch(() => 'sin tasas'));
        check(`${tag} ficha: las cuotas no dicen «sin interés»`, !/sin inter[eé]s/i.test(main), (main.match(/[^.]{0,40}sin inter[eé]s[^.]{0,40}/gi) ?? []).join(' | '));
        if (await tasas.count()) {
          const orden = await page.evaluate(() => {
            const t = document.querySelector('[data-leg="tasas"]');
            const i = document.querySelector('[data-leg="impuestos"]');
            const cuotas = t?.previousElementSibling;
            return { cuotasAntes: Boolean(cuotas) && /cuotas/i.test(cuotas.textContent ?? ''), tasasAntesDeLeyenda: Boolean(t && i) && (t.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, mismaFamilia: Boolean(cuotas) && getComputedStyle(cuotas).fontFamily === getComputedStyle(t).fontFamily && getComputedStyle(cuotas).fontSize === getComputedStyle(t).fontSize };
          });
          check(`${tag} ficha: cuotas, después las tasas y después la leyenda, con la misma tipografía`, orden.cuotasAntes && orden.tasasAntesDeLeyenda && orden.mismaFamilia, JSON.stringify(orden));
          await tasas.scrollIntoViewIfNeeded();
        }
        check(`${tag} ficha: sin desborde horizontal`, await sinDesborde(page), await page.evaluate(() => `${document.documentElement.scrollWidth} > ${window.innerWidth}`));
        const txtLeg = (await page.locator('[data-leg], [data-pie-legal]').allInnerTexts()).join(' ');
        check(`${tag} ficha: las piezas legales no usan emojis`, !EMOJI.test(txtLeg), txtLeg.slice(0, 200));
        await page.screenshot({ path: path.join(OUT, `j2-ficha-${s.nombre}-${vista}.png`) });

        // Pie
        const pie = page.locator(`footer [data-pie-legal="${s.nombre}"]`);
        await pie.scrollIntoViewIfNeeded().catch(() => {});
        check(`${tag} pie: pieza legal de la plantilla, con «Preferencias de privacidad» una sola vez`, (await pie.count()) === 1 && (await page.locator('footer').getByRole('button', { name: /preferencias de privacidad/i }).count()) === 1);
        await page.screenshot({ path: path.join(OUT, `j2-pie-${s.nombre}-${vista}.png`) });
        check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | '));
        await ctx.close();
      }
    }

    // ── J3 · Paridad: todo apagado = main ─────────────────────────────────────
    if (corre('J3')) {
      const tag = `[J3 · ${vista}]`;
      const recorrido = async (base) => {
        const { ctx, page, log, pedidos, errores } = await abrir(browser, vista, tienda(), base);
        const pasos = {};
        const foto = async (nombre) => {
          pasos[nombre] = await page.evaluate((b) => ({
            // Reveal muestra cada bloque al entrar en pantalla; se compara ya revelado (no es contenido, es el instante de la foto).
            marcado: (document.getElementById('root')?.innerHTML ?? '').split(b).join('BASE').split('translate-y-6 opacity-0').join('translate-y-0 opacity-100'),
            scripts: [...document.scripts].map((s) => (s.src ? new URL(s.src).host + (new URL(s.src).host === location.host ? '' : new URL(s.src).pathname) : `inline:${s.id || s.type || ''}`)).filter((s) => !s.startsWith(location.host)).sort(),
            local: Object.keys(localStorage).sort(),
            sesion: Object.keys(sessionStorage).sort(),
            cookies: document.cookie.split(';').map((c) => c.split('=')[0].trim()).filter(Boolean).sort(),
          }), base);
        };
        await ir(page, `${base}/`); await foto('inicio');
        await ir(page, `${base}/producto/${producto.id}`); await foto('ficha');
        await page.getByRole('button', { name: /agregar/i }).first().click(); await page.waitForTimeout(700); await foto('carrito');
        await ir(page, `${base}/checkout`); await llenar(page); await quieto(page, 600); await foto('checkout');
        await confirmar(page); await quieto(page, 600); await foto('exito');
        const volatil = (v) => JSON.stringify(v, (k, x) => (/^(id|order_id|p_order_id|external_reference)$|session_id|visitor_id|event_id|^ts$|timestamp|_at$|nonce|dedup|idempot|client_ref/i.test(k) ? '·' : x)).split(base).join('BASE').split(new URL(base).host).join('HOST');
        const red = pedidos.map((p) => `${p.rpc ?? `fn:${p.fn}`} ${volatil(p.cuerpo)}`);
        await ctx.close();
        return { pasos, red, externas: [...log.externas].sort(), errores, desconocidas: [...log.desconocidas] };
      };
      const main = await recorrido(B.main);
      const off = await recorrido(B.off);
      for (const paso of ['inicio', 'ficha', 'carrito', 'checkout', 'exito']) {
        for (const k of ['marcado', 'scripts', 'local', 'sesion', 'cookies']) {
          const a = JSON.stringify(main.pasos[paso][k]), b = JSON.stringify(off.pasos[paso][k]);
          let dif = '';
          if (a !== b) { let i = 0; while (i < a.length && a[i] === b[i]) i++; dif = `main: …${a.slice(Math.max(0, i - 80), i + 160)}… | rama: …${b.slice(Math.max(0, i - 80), i + 160)}…`; }
          check(`${tag} ${paso}: ${k} igual a main`, a === b && a.length > 1, dif);
        }
      }
      check(`${tag} los mismos pedidos al servidor, en el mismo orden y con el mismo cuerpo`, JSON.stringify(main.red) === JSON.stringify(off.red) && main.red.length > 3, `main ${main.red.length} / rama ${off.red.length} · solo en rama: ${off.red.filter((r) => !main.red.includes(r)).slice(0, 3).join(' ¦ ')} · solo en main: ${main.red.filter((r) => !off.red.includes(r)).slice(0, 3).join(' ¦ ')}`);
      check(`${tag} los mismos hosts de terceros pedidos (y cortados)`, JSON.stringify(main.externas) === JSON.stringify(off.externas), `${main.externas.join(',')} vs ${off.externas.join(',')}`);
      check(`${tag} sin errores de página en ninguna de las dos`, main.errores.length + off.errores.length === 0, [...main.errores, ...off.errores].join(' | '));
      info(`${tag} ${main.red.length} pedidos al servidor comparados · terceros: ${main.externas.join(', ') || 'ninguno'}`);
    }

    // ── J5 · El corte de emisiones no depende de que el aviso esté pintado ───────
    if (corre('J5')) {
      const tag = `[J5 · ${vista}]`;
      const paseo = async ({ sinPanel = false, aceptar = false } = {}) => {
        const { ctx, page, log, pedidos } = await abrir(browser, vista, tienda(), B.todo);
        // Se registra después del simulador: gana esta ruta. El panel del aviso no llega nunca.
        if (sinPanel) await ctx.route(/GestorConsentimientoPanel/, (r) => r.abort());
        await ir(page, `${B.todo}/`, 2500);
        const gestor = page.locator(GESTOR);
        if (aceptar) { await gestor.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {}); await gestor.getByRole('button', { name: /^aceptar todo$/i }).click().catch(() => {}); }
        await ir(page, `${B.todo}/producto/${producto.id}`, 2500);
        const r = { gestor: await gestor.count(), externas: [...log.externas].sort(), track: de(pedidos, 'fn', 'track-event').length, config: de(pedidos, 'rpc', 'leg_consent_config').length };
        await ctx.close();
        return r;
      };
      const sin = await paseo({ sinPanel: true });
      check(`${tag} con el panel del aviso bloqueado, el aviso no se pinta`, sin.gestor === 0, String(sin.gestor));
      check(`${tag} con el panel bloqueado la tienda igual pidió la configuración de consentimiento`, sin.config >= 1, String(sin.config));
      check(`${tag} con el panel bloqueado: ni Meta, ni Google, ni eventos al servidor`, sin.externas.length === 0 && sin.track === 0, `${sin.externas.join(',')} · track ${sin.track}`);
      const con = await paseo();
      check(`${tag} con el aviso pintado y sin elegir: el mismo corte`, con.gestor === 1 && con.externas.length === 0 && con.track === 0, `gestor ${con.gestor} · ${con.externas.join(',')} · track ${con.track}`);
      const acepta = await paseo({ aceptar: true });
      check(`${tag} control: al aceptar todo sí salen Meta y Google (la prueba ve las emisiones)`, acepta.externas.includes('connect.facebook.net') && acepta.externas.includes('www.googletagmanager.com'), acepta.externas.join(','));
    }

    // ── J6 · La leyenda de LEG-6 no empuja desde la segunda página de la visita ──
    if (corre('J6')) {
      const tag = `[J6 · ${vista}]`;
      const base = B.prodTodo || B.todo;
      const CLAVE = `pc_leg_comercial:${new URL(base).host}`;
      const saltos = [];
      let copias = 0, leyendas = 0;
      for (let i = 0; i < 5; i++) {
        const { ctx, page } = await abrir(browser, vista, tienda(), base);
        // Primera página de la visita: la leyenda llega diferida y deja la copia de la sesión.
        await page.goto(`${base}/`);
        await page.waitForFunction((k) => sessionStorage.getItem(k) !== null, CLAVE, { timeout: 15000 }).catch(() => {});
        if (await page.evaluate((k) => sessionStorage.getItem(k) !== null, CLAVE)) copias += 1;
        // Segunda página (carga completa, misma pestaña): tiene que salir sin mover nada.
        await page.goto(`${base}/producto/${producto.id}`);
        await quieto(page, 5200);
        if ((await page.locator('[data-leg="impuestos"]').count()) > 0) leyendas += 1;
        saltos.push(await page.evaluate(() => Math.round(window.__cls * 10000) / 10000));
        await ctx.close();
      }
      check(`${tag} la primera página deja la copia de la sesión (5 de 5)`, copias === 5, `${copias}/5`);
      check(`${tag} segunda página: la ficha muestra la leyenda (5 de 5)`, leyendas === 5, `${leyendas}/5`);
      check(`${tag} segunda página: la ficha no tiene ningún salto de diseño (CLS 0 en las 5)`, saltos.every((c) => c === 0), saltos.join(', '));
      const { ctx, page } = await abrir(browser, vista, tienda(), B.prodOff || B.off);
      await ir(page, `${B.prodOff || B.off}/`, 5200);
      check(`${tag} con las llaves apagadas no se guarda ninguna copia`, await page.evaluate(() => Object.keys(sessionStorage).every((k) => !k.startsWith('pc_leg_comercial'))));
      await ctx.close();
    }

    // ── J4 · Rendimiento con todo prendido ────────────────────────────────────
    if (corre('J4')) {
      const medir = async (base, ruta, preparar) => {
        const muestras = [];
        for (let i = 0; i < 3; i++) {
          const { ctx, page } = await abrir(browser, vista, tienda(), base);
          if (preparar) await preparar(page, base);
          await page.goto(`${base}${ruta}`);
          await quieto(page, 5200); // pasa el tope de ocio (4 s) de las lecturas diferidas
          if (!(await page.locator('#root').innerText()).match(/Remera de prueba|Finalizar compra/i)) throw new Error(`J4: ${base}${ruta} no mostró la tienda: ${(await page.locator("#root").innerText()).slice(0, 120)}`);
          muestras.push(await page.evaluate(() => ({ cls: Math.round(window.__cls * 1000) / 1000, lcp: Math.round(window.__lcp), el: window.__lcpEl || 'sin candidato', gestorLcp: window.__lcpGestor, gestor: document.querySelectorAll('section[data-pc-gestor-consentimiento]').length })));
          await ctx.close();
        }
        muestras.sort((a, b) => a.lcp - b.lcp);
        return { lcp: muestras[1].lcp, que: muestras.map((m) => `${m.lcp} ms ${m.el}`).join(' | '), cls: Math.max(...muestras.map((m) => m.cls)), gestorLcp: muestras.some((m) => m.gestorLcp), gestor: muestras.filter((m) => m.gestor > 0).length };
      };
      const conCarrito = async (page, base) => { await agregar(page, base); };
      for (const [nombre, ruta, prep] of [['inicio', '/', null], ['ficha', `/producto/${producto.id}`, null], ['checkout', '/checkout', conCarrito]]) {
        const off = await medir(B.prodOff || B.off, ruta, prep);
        const on = await medir(B.prodTodo || B.todo, ruta, prep);
        info(`[J4 · ${nombre} · ${vista}] apagado: LCP ${off.lcp} ms, CLS ${off.cls} · todo prendido: LCP ${on.lcp} ms, CLS ${on.cls}`);
        info(`[J4 · ${nombre} · ${vista}] elemento del LCP por muestra · apagado: ${off.que} · prendido: ${on.que}`);
        check(`[J4 · ${nombre} · ${vista}] CLS con todo prendido <= 0,05 (y no más de 0,02 sobre apagado)`, on.cls <= 0.05 && on.cls <= off.cls + 0.02, `${on.cls} vs ${off.cls}`);
        // El aviso tiene que haber estado en pantalla (salvo en el checkout, donde no aparece solo) y no ser nunca candidato.
        if (nombre !== 'checkout') check(`[J4 · ${nombre} · ${vista}] el gestor estuvo en pantalla en las 3 muestras`, on.gestor === 3, `${on.gestor}/3`);
        check(`[J4 · ${nombre} · ${vista}] el gestor no fue candidato a LCP en ninguna muestra`, !on.gestorLcp);
        check(`[J4 · ${nombre} · ${vista}] el LCP no empeora más de 250 ms contra apagado (${B.prodOff ? 'build de producción' : 'vite de desarrollo'}, mediana de 3)`, on.lcp <= off.lcp + 250, `${on.lcp} vs ${off.lcp}`);
      }
    }
  }
} finally {
  await browser.close();
}

const fallas = results.filter((r) => !r.ok);
console.log(`\n${results.length - fallas.length}/${results.length} verificaciones OK · capturas en ${OUT}`);
if (fallas.length) {
  console.log('FALLAS:');
  for (const f of fallas) console.log(`  - ${f.name}`);
}
// El generador de imágenes deja un navegador abierto: se sale explícitamente.
process.exit(fallas.length ? 1 : 0);
