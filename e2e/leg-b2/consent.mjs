#!/usr/bin/env node
/**
 * LEG B2 · Gestor universal de consentimiento, en la tienda real (Classic y cada
 * plantilla), con Supabase simulado. Nada sale a la red: los pedidos a terceros
 * (Meta, Google) se cortan y se anotan, y eso es lo que se comprueba.
 *
 *   # Tres vite locales (PowerShell: definir las variables con $env:).
 *   # A · gestor prendido (5253), desde la raíz de esta rama:
 *   VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba \
 *   VITE_LEG_CONSENT=1 VITE_LEG_TIENDA=1 VITE_TEMPLATE_APPS=1 VITE_CLARITY_ENABLED=1 VITE_CLARITY_BUSQUEDA_RESUELTA=1 \
 *     npx vite --host 127.0.0.1 --port 5253 --strictPort
 *   # B · esta rama con el gestor apagado (5254): lo mismo sin VITE_LEG_CONSENT.
 *   # C · la rama base (feat/leg-b0-b1, sin B2) con las variables de B (5255).
 *   BASE=http://127.0.0.1:5253 BASE_OFF=http://127.0.0.1:5254 BASE_REF=http://127.0.0.1:5255 \
 *   PW_DIR=<carpeta con node_modules/playwright> OUT=<carpeta de capturas> node e2e/leg-b2/consent.mjs
 *
 * En escritorio y celular:
 *  P1 Modo activo, primera visita, en Classic y en cada plantilla: el gestor aparece;
 *     antes de elegir no se pide ningún script de terceros, no se guarda ningún id ni
 *     la atribución, y no se llama a la Conversions API.
 *  P2 Rechazar todo, reabrir desde el pie, aceptar una categoría, revocar.
 *  P3 Aceptar todo: los scripts cargan con el consentimiento declarado antes.
 *  P4 Modo sombra: gestor visible, nada se corta, la elección se registra.
 *  P5 Servidor apagado (o versión desconocida) con el build prendido.
 *  P6 Compra completa con todo rechazado, todo aceptado y elección granular.
 *  P7 Formularios legales y checkout: el gestor no aparece solo ni tapa el envío.
 *  P8 Teclado, foco, mismo tamaño de Aceptar y Rechazar, sin desplazamiento de diseño.
 *  P9 Paridad con el gestor apagado: esta rama se comporta igual que la base.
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
const BASE = process.env.BASE || 'http://127.0.0.1:5253';
const BASE_OFF = process.env.BASE_OFF || 'http://127.0.0.1:5254';
const BASE_REF = process.env.BASE_REF || 'http://127.0.0.1:5255';
const OUT = path.resolve(process.env.OUT || path.join(HERE, '../../node_modules/.cache/leg-b2'));
const SOLO = process.env.SOLO ? new Set(process.env.SOLO.split(',')) : null;
// El build probado (BASE) trae VITE_LEG_COMERCIAL: se declara acá con la misma variable. Ver P9.
const ADMITE_LEG_COMERCIAL = process.env.VITE_LEG_COMERCIAL === '1';
fs.mkdirSync(OUT, { recursive: true });

const VISTAS = {
  escritorio: { viewport: { width: 1440, height: 900 } },
  telefono: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

const COMPANY = '00000000-0000-4000-8000-00000000b2b2';
const ORDER_ID = '99999999-9999-4999-8999-999999999999';
const imagenes = { 'prenda.jpg': await imagen(800, 1000, 'Prenda') };
const producto = {
  id: '11111111-1111-4111-8111-111111111111', company_id: COMPANY, name: 'Remera de prueba', description: 'Producto sintético para pruebas.',
  status: 'Activo', retail_price: 30000, retail_price_transfer: null, retail_price_card: null, compare_at_price: null,
  image_url: `${MOCK_URL}/img/prenda.jpg`, images: [`${MOCK_URL}/img/prenda.jpg`], product_media: [], categories: ['Remeras'],
  catalog_visible: true, created_at: '2026-11-20T12:00:00-03:00', is_featured: true, is_new_arrival: true, track_stock: false,
  product_variants: [{ id: '22222222-2222-4222-8222-222222222222', size: 'Único', color: 'Negro', stock: 0, image_url: null }],
};
const ACCOUNT = { name: 'Banco Ejemplo', alias: 'tienda.prueba.mp', cbu: '', holder: 'Tienda de Prueba', cuit: '', details: '' };
const RETIRO = { id: 'retiro', name: 'Retiro en el local', isPickup: true, pickupAddress: 'Calle Falsa 123', cost: 0, isActive: true };
const COMPRADOR = { name: 'Ana Prueba', phone: '3415550000', email: 'ana@example.com' };
const PIXEL = '123456789012345';
const GA = 'G-ABCD12345';
const META_HOST = 'connect.facebook.net';
const GOOGLE_HOST = 'www.googletagmanager.com';
const ATERRIZAJE = '?utm_source=ig&utm_campaign=verano&fbclid=CLICK123';

const config = (modo, extra = {}) => ({
  gestor: modo !== 'apagado', modo, version: 2, vigencia_dias: 182,
  categorias: ['analitica', 'comportamiento', 'publicidad'], analitica_propia: 'requiere_consentimiento', ...extra,
});

function tienda({ plantilla = null, modo = 'activo', clarity = true, extra = {}, legal = false } = {}) {
  const settings = {
    color_primary: '#111111', color_accent: '#111111', newsletter_popup_enabled: false, require_delivery_time: false,
    transfer_enabled: true, transfer_account: ACCOUNT, whatsapp: '', footer_text: 'Indumentaria de prueba.',
    meta_pixel_id: PIXEL, ga_id: GA,
    ...(plantilla ? { template: { id: plantilla, version: 1 } } : {}),
  };
  const rpc = {
    clarity_config_tienda: clarity ? { p: 'abcdefgh12' } : null,
    leg_consent_config: modo === 'sin_rpc' ? undefined : config(modo, extra),
    leg_consent_registrar: { ok: true, vence_en: '2027-06-07T12:00:00Z' },
    leg_consent_vincular_pedido: { ok: true },
    leg_datos_tienda: null, leg_documentos_tienda: [],
    leg_solicitudes_tienda: legal ? { habilitado: true, sin_pedido: true } : { habilitado: false, sin_pedido: false },
    create_catalog_order_dedup: ORDER_ID,
  };
  if (modo === 'sin_rpc') delete rpc.leg_consent_config;
  return {
    tienda: {
      company_id: COMPANY, name: 'Tienda de Prueba', plan: 'PROFESIONAL', store_type: 'retail', mode: 'retail', store_key: 'retail',
      slug: 'prueba', requires_password: false, active: true, message: null, shipping_message: null, logo_url: null, product_filter: null, settings,
    },
    tablas: { products: [producto], catalog_category_order: [], catalog_banners: [], catalog_custom_sections: [] },
    envios: [RETIRO], imagenes, rpc,
  };
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${detail && !ok ? ` — ${String(detail).slice(0, 400)}` : ''}`);
};

async function abrir(browser, vista, datos, base = BASE) {
  const ctx = await browser.newContext(VISTAS[vista]);
  const log = await installMock(ctx, datos, { base });
  const pedidos = [];
  ctx.on('request', (req) => {
    const u = new URL(req.url());
    let cuerpo = null;
    try { cuerpo = req.postDataJSON?.() ?? null; } catch { cuerpo = null; }
    const rpc = /\/rest\/v1\/rpc\/([a-z0-9_]+)$/i.exec(u.pathname)?.[1];
    if (rpc) pedidos.push({ rpc, cuerpo });
    else if (u.pathname.startsWith('/functions/v1/')) pedidos.push({ fn: u.pathname.slice(14), cuerpo });
  });
  await ctx.addInitScript(() => {
    window.__cls = 0;
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    } catch { /* sin medición */ }
  });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  return { ctx, page, log, pedidos, errores };
}

const ir = async (page, url) => {
  await page.goto(url);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(350);
};
const GESTOR = 'section[data-pc-gestor-consentimiento]';
const AVISO = 'section[data-pc-aviso-privacidad]';
const EMOJI = /\p{Extended_Pictographic}/u;
const sinDesborde = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const almacen = (page) => page.evaluate(() => ({ local: { ...localStorage }, sesion: { ...sessionStorage }, cookies: document.cookie }));
const consent = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pc_consent') || 'null'));
const de = (pedidos, clave, nombre) => pedidos.filter((p) => p[clave] === nombre);
const colaMeta = (page) => page.evaluate(() => (window.fbq?.queue ? Array.from(window.fbq.queue).map((a) => Array.from(a)) : null));
const capaGoogle = (page) => page.evaluate(() => (window.dataLayer ? Array.from(window.dataLayer).map((a) => Array.from(a).map((x) => (x instanceof Date ? 'fecha' : x))) : null));
const esperarGestor = (page) => page.locator(GESTOR).waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
const boton = (page, re) => page.locator(GESTOR).getByRole('button', { name: re });
const enlacePreferencias = (page) => page.locator('footer').getByRole('button', { name: /preferencias de privacidad/i });
const corre = (p) => !SOLO || SOLO.has(p);

async function agregarAlCarrito(page, base = BASE) {
  await ir(page, `${base}/producto/${producto.id}`);
  await page.getByRole('button', { name: /agregar/i }).first().click();
  await page.waitForTimeout(500);
}

async function comprar(page, ctx, base = BASE) {
  await ir(page, `${base}/checkout`);
  await page.locator('input[name="name"]').waitFor({ timeout: 10000 });
  let cuerpo = null;
  const onReq = (req) => {
    if (req.url().includes('/rpc/create_catalog_order_dedup')) cuerpo = req.postDataJSON();
  };
  ctx.on('request', onReq);
  await page.fill('input[name="name"]', COMPRADOR.name);
  await page.fill('input[name="tel"]', COMPRADOR.phone);
  await page.fill('input[name="email"]', COMPRADOR.email);
  const opcionRetiro = page.getByText('Retiro en el local').first();
  if (await opcionRetiro.count()) await opcionRetiro.click().catch(() => {});
  const transf = page.locator('input[name="metodo-pago"][value="transferencia"]');
  if (await transf.count()) await transf.check({ force: true }).catch(() => {});
  await page.getByRole('button', { name: /confirmar pedido/i }).last().click();
  await page.waitForURL(/checkout\/success/, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(600);
  ctx.off('request', onReq);
  return cuerpo;
}

const SUPERFICIES = [
  { nombre: 'classic', plantilla: null },
  { nombre: 'momentum', plantilla: 'momentum' },
  { nombre: 'distrito', plantilla: 'distrito' },
  { nombre: 'atelier', plantilla: 'atelier' },
];

const browser = await chromium.launch();
try {
  for (const vista of Object.keys(VISTAS)) {
    // ── P1 + P2 · activo, en cada superficie ─────────────────────────────────
    if (corre('P1')) for (const s of SUPERFICIES) {
      const tag = `[P1 · ${s.nombre} · ${vista}]`;
      const { ctx, page, log, pedidos, errores } = await abrir(browser, vista, tienda({ plantilla: s.plantilla }));
      await ir(page, `${BASE}/${ATERRIZAJE}`);
      await esperarGestor(page);
      if (s.plantilla) check(`${tag} es la plantilla completa (no Classic)`, await page.evaluate((id) => document.documentElement.dataset.tplPreview === id, s.plantilla));
      check(`${tag} el gestor aparece en la primera visita, en su primera capa`, (await page.locator(GESTOR).getAttribute('data-pc-gestor-consentimiento').catch(() => null)) === 'aviso');
      check(`${tag} una sola capa de privacidad en pantalla`, (await page.locator(AVISO).count()) === 1);
      const txt = (await page.locator(GESTOR).innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`${tag} primera capa: Rechazar todo, Aceptar todo y Configurar`, (await boton(page, /^rechazar todo$/i).count()) === 1 && (await boton(page, /^aceptar todo$/i).count()) === 1 && (await boton(page, /^configurar/i).count()) === 1, txt);
      const cajas = await page.locator(`${GESTOR} .pcp-acciones .pcp-btn`).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return `${Math.round(r.width)}x${Math.round(r.height)}|${c.backgroundColor}|${c.color}|${c.borderTopWidth}|${c.fontWeight}|${c.fontSize}`; }));
      check(`${tag} Aceptar y Rechazar con el mismo peso visual (>= 44 px de alto)`, cajas.length === 2 && cajas[0] === cajas[1] && Number(cajas[0].split('|')[0].split('x')[1]) >= 44, cajas.join(' vs '));
      check(`${tag} antes de elegir: ningún pedido a Meta ni a Google`, !log.externas.has(META_HOST) && !log.externas.has(GOOGLE_HOST), [...log.externas].join(','));
      check(`${tag} antes de elegir: ni fbq ni gtag en la página`, await page.evaluate(() => typeof window.fbq === 'undefined' && typeof window.gtag === 'undefined' && !document.getElementById('meta-pixel') && !document.getElementById('ga-gtag')));
      let a = await almacen(page);
      check(`${tag} antes de elegir: sin id de visitante, sin atribución, sin cookies`, !('pc_vid' in a.local) && !('pc_attr_last' in a.local) && !('pc_attr_first' in a.local) && a.cookies === '', JSON.stringify(Object.keys(a.local)));
      const vistas = de(pedidos, 'fn', 'storefront-track');
      check(`${tag} la analítica propia sale sólo con la sesión (sin visitor_id ni consent_id)`, vistas.length > 0 && vistas.every((v) => !('visitor_id' in v.cuerpo) && !('consent_id' in v.cuerpo) && typeof v.cuerpo.session_id === 'string'), JSON.stringify(vistas[0]?.cuerpo));
      check(`${tag} sin llamadas a la Conversions API`, de(pedidos, 'fn', 'track-event').length === 0);
      check(`${tag} sin registro en el servidor hasta que elige`, de(pedidos, 'rpc', 'leg_consent_registrar').length === 0);
      check(`${tag} sin emojis y sin desborde`, !EMOJI.test(txt) && (await sinDesborde(page)));
      check(`${tag} el gestor entra en pantalla`, await page.locator(GESTOR).evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1 && r.top >= 0; }));
      check(`${tag} el aviso no mueve el contenido (CLS <= 0,02)`, (await page.evaluate(() => window.__cls)) <= 0.02, String(await page.evaluate(() => window.__cls)));
      await page.screenshot({ path: path.join(OUT, `p1-aviso-${s.nombre}-${vista}.png`) });

      // P2 · Rechazar todo
      await boton(page, /^rechazar todo$/i).click();
      await page.locator(GESTOR).waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
      let c = await consent(page);
      check(`${tag} rechazar: pc_consent formato 2 con id al azar y todo denegado`, c?.v === 2 && /^[0-9a-f-]{36}$/.test(c?.id ?? '') && c.c.analitica.e === 'denied' && c.c.publicidad.e === 'denied' && c.c.comportamiento?.e === 'denied', JSON.stringify(c));
      let reg = de(pedidos, 'rpc', 'leg_consent_registrar');
      check(`${tag} rechazar: un registro, sólo con host, id, versión, categorías y origen`, reg.length === 1 && Object.keys(reg[0].cuerpo).sort().join() === 'p_categorias,p_host,p_origen,p_sujeto,p_version' && reg[0].cuerpo.p_sujeto === c?.id && reg[0].cuerpo.p_origen === 'aviso' && JSON.stringify(reg[0].cuerpo.p_categorias) === '{"analitica":false,"comportamiento":false,"publicidad":false}' && reg[0].cuerpo.p_host === new URL(BASE).host, JSON.stringify(reg[0]?.cuerpo));
      check(`${tag} rechazar: sigue sin scripts de terceros`, !log.externas.has(META_HOST) && !log.externas.has(GOOGLE_HOST));
      await ir(page, `${BASE}/producto/${producto.id}${ATERRIZAJE}`);
      check(`${tag} rechazado: el gestor no vuelve a aparecer al navegar`, !(await page.locator(GESTOR).isVisible().catch(() => false)));
      check(`${tag} rechazado: ver un producto no llama a la Conversions API ni guarda id ni atribución`, de(pedidos, 'fn', 'track-event').length === 0 && !('pc_vid' in (await almacen(page)).local) && !('pc_attr_last' in (await almacen(page)).local));
      const ult = de(pedidos, 'fn', 'storefront-track').at(-1);
      check(`${tag} rechazado: la analítica propia lleva consent_id y no visitor_id`, ult?.cuerpo?.consent_id === c?.id && !('visitor_id' in ult.cuerpo), JSON.stringify(ult?.cuerpo));

      // Reabrir desde el pie
      check(`${tag} «Preferencias de privacidad» está una sola vez en el pie`, (await enlacePreferencias(page).count()) === 1);
      await enlacePreferencias(page).scrollIntoViewIfNeeded().catch(() => {});
      await enlacePreferencias(page).click().catch(() => {});
      await page.locator(GESTOR).waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
      check(`${tag} el enlace del pie abre las preferencias (segunda capa) con el foco en la tarjeta`, (await page.locator(GESTOR).getAttribute('data-pc-gestor-consentimiento').catch(() => null)) === 'preferencias' && (await page.evaluate((sel) => document.activeElement === document.querySelector(sel), GESTOR)));
      const filas = await page.locator(`${GESTOR} [role="switch"]`).evaluateAll((els) => els.map((e) => `${e.dataset.pcCategoria}:${e.getAttribute('aria-checked')}:${document.getElementById(e.getAttribute('aria-labelledby'))?.textContent}`));
      check(`${tag} una fila por categoría, con su nombre y la elección actual`, filas.join('|') === 'analitica:false:Medición de visitas|comportamiento:false:Uso de la tienda|publicidad:false:Publicidad', filas.join('|'));
      check(`${tag} «Necesarias» figura como siempre activa y sin interruptor`, /Necesarias\s*Siempre activas/i.test((await page.locator(GESTOR).innerText()).replace(/\s+/g, ' ')));
      check(`${tag} preferencias: entra en pantalla y sin desborde`, (await sinDesborde(page)) && (await page.locator(GESTOR).evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight + 1; })));
      await page.screenshot({ path: path.join(OUT, `p2-preferencias-${s.nombre}-${vista}.png`) });

      // Teclado: Escape cierra sin cambiar nada
      await page.keyboard.press('Escape');
      check(`${tag} Escape cierra las preferencias sin cambiar la elección`, !(await page.locator(GESTOR).isVisible().catch(() => false)) && (await consent(page)).c.publicidad.e === 'denied' && de(pedidos, 'rpc', 'leg_consent_registrar').length === 1);

      // Aceptar sólo publicidad, con teclado
      await enlacePreferencias(page).click();
      await page.locator(GESTOR).waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
      await page.locator(`${GESTOR} [data-pc-categoria="publicidad"]`).focus();
      await page.keyboard.press('Space');
      check(`${tag} el interruptor se maneja con el teclado`, (await page.locator(`${GESTOR} [data-pc-categoria="publicidad"]`).getAttribute('aria-checked')) === 'true');
      await boton(page, /guardar mi elección/i).click();
      await page.locator(GESTOR).waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(500);
      c = await consent(page);
      reg = de(pedidos, 'rpc', 'leg_consent_registrar');
      check(`${tag} granular: sólo publicidad concedida, mismo id, registro con origen «preferencias»`, c.c.publicidad.e === 'granted' && c.c.analitica.e === 'denied' && reg.length === 2 && reg[1].cuerpo.p_sujeto === reg[0].cuerpo.p_sujeto && reg[1].cuerpo.p_origen === 'preferencias' && reg[1].cuerpo.p_categorias.publicidad === true && reg[1].cuerpo.p_categorias.analitica === false, JSON.stringify(reg[1]?.cuerpo));
      check(`${tag} granular: carga el píxel de Meta y no la etiqueta de Google (GA4 es medición)`, log.externas.has(META_HOST) && !log.externas.has(GOOGLE_HOST), [...log.externas].join(','));
      const cola = await colaMeta(page);
      check(`${tag} Meta recibe el consentimiento antes del init`, JSON.stringify(cola?.slice(0, 3)) === JSON.stringify([['consent', 'grant'], ['init', PIXEL], ['track', 'PageView']]), JSON.stringify(cola));
      a = await almacen(page);
      check(`${tag} granular: la atribución del aterrizaje se guarda al aceptar; pc_vid no`, /CLICK123/.test(a.local.pc_attr_last ?? '') && /verano/.test(a.local.pc_attr_first ?? '') && !('pc_vid' in a.local), JSON.stringify(Object.keys(a.local)));
      await ir(page, `${BASE}/producto/${producto.id}`);
      const te = de(pedidos, 'fn', 'track-event').at(-1);
      check(`${tag} granular: la Conversions API recibe consent_id y el click-id`, te?.cuerpo?.consent_id === c.id && te.cuerpo.fbclid === 'CLICK123' && te.cuerpo.event_name === 'ViewContent', JSON.stringify(te?.cuerpo));

      // Revocar
      await enlacePreferencias(page).scrollIntoViewIfNeeded().catch(() => {});
      await enlacePreferencias(page).click();
      await page.locator(GESTOR).waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
      check(`${tag} reabierto: muestra la elección actual y su fecha`, (await page.locator(`${GESTOR} [data-pc-categoria="publicidad"]`).getAttribute('aria-checked')) === 'true' && /Tu elección actual es del \d/.test(await page.locator(GESTOR).innerText()));
      await boton(page, /^rechazar todo$/i).click();
      await page.locator(GESTOR).waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(400);
      reg = de(pedidos, 'rpc', 'leg_consent_registrar');
      a = await almacen(page);
      check(`${tag} revocar: registro con origen «revocacion» y todo en falso`, reg.length === 3 && reg[2].cuerpo.p_origen === 'revocacion' && Object.values(reg[2].cuerpo.p_categorias).every((v) => v === false), JSON.stringify(reg[2]?.cuerpo));
      check(`${tag} revocar: se borra la atribución guardada`, !('pc_attr_last' in a.local) && !('pc_attr_first' in a.local), JSON.stringify(Object.keys(a.local)));
      check(`${tag} revocar: Meta recibe la revocación`, JSON.stringify((await colaMeta(page))?.at(-1)) === JSON.stringify(['consent', 'revoke']), JSON.stringify(await colaMeta(page)));
      const antes = de(pedidos, 'fn', 'track-event').length;
      const colaAntes = (await colaMeta(page))?.length;
      await page.getByRole('button', { name: /agregar/i }).first().click().catch(() => {});
      await page.waitForTimeout(500);
      check(`${tag} revocado: agregar al carrito no dispara el píxel ni la Conversions API`, de(pedidos, 'fn', 'track-event').length === antes && (await colaMeta(page))?.length === colaAntes);
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | '));
      await ctx.close();
    }

    // ── P3 · aceptar todo ────────────────────────────────────────────────────
    if (corre('P3')) {
      const tag = `[P3 · ${vista}]`;
      const { ctx, page, log, pedidos, errores } = await abrir(browser, vista, tienda());
      await ir(page, `${BASE}/${ATERRIZAJE}`);
      await esperarGestor(page);
      await boton(page, /^aceptar todo$/i).click();
      await page.locator(GESTOR).waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(600);
      const c = await consent(page);
      const reg = de(pedidos, 'rpc', 'leg_consent_registrar');
      check(`${tag} aceptar todo: las tres categorías concedidas y registradas`, ['analitica', 'comportamiento', 'publicidad'].every((k) => c.c[k]?.e === 'granted') && reg.length === 1 && JSON.stringify(reg[0].cuerpo.p_categorias) === '{"analitica":true,"comportamiento":true,"publicidad":true}', JSON.stringify(reg[0]?.cuerpo));
      check(`${tag} cargan el píxel de Meta y la etiqueta de Google`, log.externas.has(META_HOST) && log.externas.has(GOOGLE_HOST), [...log.externas].join(','));
      const capa = await capaGoogle(page);
      check(`${tag} Google: todo denegado por defecto, después lo concedido, y recién ahí js/config`, JSON.stringify(capa?.slice(0, 4)) === JSON.stringify([
        ['consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }],
        ['consent', 'update', { analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' }],
        ['js', 'fecha'], ['config', GA],
      ]), JSON.stringify(capa));
      await ir(page, `${BASE}/producto/${producto.id}`);
      const a = await almacen(page);
      const ult = de(pedidos, 'fn', 'storefront-track').at(-1);
      check(`${tag} con analítica: se crea pc_vid y viaja con consent_id`, /^[0-9a-f-]{36}$/.test(a.local.pc_vid ?? '') && ult.cuerpo.visitor_id === a.local.pc_vid && ult.cuerpo.consent_id === c.id, JSON.stringify(ult?.cuerpo));
      check(`${tag} el gestor no reaparece`, !(await page.locator(GESTOR).isVisible().catch(() => false)));

      // Otra pestaña revoca: ésta se entera sin recargar.
      const otra = await ctx.newPage();
      await ir(otra, `${BASE}/`);
      await otra.locator('footer').getByRole('button', { name: /preferencias de privacidad/i }).click();
      await otra.locator(GESTOR).getByRole('button', { name: /^rechazar todo$/i }).click();
      await otra.waitForTimeout(500);
      const n = de(pedidos, 'fn', 'track-event').length;
      await page.getByRole('button', { name: /agregar/i }).first().click().catch(() => {});
      await page.waitForTimeout(500);
      check(`${tag} otra pestaña revoca: ésta deja de emitir sin recargar`, de(pedidos, 'fn', 'track-event').length === n);
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | '));
      await ctx.close();
    }

    // ── P4 · sombra ──────────────────────────────────────────────────────────
    if (corre('P4')) {
      const tag = `[P4 · sombra · ${vista}]`;
      const { ctx, page, log, pedidos } = await abrir(browser, vista, tienda({ modo: 'sombra' }));
      await ir(page, `${BASE}/${ATERRIZAJE}`);
      await esperarGestor(page);
      check(`${tag} el gestor aparece`, await page.locator(GESTOR).isVisible().catch(() => false));
      check(`${tag} nada se corta: los scripts cargan como hoy, sin esperar la elección`, log.externas.has(META_HOST) && log.externas.has(GOOGLE_HOST));
      check(`${tag} los scripts son los de siempre (sin Consent Mode)`, JSON.stringify((await capaGoogle(page))?.[0]) === JSON.stringify(['js', 'fecha']) && JSON.stringify((await colaMeta(page))?.[0]) === JSON.stringify(['init', PIXEL]));
      const a = await almacen(page);
      check(`${tag} atribución e id de visitante como hoy`, /CLICK123/.test(a.local.pc_attr_last ?? '') && 'pc_vid' in a.local);
      await boton(page, /^rechazar todo$/i).click();
      await page.waitForTimeout(500);
      const reg = de(pedidos, 'rpc', 'leg_consent_registrar');
      check(`${tag} la elección se registra`, reg.length === 1 && reg[0].cuerpo.p_categorias.publicidad === false);
      const b = await almacen(page);
      check(`${tag} rechazar en sombra no borra nada`, 'pc_vid' in b.local && 'pc_attr_last' in b.local);
      await ir(page, `${BASE}/producto/${producto.id}`);
      const te = de(pedidos, 'fn', 'track-event').at(-1);
      check(`${tag} los eventos siguen saliendo, ahora con consent_id`, te?.cuerpo?.consent_id === (await consent(page)).id && te.cuerpo.fbclid === 'CLICK123', JSON.stringify(te?.cuerpo));
      await ctx.close();
    }

    // ── P5 · servidor apagado, RPC ausente y versión desconocida ─────────────
    if (corre('P5')) {
      for (const [modo, extra, nombre] of [['apagado', {}, 'servidor apagado'], ['sin_rpc', {}, 'migración sin aplicar'], ['activo', { version: 3 }, 'versión desconocida']]) {
        const tag = `[P5 · ${nombre} · ${vista}]`;
        const { ctx, page, log, pedidos } = await abrir(browser, vista, tienda({ modo, extra }));
        await ir(page, `${BASE}/${ATERRIZAJE}`);
        await page.waitForTimeout(800);
        check(`${tag} el gestor por categorías no aparece`, (await page.locator(GESTOR).count()) === 0);
        check(`${tag} nada se registra`, de(pedidos, 'rpc', 'leg_consent_registrar').length === 0);
        if (modo === 'activo') {
          check(`${tag} falla cerrado: sin scripts de terceros, sin atribución, sin Conversions API`, !log.externas.has(META_HOST) && !log.externas.has(GOOGLE_HOST) && !('pc_attr_last' in (await almacen(page)).local) && de(pedidos, 'fn', 'track-event').length === 0);
        } else {
          await page.locator(AVISO).waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
          check(`${tag} queda el aviso de Clarity de siempre`, /Microsoft Clarity/.test(await page.locator(AVISO).innerText().catch(() => '')));
          check(`${tag} los scripts cargan como hoy`, log.externas.has(META_HOST) && log.externas.has(GOOGLE_HOST));
          await page.locator(AVISO).getByRole('button', { name: /rechazar/i }).click();
          await page.waitForTimeout(300);
          check(`${tag} Clarity guarda su formato 1`, JSON.stringify(Object.keys(await consent(page))) === '["v","c"]' && (await consent(page)).v === 1);
        }
        await ctx.close();
      }
    }

    // ── P6 · compra completa ─────────────────────────────────────────────────
    if (corre('P6')) {
      for (const [nombre, elegir] of [
        ['todo rechazado', async (page) => boton(page, /^rechazar todo$/i).click()],
        ['todo aceptado', async (page) => boton(page, /^aceptar todo$/i).click()],
        ['sólo medición', async (page) => {
          await boton(page, /^configurar/i).click();
          await page.locator(`${GESTOR} [data-pc-categoria="analitica"]`).click();
          await boton(page, /guardar mi elección/i).click();
        }],
        ['sin elegir', null],
      ]) {
        const tag = `[P6 · ${nombre} · ${vista}]`;
        const { ctx, page, log, pedidos, errores } = await abrir(browser, vista, tienda());
        await ir(page, `${BASE}/${ATERRIZAJE}`);
        await esperarGestor(page);
        if (elegir) {
          await elegir(page);
          await page.locator(GESTOR).waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
        }
        await agregarAlCarrito(page);
        const pedido = await comprar(page, ctx);
        check(`${tag} el pedido se crea y llega a la pantalla de éxito`, pedido !== null && page.url().includes('/checkout/success'), page.url());
        check(`${tag} el pedido lleva lo de siempre (comprador, ítems, total)`, pedido?.p_order?.customer_name === COMPRADOR.name && pedido.p_order.items?.length === 1 && pedido.p_order.total === 30000, JSON.stringify(pedido?.p_order ?? null).slice(0, 300));
        const conPublicidad = nombre === 'todo aceptado';
        check(`${tag} atribución en el pedido sólo con publicidad`, conPublicidad ? pedido?.p_order?.attribution?.fbclid === 'CLICK123' : !('attribution' in (pedido?.p_order ?? {})), JSON.stringify(pedido?.p_order?.attribution ?? null));
        const vinc = de(pedidos, 'rpc', 'leg_consent_vincular_pedido');
        if (elegir) {
          const c = await consent(page);
          check(`${tag} el pedido queda vinculado a la elección (una sola llamada, aparte)`, vinc.length === 1 && JSON.stringify(vinc[0].cuerpo) === JSON.stringify({ p_host: new URL(BASE).host, p_sujeto: c.id, p_pedido: ORDER_ID }), JSON.stringify(vinc.map((v) => v.cuerpo)));
        } else {
          check(`${tag} sin elección no hay nada que vincular`, vinc.length === 0);
          check(`${tag} el gestor no aparece en el checkout ni en la pantalla de éxito`, !(await page.locator(GESTOR).isVisible().catch(() => false)));
        }
        const te = de(pedidos, 'fn', 'track-event');
        if (nombre === 'todo rechazado' || nombre === 'sin elegir') check(`${tag} ninguna llamada a la Conversions API ni script de terceros en toda la compra`, te.length === 0 && !log.externas.has(META_HOST) && !log.externas.has(GOOGLE_HOST));
        if (nombre === 'sólo medición') check(`${tag} la Conversions API recibe los eventos sin click-id ni cookies de Meta; Google carga, Meta no`, te.length > 0 && te.every((t) => t.cuerpo.fbclid === undefined && !('fbp' in t.cuerpo) && typeof t.cuerpo.consent_id === 'string') && log.externas.has(GOOGLE_HOST) && !log.externas.has(META_HOST), JSON.stringify(te[0]?.cuerpo));
        if (conPublicidad) check(`${tag} la Conversions API recibe los eventos de compra con consent_id`, ['ViewContent', 'AddToCart', 'InitiateCheckout'].every((n) => te.some((t) => t.cuerpo.event_name === n && typeof t.cuerpo.consent_id === 'string')), te.map((t) => t.cuerpo.event_name).join(','));
        check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | '));
        if (vista === 'telefono' && nombre === 'todo rechazado') await page.screenshot({ path: path.join(OUT, `p6-compra-rechazado-${vista}.png`) });
        await ctx.close();
      }
    }

    // ── P7 · formularios legales y checkout ──────────────────────────────────
    if (corre('P7')) {
      const tag = `[P7 · ${vista}]`;
      for (const [modo, nombre] of [['activo', 'gestor'], ['apagado', 'aviso de Clarity']]) {
        const { ctx, page } = await abrir(browser, vista, tienda({ modo, legal: true }));
        await ir(page, `${BASE}/arrepentimiento`);
        await page.locator('form button[type="submit"]').first().waitFor({ timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(3200);
        check(`${tag} ${nombre}: no aparece solo en el formulario de arrepentimiento (primera visita)`, !(await page.locator(AVISO).isVisible().catch(() => false)));
        // Los botones de envío de los formularios legales (no el buscador del encabezado).
        const libre = await page.evaluate(() => {
          const bs = [...document.querySelectorAll('form button[type="submit"]')].filter((b) => !b.closest('header') && !b.disabled);
          return bs.length > 0 && bs.every((b) => {
            b.scrollIntoView({ block: 'center' });
            const r = b.getBoundingClientRect();
            const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return el === b || b.contains(el);
          });
        }).catch(() => false);
        check(`${tag} ${nombre}: el botón de envío queda libre`, libre);
        if (modo === 'activo') await page.screenshot({ path: path.join(OUT, `p7-arrepentimiento-${vista}.png`) });
        await ir(page, `${BASE}/`);
        await page.locator(AVISO).waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
        check(`${tag} ${nombre}: en el inicio sí aparece`, await page.locator(AVISO).isVisible().catch(() => false));
        await ctx.close();
      }
    }

    // ── P9 · paridad con el gestor apagado ───────────────────────────────────
    if (corre('P9')) {
      const norm = (s) => String(s)
        .replace(/127\.0\.0\.1:\d+/g, 'HOST')
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, 'UUID')
        .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, 'FECHA')
        .replace(/\b1[67]\d{11}\b/g, 'MS')
        .replace(/[:«]r[0-9a-z]+[:»]/g, 'RID')
        .replace(/\?v=[0-9a-f]+/g, '').replace(/\?t=\d+/g, '');
      const foto = async (base, extraRpc = {}) => {
        const datos = tienda({ modo: 'apagado' });
        Object.assign(datos.rpc, extraRpc);
        const { ctx, page, log, pedidos, errores } = await abrir(browser, vista, datos, base);
        const pasos = {};
        const sacar = async (nombre) => {
          pasos[nombre] = norm(JSON.stringify({
            cuerpo: await page.evaluate(() => {
              const c = document.body.cloneNode(true);
              c.querySelectorAll('script,style,vite-error-overlay').forEach((n) => n.remove());
              return c.innerHTML;
            }),
            cabeza: await page.evaluate(() => ['ga-gtag', 'ga-gtag-init', 'meta-pixel'].map((id) => { const e = document.getElementById(id); return e ? `${e.getAttribute('src') ?? ''}|${e.textContent}` : null; })),
            almacen: await page.evaluate(() => ({ local: Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)]), sesion: Object.keys(sessionStorage).sort().map((k) => [k, sessionStorage.getItem(k)]), cookies: document.cookie })),
            meta: await colaMeta(page), google: await capaGoogle(page),
          }));
        };
        await ir(page, `${base}/${ATERRIZAJE}`);
        await page.locator(AVISO).waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(600);
        await sacar('inicio');
        await page.locator(AVISO).getByRole('button', { name: /rechazar/i }).click().catch(() => {});
        await ir(page, `${base}/producto/${producto.id}`);
        await sacar('ficha');
        await page.getByRole('button', { name: /agregar/i }).first().click();
        await page.waitForTimeout(500);
        await sacar('agregado');
        const pedido = await comprar(page, ctx, base);
        await sacar('exito');
        // Un renglón por pedido al servidor, para poder listar TODAS las diferencias y no sólo la primera.
        const red = pedidos.filter((p) => p.rpc !== 'leg_consent_config').map((p) => norm(JSON.stringify(p)));
        const externas = [...log.externas].sort().join(',');
        const nConfig = pedidos.filter((p) => p.rpc === 'leg_consent_config').length;
        await ctx.close();
        return { pasos, red, externas, pedido: norm(JSON.stringify(pedido)), nConfig, errores };
      };
      const ref = await foto(BASE_REF);
      const off = await foto(BASE_OFF);
      const on = await foto(BASE);
      const tag = `[P9 · ${vista}]`;
      for (const [nombre, x] of [['build apagado', off], ['build prendido y servidor apagado', on]]) {
        for (const paso of Object.keys(ref.pasos)) {
          const igual = x.pasos[paso] === ref.pasos[paso];
          if (!igual) {
            let i = 0;
            while (i < ref.pasos[paso].length && ref.pasos[paso][i] === x.pasos[paso][i]) i += 1;
            fs.writeFileSync(path.join(OUT, `p9-dif-${vista}-${paso}.txt`), `REF: ${ref.pasos[paso].slice(Math.max(0, i - 200), i + 400)}\n\nRAMA: ${x.pasos[paso].slice(Math.max(0, i - 200), i + 400)}`);
          }
          check(`${tag} ${nombre}: ${paso} idéntico a la rama base (DOM, scripts de terceros, almacenamiento, cookies)`, igual);
        }
        // Diferencia admitida, declarada: si el build probado trae VITE_LEG_COMERCIAL (se avisa al arnés con la
        // misma variable), la tienda pide además leg_comercial_tienda, que la rama base no conoce. Es la única
        // que se descuenta; cualquier otra diferencia (de más, de menos, de orden o de cuerpo) sigue fallando.
        const admitidos = ADMITE_LEG_COMERCIAL ? x.red.filter((r) => /"rpc":"leg_comercial_tienda"/.test(r)) : [];
        const rama = x.red.filter((r) => !admitidos.includes(r));
        const resto = (a, b) => { const quedan = [...b]; return a.filter((r) => { const i = quedan.indexOf(r); if (i < 0) return true; quedan.splice(i, 1); return false; }); };
        const soloRama = resto(rama, ref.red), soloRef = resto(ref.red, rama);
        const mismoOrden = soloRama.length + soloRef.length > 0 || JSON.stringify(rama) === JSON.stringify(ref.red);
        const lista = [
          `base ${ref.red.length} pedidos · rama ${x.red.length}`,
          `admitidos por VITE_LEG_COMERCIAL: ${admitidos.length ? admitidos.join(' ¦ ') : 'ninguno'}`,
          `sólo en la rama (${soloRama.length}): ${soloRama.join(' ¦ ') || '—'}`,
          `sólo en la base (${soloRef.length}): ${soloRef.join(' ¦ ') || '—'}`,
          `orden: ${mismoOrden ? 'igual' : 'los mismos pedidos en otro orden'}`,
        ];
        fs.writeFileSync(path.join(OUT, `p9-pedidos-${vista}-${nombre.replace(/ /g, '-')}.txt`), [...lista, '', 'BASE:', ...ref.red, '', 'RAMA:', ...x.red, ''].join('\n'));
        console.log(`INFO  ${tag} ${nombre}: pedidos al servidor · ${lista.join(' · ')}`);
        if (ADMITE_LEG_COMERCIAL) check(`${tag} ${nombre}: la única diferencia admitida es leg_comercial_tienda (el build trae VITE_LEG_COMERCIAL y la base no lo conoce)`, admitidos.every((r) => r === '{"rpc":"leg_comercial_tienda","cuerpo":{"p_host":"HOST"}}'), admitidos.join(' ¦ '));
        check(`${tag} ${nombre}: mismos pedidos al servidor, en el mismo orden y con el mismo cuerpo`, soloRama.length === 0 && soloRef.length === 0 && mismoOrden, lista.join(' · '));
        check(`${tag} ${nombre}: mismos hosts de terceros`, x.externas === ref.externas, `${x.externas} vs ${ref.externas}`);
        check(`${tag} ${nombre}: el pedido creado es idéntico`, x.pedido === ref.pedido);
        check(`${tag} ${nombre}: sin errores de página`, x.errores.length === 0, x.errores.join(' | '));
      }
      check(`${tag} build apagado: ninguna consulta de consentimiento`, off.nConfig === 0 && ref.nConfig === 0);
      check(`${tag} build prendido: una sola consulta de consentimiento por documento`, on.nConfig >= 1 && on.nConfig <= 4, String(on.nConfig));
    }
  }
} finally {
  await browser.close();
}

const fallas = results.filter((r) => !r.ok);
console.log(`\n${results.length - fallas.length}/${results.length} en verde${fallas.length ? `; ${fallas.length} fallas` : ''}`);
process.exit(fallas.length ? 1 : 0);
