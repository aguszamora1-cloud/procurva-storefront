#!/usr/bin/env node
/**
 * LEG B0 + B1 · Privacidad común e información legal visible, en la tienda real
 * (Classic y cada plantilla), con Supabase simulado. Nada sale a la red.
 *
 *   # Dos vite locales desde la raíz del repo (PowerShell: definir las variables con $env:).
 *   # A · todo prendido (puerto 5243):
 *   VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba \
 *   VITE_LEG_TIENDA=1 VITE_TEMPLATE_APPS=1 VITE_CLARITY_ENABLED=1 VITE_CLARITY_BUSQUEDA_RESUELTA=1 \
 *     npx vite --host 127.0.0.1 --port 5243 --strictPort
 *   # B · como producción hoy, todo apagado (puerto 5244):
 *   VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba \
 *     npx vite --host 127.0.0.1 --port 5244 --strictPort
 *   # Pruebas (Playwright de cualquier instalación: PW_DIR=<carpeta con node_modules/playwright>)
 *   BASE=http://127.0.0.1:5243 BASE_OFF=http://127.0.0.1:5244 OUT=<carpeta de capturas> node e2e/leg-b1/legal.mjs
 *
 * En escritorio y celular:
 *  P1 Classic y cada plantilla (Momentum, Distrito, Atelier; Atelier 2 en su vista
 *     previa): datos del vendedor, enlaces legales, botón de arrepentimiento y
 *     «Preferencias de privacidad» dentro del pie; el aviso de privacidad aparece
 *     en todas; sin desborde ni emojis; la red de seguridad no se usa.
 *  P2 Sin datos en el servidor: nada nuevo en el pie y las rutas legales no existen.
 *  P3 Documento legal: vigencia, versiones anteriores, HTML como texto.
 *  P4 Arrepentimiento: validación, pedido que no verifica, alta con código; los
 *     datos viajan en el cuerpo, nunca en la URL.
 *  P5 Solicitud sobre datos personales sin pedido (correo de verificación), enlace
 *     del correo (token fuera de la URL, una sola llamada) y consulta de estado.
 *  P6 Checkout: enlaces informativos, sin casillas nuevas.
 *  P8 Baja de comunicaciones desde el enlace (/baja): un clic, contacto enmascarado,
 *     token fuera de la URL, se puede deshacer.
 *  P7 Build apagado: ninguna consulta legal, pie igual que hoy, rutas inexistentes;
 *     el aviso de privacidad sigue donde estaba.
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
const BASE = process.env.BASE || 'http://127.0.0.1:5243';
const BASE_OFF = process.env.BASE_OFF || 'http://127.0.0.1:5244';
const OUT = path.resolve(process.env.OUT || path.join(HERE, '../../node_modules/.cache/leg-b1'));
fs.mkdirSync(OUT, { recursive: true });

const VISTAS = {
  escritorio: { viewport: { width: 1440, height: 900 } },
  telefono: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

const COMPANY = '00000000-0000-4000-8000-00000000b1b1';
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

const VENDEDOR = {
  razon_social: 'Tienda de Prueba S.A.', cuit: '30712345671', condicion_iva: 'Responsable Inscripto',
  domicilio: 'Av. Pellegrini 1234, Rosario, Santa Fe', email: 'hola@tiendadeprueba.test', telefono: '341 555 0000',
  data_fiscal_url: 'https://servicios1.afip.gob.ar/clavefiscal/qr/response.aspx?qr=prueba', confirmado_en: '2026-12-07T22:10:00+00:00',
};
const DOCUMENTOS = [
  { tipo: 'privacidad', titulo: 'Política de privacidad', version: 3, vigente_desde: '2026-12-07T22:10:00+00:00' },
  { tipo: 'terminos', titulo: 'Términos y condiciones', version: 1, vigente_desde: '2026-12-01T15:00:00+00:00' },
];
const DOCUMENTO = {
  ...DOCUMENTOS[0],
  contenido: 'Texto de prueba, no es un texto legal.\n\n## Qué datos usamos\nLos de tu compra.\n- Nombre\n- Contacto\n\n<script>window.__inyectado = true</script><b>negrita</b>',
  anteriores: [
    { version: 2, vigente_desde: '2026-11-20T12:00:00+00:00', hasta: '2026-12-07T22:10:00+00:00' },
    { version: 1, vigente_desde: '2026-11-01T12:00:00+00:00', hasta: '2026-11-20T12:00:00+00:00' },
  ],
};
const CODIGO = 'A1B2C-3D4E5';
const TOKEN = 'ab12'.repeat(16);
const TOKEN_BAJA = 'cd34'.repeat(24);
const MASCARA = 'm***@correo.test';

/** Datos de una tienda; `legal` decide qué contesta el servidor. */
function tienda({ plantilla = null, legal = 'todo', clarity = true } = {}) {
  const settings = {
    color_primary: '#111111', color_accent: '#111111', newsletter_popup_enabled: false, require_delivery_time: false,
    transfer_enabled: true, transfer_account: ACCOUNT, whatsapp: '', footer_text: 'Indumentaria de prueba.',
    ...(plantilla ? { template: { id: plantilla, version: 1 } } : {}),
  };
  const rpc = {
    clarity_config_tienda: clarity ? { p: 'abcdefgh12' } : null,
    leg_datos_tienda: legal === 'todo' ? VENDEDOR : null,
    leg_documentos_tienda: legal === 'todo' ? DOCUMENTOS : [],
    leg_documento_tienda: legal === 'todo' ? DOCUMENTO : null,
    leg_solicitudes_tienda: legal === 'todo' ? { habilitado: true, sin_pedido: true } : { habilitado: false, sin_pedido: false },
    leg_solicitud_crear: { estado: 'ok', codigo: CODIGO, repetida: false },
    leg_solicitud_verificar: { estado: 'ok', codigo: CODIGO },
    leg_solicitud_estado: { estado: 'ok', solicitud: { codigo: CODIGO, tipo: 'arrepentimiento', estado: 'en_curso', creada_en: '2026-12-07T22:10:00Z', vence_en: null, resuelta_en: null } },
    leg_baja_estado: { estado: 'ok', canal: 'email', contacto: MASCARA, preferencia: 'alta' },
    leg_baja_aplicar: { estado: 'ok', preferencia: 'baja' },
    create_catalog_order_dedup: '99999999-9999-4999-8999-999999999999',
  };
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
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${name}${detail && !ok ? ` — ${detail}` : ''}`);
};

async function abrir(browser, vista, datos, base = BASE) {
  const ctx = await browser.newContext(VISTAS[vista]);
  const log = await installMock(ctx, datos, { base });
  const pedidos = [];
  ctx.on('request', (req) => {
    const u = new URL(req.url());
    const rpc = /\/rest\/v1\/rpc\/([a-z0-9_]+)$/i.exec(u.pathname)?.[1];
    if (rpc) pedidos.push({ rpc, cuerpo: req.postDataJSON?.() ?? null, url: req.url() });
    else if (u.pathname.startsWith('/functions/v1/')) pedidos.push({ fn: u.pathname.slice(14), cuerpo: req.postDataJSON?.() ?? null });
  });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  return { ctx, page, log, pedidos, errores };
}

const ir = async (page, url) => {
  await page.goto(url);
  await page.waitForLoadState('networkidle').catch(() => {});
};
const sinDesborde = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const EMOJI = /\p{Extended_Pictographic}/u;
const AVISO = 'section[data-pc-aviso-privacidad]';
const llamadasLegales = (pedidos) => pedidos.filter((p) => p.rpc?.startsWith('leg_'));

const browser = await chromium.launch();
try {
  for (const vista of Object.keys(VISTAS)) {
    // ── P1 · Classic y cada plantilla ─────────────────────────────────────────
    const superficies = [
      { nombre: 'classic', plantilla: null, query: '', real: true },
      { nombre: 'momentum', plantilla: 'momentum', query: '', real: true },
      { nombre: 'distrito', plantilla: 'distrito', query: '', real: true },
      { nombre: 'atelier', plantilla: 'atelier', query: '', real: true },
      // Atelier 2 sólo existe en la vista previa de desarrollo (sin medición, con la guarda de escrituras).
      { nombre: 'atelier2', plantilla: null, query: '?pc_dev_tpl=atelier&pc_dev_atelier=2', real: false },
    ];
    for (const s of superficies) {
      const tag = `[P1 · ${s.nombre} · ${vista}]`;
      const { ctx, page, pedidos, errores } = await abrir(browser, vista, tienda({ plantilla: s.plantilla }));
      await ir(page, `${BASE}/${s.query}`);
      const pieza = page.locator(`footer [data-pie-legal="${s.nombre}"]`);
      await pieza.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
      check(`${tag} la pieza legal está dentro del pie de la plantilla`, (await pieza.count()) === 1);
      if (s.nombre !== 'classic' && s.real) {
        check(`${tag} es la plantilla completa (no Classic)`, await page.evaluate((id) => document.documentElement.dataset.tplPreview === id, s.plantilla));
      }
      const texto = (await pieza.innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`${tag} razón social, CUIT con guiones, IVA y domicilio`, /Tienda de Prueba S\.A\./i.test(texto) && /CUIT 30-71234567-1/i.test(texto) && /IVA Responsable Inscripto/i.test(texto) && /Av\. Pellegrini 1234/i.test(texto), texto.slice(0, 200));
      const fiscal = pieza.locator('[data-legal-data-fiscal]');
      check(`${tag} Data Fiscal enlaza a ARCA en otra pestaña`, (await fiscal.getAttribute('href').catch(() => '')) === VENDEDOR.data_fiscal_url && (await fiscal.getAttribute('target')) === '_blank');
      check(`${tag} Defensa del Consumidor`, (await pieza.locator('[data-legal-defensa]').count()) === 1);
      check(`${tag} botón de arrepentimiento visible`, await pieza.locator('[data-legal-arrepentimiento]').isVisible().catch(() => false));
      const docs = await pieza.locator('[data-legal-doc]').evaluateAll((els) => els.map((e) => `${e.dataset.legalDoc}:${e.getAttribute('href')}`));
      check(`${tag} enlaces sólo de los documentos publicados`, docs.join(',') === 'privacidad:/legal/privacidad,terminos:/legal/terminos', docs.join(','));
      check(`${tag} solicitudes sobre datos personales`, (await pieza.locator('[data-legal-solicitud]').getAttribute('href').catch(() => '')) === '/privacidad/solicitud');
      check(`${tag} la red de seguridad no se usa`, (await page.locator('[data-pie-legal="respaldo"]').count()) === 0);
      check(`${tag} sin emojis`, !EMOJI.test(texto));
      check(`${tag} sin desborde horizontal`, await sinDesborde(page));
      const alturas = await pieza.locator('a, button').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
      if (vista === 'telefono') check(`${tag} enlaces cómodos para el dedo (>= 32 px)`, alturas.every((h) => h >= 32), alturas.join(','));
      if (s.real) {
        // B0: el mismo aviso y el mismo enlace de preferencias en todas las superficies.
        await page.locator(AVISO).waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
        check(`${tag} aviso de privacidad visible en la primera visita`, await page.locator(AVISO).isVisible().catch(() => false));
        await page.locator(AVISO).getByRole('button', { name: /rechazar/i }).first().click().catch(() => {});
        await page.locator(AVISO).waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
        check(`${tag} rechazar cierra el aviso y guarda la elección`, !(await page.locator(AVISO).isVisible().catch(() => false)) && (await page.evaluate(() => JSON.parse(localStorage.getItem('pc_consent') || 'null')?.c?.comportamiento?.e ?? null)) === 'denied');
        const preferencias = s.nombre === 'classic' ? page.locator('footer').getByRole('button', { name: /preferencias de privacidad/i }) : pieza.locator('[data-legal-preferencias]');
        check(`${tag} «Preferencias de privacidad» en el pie (una sola vez)`, (await page.locator('footer').getByRole('button', { name: /preferencias de privacidad/i }).count()) === 1);
        await preferencias.scrollIntoViewIfNeeded().catch(() => {});
        await preferencias.click().catch(() => {});
        await page.locator(AVISO).waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
        check(`${tag} el enlace reabre el aviso`, await page.locator(AVISO).isVisible().catch(() => false));
        await page.locator(AVISO).getByRole('button', { name: /rechazar/i }).first().click().catch(() => {});
        await page.locator(AVISO).waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
        check(`${tag} Clarity no cargó (rechazado)`, await page.evaluate(() => !document.querySelector('script[src*="clarity.ms"]')));
      } else {
        check(`${tag} vista previa: sin medición ni aviso`, (await page.locator(AVISO).count()) === 0);
      }
      check(`${tag} tres lecturas legales, una vez cada una`, ['leg_datos_tienda', 'leg_documentos_tienda', 'leg_solicitudes_tienda'].every((r) => pedidos.filter((p) => p.rpc === r).length === 1), llamadasLegales(pedidos).map((p) => p.rpc).join(','));
      await page.locator('footer').scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(200);
      await page.locator('footer').screenshot({ path: path.join(OUT, `p1-pie-${s.nombre}-${vista}.png`) }).catch(() => {});
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }

    // Las páginas legales dentro de una plantilla (superficie de Classic).
    {
      const tag = `[P1 · rutas en plantilla · ${vista}]`;
      const { ctx, page, errores } = await abrir(browser, vista, tienda({ plantilla: 'momentum' }));
      await ir(page, `${BASE}/arrepentimiento`);
      await page.locator('[data-legal-formulario="arrepentimiento"]').waitFor({ timeout: 15000 }).catch(() => {});
      check(`${tag} /arrepentimiento con el encabezado y el pie de la plantilla`, (await page.locator('.tpl-momentum [data-legal-formulario="arrepentimiento"]').count()) === 1 && (await page.locator('footer.mo-footer').count()) === 1);
      check(`${tag} sin desborde`, await sinDesborde(page));
      await page.screenshot({ path: path.join(OUT, `p1-arrepentimiento-momentum-${vista}.png`), fullPage: true });
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }

    // ── P2 · sin datos en el servidor ─────────────────────────────────────────
    for (const plantilla of [null, 'distrito']) {
      const tag = `[P2 · ${plantilla ?? 'classic'} · ${vista}]`;
      const { ctx, page, errores } = await abrir(browser, vista, tienda({ plantilla, legal: 'nada', clarity: false }));
      await ir(page, `${BASE}/`);
      await page.waitForTimeout(1800);
      check(`${tag} sin datos: el pie no suma nada`, (await page.locator('[data-pie-legal]').count()) === 0);
      for (const ruta of ['/legal/privacidad', '/arrepentimiento', '/privacidad/solicitud']) {
        await ir(page, `${BASE}${ruta}`);
        await page.getByText(/no encontramos esta página|página no encontrada/i).first().waitFor({ timeout: 10000 }).catch(() => {});
        check(`${tag} ${ruta} no existe`, (await page.locator('[data-legal-formulario], [data-legal-vigencia]').count()) === 0 && (await page.getByText(/no encontramos esta página|página no encontrada/i).count()) > 0);
      }
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }

    // ── P3 · documento legal ─────────────────────────────────────────────────
    {
      const tag = `[P3 · ${vista}]`;
      const { ctx, page, errores } = await abrir(browser, vista, tienda());
      await ir(page, `${BASE}/legal/privacidad`);
      await page.locator('[data-legal-vigencia]').waitFor({ timeout: 15000 }).catch(() => {});
      const t = (await page.locator('[data-pagina-legal="documento"]').innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`${tag} título, vigencia en hora argentina y versión`, /Política de privacidad/.test(t) && /Vigente desde el 7 de diciembre de 2026 · Versión 3/.test(t), t.slice(0, 160));
      check(`${tag} subtítulo y lista`, (await page.locator('[data-pagina-legal="documento"] h2').innerText().catch(() => '')) === 'Qué datos usamos' && (await page.locator('[data-pagina-legal="documento"] li').count()) >= 2);
      check(`${tag} el HTML del texto se muestra como texto`, /<script>window\.__inyectado = true<\/script><b>negrita<\/b>/.test(t) && !(await page.evaluate(() => window.__inyectado === true)) && (await page.locator('[data-pagina-legal="documento"] b').count()) === 0);
      await page.locator('[data-legal-anteriores] summary').click();
      const ant = (await page.locator('[data-legal-anteriores]').innerText()).replace(/\s+/g, ' ');
      check(`${tag} versiones anteriores con sus fechas`, /Versión 2: vigente del 20 de noviembre de 2026 al 7 de diciembre de 2026/.test(ant) && /Versión 1/.test(ant), ant);
      check(`${tag} sin desborde`, await sinDesborde(page));
      await page.screenshot({ path: path.join(OUT, `p3-documento-${vista}.png`), fullPage: true });
      await ir(page, `${BASE}/legal/inventado`);
      check(`${tag} un tipo que no existe da página no encontrada`, (await page.getByText(/página no encontrada/i).count()) > 0);
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }

    // ── P4 · arrepentimiento ─────────────────────────────────────────────────
    {
      const tag = `[P4 · ${vista}]`;
      const datos = tienda();
      const { ctx, page, pedidos, errores } = await abrir(browser, vista, datos);
      await ir(page, `${BASE}/`);
      await page.locator('[data-legal-arrepentimiento]').click();
      const form = page.locator('[data-legal-formulario="arrepentimiento"]');
      await form.waitFor({ timeout: 15000 }).catch(() => {});
      check(`${tag} el botón del pie lleva al formulario`, new URL(page.url()).pathname === '/arrepentimiento' && (await form.count()) === 1);
      check(`${tag} el formulario queda enmascarado para grabaciones`, (await page.locator('[data-pagina-legal="arrepentimiento"][data-clarity-mask="true"]').count()) === 1);
      await page.screenshot({ path: path.join(OUT, `p4-arrepentimiento-${vista}.png`), fullPage: true });
      await form.locator('input[name="name"]').fill('Ana Prueba');
      await form.getByRole('button', { name: /enviar solicitud de arrepentimiento/i }).click();
      check(`${tag} sin pedido: marca el campo y no llama al servidor`, /Revisá el número de pedido/.test(await form.innerText()) && pedidos.filter((p) => p.rpc === 'leg_solicitud_crear').length === 0);
      await form.locator('input[name="numero-pedido"]').fill('1234');
      await form.locator('input[name="email"]').fill('ana@example.com');
      datos.rpc.leg_solicitud_crear = { estado: 'no_verificado' };
      await form.getByRole('button', { name: /enviar solicitud de arrepentimiento/i }).click();
      await page.getByText(/No pudimos verificar ese pedido/).waitFor({ timeout: 8000 }).catch(() => {});
      check(`${tag} pedido que no verifica: mensaje único, el formulario sigue`, (await page.getByText(/No pudimos verificar ese pedido/).count()) === 1 && (await form.locator('input[name="numero-pedido"]').inputValue()) === '1234');
      datos.rpc.leg_solicitud_crear = { estado: 'ok', codigo: CODIGO, repetida: false };
      await form.locator('textarea[name="detalle"]').fill('Me arrepentí de la compra.');
      await form.getByRole('button', { name: /enviar solicitud de arrepentimiento/i }).click();
      await page.locator('[data-legal-codigo]').waitFor({ timeout: 8000 }).catch(() => {});
      const ok = (await page.locator('[data-legal-codigo]').innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`${tag} alta: muestra el código de seguimiento`, ok.includes(CODIGO) && /no cancela la compra por sí sola/.test(ok), ok.slice(0, 200));
      const envio = pedidos.filter((p) => p.rpc === 'leg_solicitud_crear').at(-1)?.cuerpo ?? {};
      check(`${tag} cuerpo según el contrato (host + datos, todo texto)`, envio.p_host === new URL(BASE).host && JSON.stringify(envio.p_datos) === JSON.stringify({ tipo: 'arrepentimiento', nombre: 'Ana Prueba', pedido: '1234', email: 'ana@example.com', detalle: 'Me arrepentí de la compra.' }), JSON.stringify(envio));
      check(`${tag} nada del comprador en la URL ni en el almacenamiento`, !/ana|1234|example/i.test(page.url()) && !(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).includes('ana@example.com'));
      check(`${tag} dispara el envío de correos sin datos del comprador`, pedidos.some((p) => p.fn === 'leg-solicitudes-correo' && JSON.stringify(p.cuerpo) === JSON.stringify({ host: new URL(BASE).host })));
      check(`${tag} sin plazos ni promesas en pantalla`, !/\b\d+\s*d[ií]as\b|plazo/i.test((await page.locator('[data-pagina-legal]').innerText()).replace(/\s+/g, ' ')));
      await page.screenshot({ path: path.join(OUT, `p4-arrepentimiento-codigo-${vista}.png`), fullPage: true });
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }

    // ── P5 · datos personales, verificación por correo y estado ───────────────
    {
      const tag = `[P5 · ${vista}]`;
      const datos = tienda();
      const { ctx, page, pedidos, errores } = await abrir(browser, vista, datos);
      await ir(page, `${BASE}/privacidad/solicitud`);
      const form = page.locator('[data-legal-formulario="privacidad"]');
      await form.waitFor({ timeout: 15000 }).catch(() => {});
      check(`${tag} cuatro pedidos posibles, sin arrepentimiento`, (await form.locator('input[name="tipo-solicitud"]').count()) === 4);
      check(`${tag} con verificación por correo el pedido es opcional`, /Número de pedido \(opcional\)/.test(await form.innerText()));
      await page.screenshot({ path: path.join(OUT, `p5-solicitud-${vista}.png`), fullPage: true });
      await form.locator('input[name="tipo-solicitud"][value="supresion"]').check();
      await form.locator('input[name="name"]').fill('Ana Prueba');
      await form.getByRole('button', { name: /^\s*enviar solicitud\s*$/i }).click();
      check(`${tag} sin pedido y sin email: pide el email`, /Revisá el email/.test(await form.innerText()) && pedidos.filter((p) => p.rpc === 'leg_solicitud_crear').length === 0);
      await form.locator('input[name="email"]').fill('ana@example.com');
      datos.rpc.leg_solicitud_crear = { estado: 'verificar_email' };
      await form.getByRole('button', { name: /^\s*enviar solicitud\s*$/i }).click();
      await page.locator('[data-legal-verificar-email]').waitFor({ timeout: 8000 }).catch(() => {});
      const v = (await page.locator('[data-legal-verificar-email]').innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`${tag} sin pedido: avisa que hay que confirmar por correo, sin código`, /Te mandamos un correo/.test(v) && !v.includes(CODIGO), v.slice(0, 160));
      check(`${tag} tipo elegido en el cuerpo`, pedidos.filter((p) => p.rpc === 'leg_solicitud_crear').at(-1)?.cuerpo?.p_datos?.tipo === 'supresion');
      await page.screenshot({ path: path.join(OUT, `p5-verificar-correo-${vista}.png`), fullPage: true });

      // Enlace del correo.
      await page.goto(`${BASE}/solicitudes/verificar?t=${TOKEN}`);
      await page.locator('[data-legal-codigo]').waitFor({ timeout: 15000 }).catch(() => {});
      const verif = pedidos.filter((p) => p.rpc === 'leg_solicitud_verificar');
      check(`${tag} enlace del correo: una sola llamada, con el token`, verif.length === 1 && verif[0].cuerpo?.p_token === TOKEN, `${verif.length} llamadas`);
      check(`${tag} el token sale de la barra de direcciones`, page.url() === `${BASE}/solicitudes/verificar`, page.url());
      check(`${tag} confirma y muestra el código`, ((await page.locator('[data-legal-codigo]').innerText().catch(() => '')) || '').includes(CODIGO));
      check(`${tag} ninguna consulta lleva el token en la URL`, !pedidos.some((p) => (p.url ?? '').includes(TOKEN)));
      await page.screenshot({ path: path.join(OUT, `p5-confirmada-${vista}.png`), fullPage: true });
      await page.goto(`${BASE}/solicitudes/verificar?t=corto`);
      await page.getByText(/El enlace venció o ya se usó/).waitFor({ timeout: 10000 }).catch(() => {});
      check(`${tag} enlace inválido: mensaje y ninguna llamada`, (await page.getByText(/El enlace venció o ya se usó/).count()) === 1 && pedidos.filter((p) => p.rpc === 'leg_solicitud_verificar').length === 1);

      // Consulta de estado.
      await ir(page, `${BASE}/privacidad/solicitud`);
      await page.locator('[data-legal-consulta] summary').click();
      await page.locator('input[name="codigo-seguimiento"]').fill('a1b2c-3d4e5');
      await page.locator('input[name="contacto-seguimiento"]').fill('ana@example.com');
      await page.locator('[data-legal-consulta]').getByRole('button', { name: /consultar/i }).click();
      await page.locator('[data-legal-estado]').waitFor({ timeout: 8000 }).catch(() => {});
      const est = (await page.locator('[data-legal-estado]').innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`${tag} estado: tipo, estado y fecha; sin plazo cuando no está definido`, /Arrepentimiento de compra/.test(est) && /En curso/.test(est) && /7 de diciembre de 2026/.test(est) && !/antes del/i.test(est), est);
      datos.rpc.leg_solicitud_estado = { estado: 'no_encontrada' };
      await page.locator('[data-legal-consulta]').getByRole('button', { name: /consultar/i }).click();
      await page.getByText(/No encontramos una solicitud con ese código/).waitFor({ timeout: 8000 }).catch(() => {});
      check(`${tag} estado: código o contacto que no coinciden, mismo mensaje`, (await page.getByText(/No encontramos una solicitud con ese código/).count()) === 1);
      await page.locator('[data-legal-consulta]').screenshot({ path: path.join(OUT, `p5-estado-${vista}.png`) }).catch(() => {});

      // Tienda que sólo verifica con pedido.
      datos.rpc.leg_solicitudes_tienda = { habilitado: true, sin_pedido: false };
      await ir(page, `${BASE}/privacidad/solicitud`);
      await form.waitFor({ timeout: 15000 }).catch(() => {});
      check(`${tag} sin verificación por correo: el pedido es obligatorio`, /Número de pedido(?! \(opcional\))/.test(await form.innerText()) && !/Número de pedido \(opcional\)/.test(await form.innerText()));
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }

    // ── P6 · checkout ────────────────────────────────────────────────────────
    for (const legal of ['todo', 'nada']) {
      const tag = `[P6 · documentos ${legal === 'todo' ? 'publicados' : 'sin publicar'} · ${vista}]`;
      const { ctx, page, log, errores } = await abrir(browser, vista, tienda({ legal, clarity: false }));
      await ir(page, `${BASE}/producto/${producto.id}`);
      await page.getByRole('button', { name: /agregar/i }).first().click();
      await page.waitForTimeout(500);
      await ir(page, `${BASE}/checkout`);
      await page.locator('[data-recordar-datos]').waitFor({ timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(1800);
      const enlaces = page.locator('[data-legal-checkout]');
      if (legal === 'todo') {
        await enlaces.waitFor({ timeout: 8000 }).catch(() => {});
        const hrefs = await enlaces.locator('a').evaluateAll((els) => els.map((e) => `${e.getAttribute('href')}|${e.target}`));
        check(`${tag} enlaces a términos y privacidad, en otra pestaña`, hrefs.join(',') === '/legal/terminos|_blank,/legal/privacidad|_blank', hrefs.join(','));
        await enlaces.scrollIntoViewIfNeeded().catch(() => {});
        await page.screenshot({ path: path.join(OUT, `p6-checkout-${vista}.png`) });
      } else {
        check(`${tag} sin documentos no aparece nada`, (await enlaces.count()) === 0);
      }
      check(`${tag} sin casillas nuevas (sólo «Recordar mis datos»)`, (await page.locator('input[type="checkbox"]').count()) === 1);
      check(`${tag} el botón de confirmar sigue en su lugar`, (await page.getByRole('button', { name: /confirmar pedido/i }).count()) >= 1);
      check(`${tag} sin escrituras ni errores`, log.escrituras.length === 0 && errores.length === 0, [...log.escrituras, ...errores].join(' | ').slice(0, 200));
      await ctx.close();
    }

    // ── P8 · baja de comunicaciones desde el enlace (contrato LEG-4) ─────────
    {
      const tag = `[P8 · ${vista}]`;
      const datos = tienda();
      const { ctx, page, pedidos, errores } = await abrir(browser, vista, datos);
      const de = (rpc) => pedidos.filter((p) => p.rpc === rpc);
      await page.goto(`${BASE}/baja?t=${TOKEN_BAJA}&utm_source=correo`);
      await page.locator('[data-legal-baja]').waitFor({ timeout: 15000 }).catch(() => {});
      check(`${tag} el token sale de la barra de direcciones`, page.url() === `${BASE}/baja`, page.url());
      check(`${tag} una sola consulta de estado, con el token en el cuerpo`, de('leg_baja_estado').length === 1 && de('leg_baja_estado')[0].cuerpo?.p_token === TOKEN_BAJA, `${de('leg_baja_estado').length} llamadas`);
      check(`${tag} abrir el enlace no da de baja`, de('leg_baja_aplicar').length === 0 && (await page.locator('[data-legal-baja="alta"]').count()) === 1);
      check(`${tag} muestra el contacto enmascarado`, ((await page.locator('[data-legal-baja-contacto]').innerText().catch(() => '')) || '') === MASCARA);
      check(`${tag} ninguna consulta lleva el token en la URL`, !pedidos.some((p) => (p.url ?? '').includes(TOKEN_BAJA)));
      check(`${tag} la página queda enmascarada para la medición`, (await page.locator('[data-pagina-legal="baja"][data-clarity-mask="true"]').count()) === 1);
      check(`${tag} sin desborde horizontal`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      await page.screenshot({ path: path.join(OUT, `p8-baja-${vista}.png`), fullPage: true });
      await page.locator('[data-legal-baja-accion="baja"]').click();
      await page.locator('[data-legal-baja="baja"]').waitFor({ timeout: 8000 }).catch(() => {});
      const ap = de('leg_baja_aplicar');
      check(`${tag} un clic da de baja (una llamada, acción baja)`, ap.length === 1 && ap[0].cuerpo?.p_accion === 'baja' && ap[0].cuerpo?.p_token === TOKEN_BAJA && (await page.locator('[data-legal-baja="baja"]').count()) === 1);
      await page.screenshot({ path: path.join(OUT, `p8-baja-hecha-${vista}.png`), fullPage: true });
      datos.rpc.leg_baja_aplicar = { estado: 'ok', preferencia: 'alta' };
      await page.locator('[data-legal-baja-accion="alta"]').click();
      await page.locator('[data-legal-baja="alta"]').waitFor({ timeout: 8000 }).catch(() => {});
      check(`${tag} se puede deshacer en la misma pantalla`, de('leg_baja_aplicar').length === 2 && de('leg_baja_aplicar')[1].cuerpo?.p_accion === 'alta' && (await page.locator('[data-legal-baja="alta"]').count()) === 1);
      // Enlace mal formado: mensaje y ninguna llamada.
      await page.goto(`${BASE}/baja?t=corto`);
      await page.getByText(/Este enlace no sirve/).waitFor({ timeout: 10000 }).catch(() => {});
      check(`${tag} enlace inválido: mensaje, sin llamadas nuevas y sin botón`, (await page.getByText(/Este enlace no sirve/).count()) === 1 && de('leg_baja_estado').length === 1 && (await page.locator('[data-legal-baja-accion]').count()) === 0);
      // El servidor no la ofrece: la ruta no existe.
      datos.rpc.leg_baja_estado = { estado: 'no_disponible' };
      await page.goto(`${BASE}/baja?t=${TOKEN_BAJA}`);
      await page.getByText(/página no encontrada/i).first().waitFor({ timeout: 10000 }).catch(() => {});
      check(`${tag} apagada en el servidor: página no encontrada`, (await page.getByText(/página no encontrada/i).count()) > 0 && (await page.locator('[data-pagina-legal]').count()) === 0);
      // Contacto sin máscara: no se muestra (falla cerrado).
      datos.rpc.leg_baja_estado = { estado: 'ok', canal: 'email', contacto: 'maria@correo.test', preferencia: 'alta' };
      await page.goto(`${BASE}/baja?t=${TOKEN_BAJA}`);
      await page.getByText(/página no encontrada/i).first().waitFor({ timeout: 10000 }).catch(() => {});
      check(`${tag} contacto sin máscara: no se muestra`, (await page.getByText('maria@correo.test').count()) === 0 && (await page.locator('[data-legal-baja]').count()) === 0);
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }

    // ── P7 · build apagado (como producción hoy) ──────────────────────────────
    {
      const tag = `[P7 · apagado · ${vista}]`;
      const { ctx, page, pedidos, errores } = await abrir(browser, vista, tienda({ plantilla: 'momentum' }), BASE_OFF);
      await ir(page, `${BASE_OFF}/`);
      await page.waitForTimeout(2500);
      check(`${tag} ninguna consulta legal`, llamadasLegales(pedidos).length === 0, llamadasLegales(pedidos).map((p) => p.rpc).join(','));
      check(`${tag} el pie no suma nada y la tienda es Classic`, (await page.locator('[data-pie-legal]').count()) === 0 && (await page.locator('footer.bg-primary').count()) === 1);
      await page.locator('footer').screenshot({ path: path.join(OUT, `p7-pie-apagado-${vista}.png`) }).catch(() => {});
      for (const ruta of ['/legal/privacidad', '/arrepentimiento', '/privacidad/solicitud', `/solicitudes/verificar?t=${TOKEN}`, `/baja?t=${TOKEN_BAJA}`]) {
        await ir(page, `${BASE_OFF}${ruta}`);
        await page.getByText(/página no encontrada/i).first().waitFor({ timeout: 10000 }).catch(() => {});
        check(`${tag} ${ruta.split('?')[0]} no existe`, (await page.getByText(/página no encontrada/i).count()) > 0 && (await page.locator('[data-pagina-legal]').count()) === 0);
      }
      check(`${tag} sin consultas legales tampoco en esas rutas`, llamadasLegales(pedidos).length === 0);
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 200));
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  await cerrarImagenes();
}
const malas = results.filter((r) => !r.ok);
console.log(`\n${results.length - malas.length}/${results.length} verificaciones OK · capturas en ${OUT}`);
process.exit(malas.length ? 1 : 0);
