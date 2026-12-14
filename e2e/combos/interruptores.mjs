#!/usr/bin/env node
/**
 * COMBOS de productos · interruptores: con los combos APAGADOS la tienda queda
 * igual que una tienda sin combos. En el navegador y con Supabase simulado.
 *
 * Necesita DOS vite con Supabase simulado (igual que paridad.mjs): el de la rama,
 * con las plantillas habilitadas, y el del código de referencia (main, extraído
 * con `git archive` a una carpeta aparte):
 *
 *   BASE=http://127.0.0.1:5253 BASE_REF=http://127.0.0.1:5252 node e2e/combos/interruptores.mjs
 *   (PW_DIR=<carpeta con node_modules/playwright>; SOLO=<regex> para una parte)
 *
 * Cada interruptor se prueba con un combo «Remera + short» cargado y un carrito
 * que lo completaría (1 remera + 1 short):
 *
 *  I1  combo pausado (is_active = false): el servidor no lo devuelve;
 *  I2  combo sin publicar en la tienda (apply_in_store = false): ídem;
 *  I3  combo vencido (ends_at pasado);
 *  I4  combo que todavía no empezó (starts_at futuro);
 *  I5  combo de otro canal (mayorista en una tienda minorista);
 *  I6  tienda sin combos (lista vacía: también es lo que ve una tienda con el
 *      catálogo apagado o sin permiso de lectura por RLS);
 *  I7  tabla `ecommerce_combos` sin crear (migración sin aplicar);
 *  I8  la lectura de combos falla (500);
 *  I9  lectura denegada (403, permiso de `anon` revocado);
 *  I10 combo pausado que el servidor devuelve IGUAL (filtro o RLS que no
 *      filtran): la tienda lo descarta por su cuenta;
 *  I11 combo sin publicar que el servidor devuelve igual: ídem;
 *  I12 combo vigente pero el motor no se puede descargar: sin combos.
 *
 * En cada uno se recorre ficha → carrito lateral → página del carrito →
 * /combo/<slug> → checkout → pedido, y se exige:
 *  a. nada de combos a la vista ni en el DOM (cartel, sugerencia, selector,
 *     nota por línea, renglón «Combos») y ninguna mención a «combo»;
 *  b. /combo/<slug> dice que el combo no está disponible y no deja armar nada;
 *  c. el motor no se descarga en el recorrido de compra (en I3, I4, I5, I10 e
 *     I11 la consulta trae una fila, así que el motor baja pero no aplica nada:
 *     queda anotado, no se exige);
 *  d. el pedido que recibe el servidor es IDÉNTICO, campo por campo, al del
 *     código de main con el mismo carrito, y lo que se ve en la ficha, el
 *     carrito y el checkout es el mismo texto;
 *  e. el pedido no declara ningún combo y cobra precio lleno: el control del
 *     servidor (combos.pedido_trg) ni se ejecuta y no hay descuento que aceptar.
 *
 * Control: con el combo vigente el mismo recorrido SÍ muestra el combo y el
 * pedido sale con combo_id y $1.500 menos (si no, las verificaciones de arriba
 * no probarían nada).
 *
 * Pestaña vieja: el cliente ya tiene el combo aplicado en el checkout y el
 * comercio lo pausa. El servidor simulado rechaza como el real
 * (PC_COMBO_INVALIDO / PC_COMBO_NO_VIGENTE): no se crea el pedido, la tienda
 * vuelve a leer, el descuento desaparece y el segundo intento sale sin combo.
 *
 * Classic en todos; Atelier, Distrito y Momentum (camino real) en I1, I3 e I12.
 * Atelier 2 sólo existe en la vista previa de desarrollo, que corta el pedido:
 * queda fuera de esta prueba.
 */
import {
  chromium, SOLO, installMock, MOCK_URL, VIEWPORTS, K_CART, ORDER_ID, REMERA, V_REMERA, V_SHORT_AZUL_M,
  combo, linea, datos, check, cerrar, quieto, texto, visible, aLaVista, completarCheckout, confirmar,
} from './comun.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:5253';
const BASE_REF = process.env.BASE_REF || 'http://127.0.0.1:5252';
const browser = await chromium.launch();

const PIEZAS = '[data-combo-hint], [data-combo-suggestion], [data-combo-picker], [data-combo-note], [data-combo-savings], [data-combo-total], [data-combo-slot], a[href^="/combo/"]';
/** Módulos que sólo hacen falta con combos (nombre de archivo en vite y en el build). */
const PESADO = /cartCombos|comboPromotions|comboTexts|ComboGroupPicker|ComboSuggestionList|ComboPage|comboPick/;
const MOTOR = /cartCombos|comboPromotions/;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'content-range' };
const AYER = new Date(Date.now() - 86_400_000).toISOString();
const MANANA = new Date(Date.now() + 86_400_000).toISOString();
/** Precio lleno de 1 remera + 1 short por transferencia (18.000 + 13.500). */
const TOTAL_LLENO = 31500;

const PLANTILLAS = {
  classic: { s: {}, agregar: /agregar al carrito/i },
  atelier: { s: { template: { id: 'atelier', version: 1 } }, agregar: /agregar a la bolsa/i },
  distrito: { s: { template: { id: 'distrito', version: 1 } }, agregar: /agregar al carrito/i },
  momentum: { s: { template: { id: 'momentum', version: 1 } }, agregar: /agregar al carrito/i },
};

/**
 * `d` = datos del simulador; `crudo` = filas que el servidor devuelve sin filtrar;
 * `falla` = estado HTTP con el que contesta la lectura; `cortarMotor` = la descarga
 * del motor se corta; `motorBaja` = la consulta trae filas, así que el motor baja.
 */
const ESCENARIOS = [
  { id: 'I1-combo-pausado', d: { combos: [combo({ is_active: false })] } },
  { id: 'I2-sin-publicar-en-la-tienda', d: { combos: [combo({ apply_in_store: false })] } },
  { id: 'I3-combo-vencido', d: { combos: [combo({ ends_at: AYER })] }, motorBaja: true },
  { id: 'I4-combo-sin-empezar', d: { combos: [combo({ starts_at: MANANA })] }, motorBaja: true },
  { id: 'I5-combo-de-otro-canal', d: { combos: [combo({ channel: 'wholesale' })] }, motorBaja: true },
  { id: 'I6-tienda-sin-combos', d: { combos: [] } },
  { id: 'I7-tabla-sin-crear', d: { sinTabla: true } },
  { id: 'I8-lectura-falla-500', d: {}, falla: { status: 500, body: { code: 'XX000', message: 'mock: error interno' } } },
  { id: 'I9-lectura-denegada-403', d: {}, falla: { status: 403, body: { code: '42501', message: 'permission denied for table ecommerce_combos' } } },
  { id: 'I10-pausado-devuelto-igual', d: {}, crudo: [combo({ is_active: false })], motorBaja: true },
  { id: 'I11-sin-publicar-devuelto-igual', d: {}, crudo: [combo({ apply_in_store: false })], motorBaja: true },
  { id: 'I12-motor-sin-descargar', d: {}, cortarMotor: true },
];
const EN_PLANTILLAS = /^(I1|I3|I12)-/;

/** Igual que paridad.mjs: se iguala sólo lo que cambia entre dos pedidos cualesquiera. */
function normal(v, base) {
  if (Array.isArray(v)) return v.map((x) => normal(x, base));
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v)
        .filter(([k]) => k !== 'captured_at' && !(k === 'id' && 'items' in v))
        .map(([k, x]) => [k, normal(x, base)]),
    );
  }
  return typeof v === 'string' ? v.split(base).join('http://tienda') : v;
}

const principal = (page) =>
  page.evaluate(() => (document.querySelector('main')?.innerText ?? document.body.innerText).replace(/\s+/g, ' ').trim());
const montada = (page) =>
  page.evaluate(() => (document.querySelector('.at-shell, [class^="at-"]') ? 'atelier' : document.querySelector('[class^="a2-"]') ? 'atelier2' : document.querySelector('[class^="di-"]') ? 'distrito' : document.querySelector('[class^="mo-"]') ? 'momentum' : 'classic'));

/** Recorrido de compra completo. `conPaginaCombo` = visita /combo/<slug> (en main la ruta no existe). */
async function recorrer(base, { d = {}, tpl = PLANTILLAS.classic, crudo = null, falla = null, cortarMotor = false, conPaginaCombo = true } = {}) {
  const pedidos = [];
  const ctx = await browser.newContext(VIEWPORTS.escritorio);
  const rpc = { create_catalog_order_dedup: (body) => (pedidos.push(body), ORDER_ID) };
  const log = await installMock(ctx, datos({ ...d, s: { ...tpl.s, ...(d.s ?? {}) }, rpc }), { base });
  if (crudo || falla) {
    // Va delante del simulador: contesta la lectura de combos como se pide.
    await ctx.route(`${MOCK_URL}/rest/v1/ecommerce_combos**`, (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      return route.fulfill({ status: falla?.status ?? 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(falla?.body ?? crudo) });
    });
  }
  if (cortarMotor) await ctx.route((u) => u.origin === base && MOTOR.test(u.pathname), (route) => route.abort());
  await ctx.addInitScript(
    ([k, cart]) => {
      if (sessionStorage.getItem('sembrado')) return;
      sessionStorage.setItem('sembrado', '1');
      localStorage.setItem(k, cart);
    },
    [K_CART, JSON.stringify([linea.short(1)])],
  );
  const page = await ctx.newPage();
  const errores = [];
  const modulos = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(base) && PESADO.test(u.split('?')[0])) modulos.push(u.split('?')[0].split('/').pop());
  });
  const piezas = {};
  const textos = {};
  const mira = async (donde, { guardar = true } = {}) => {
    piezas[donde] = await page.locator(PIEZAS).count();
    const t = await principal(page);
    if (guardar) textos[donde] = t;
    return t;
  };
  const menciones = {};
  const anotar = async (donde) => {
    const todo = await page.evaluate(() => document.body.innerText);
    menciones[donde] = (todo.match(/combo/gi) ?? []).length;
  };

  // Ficha del producto que participa del combo.
  await page.goto(`${base}/producto/${REMERA}`);
  await quieto(page, 900);
  const plantilla = await montada(page);
  await mira('ficha');
  await anotar('ficha');

  // Carrito lateral: se suma la remera (el short ya estaba) y se abre solo.
  await (await visible(page.getByRole('button', { name: tpl.agregar }))).click();
  await page.waitForTimeout(900);
  await mira('carrito lateral', { guardar: false });
  await anotar('carrito lateral');
  const guardado = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), K_CART);

  // Página del carrito.
  await page.goto(`${base}/carrito`);
  await quieto(page, 800);
  await mira('carrito');
  await anotar('carrito');
  const modulosCompra = [...modulos];

  // Página del combo.
  let paginaCombo = null;
  if (conPaginaCombo) {
    await page.goto(`${base}/combo/remera-short`);
    await quieto(page, 900);
    paginaCombo = {
      h1: await texto(page.locator('h1')),
      armado: await page.locator('[data-combo-picker], [data-combo-slot], [data-combo-total]').count(),
      botones: (await aLaVista(page.getByRole('button', { name: /sumar el combo|elegí cada prenda/i }))).length,
    };
  }
  modulos.length = 0;

  // Checkout hasta el pedido.
  await page.goto(`${base}/checkout`);
  await quieto(page, 900);
  await completarCheckout(page);
  await mira('checkout');
  await anotar('checkout');
  await confirmar(page);
  for (let i = 0; i < 50 && pedidos.length === 0; i++) await page.waitForTimeout(200);
  await page.waitForURL(/checkout\/success/, { timeout: 8000 }).catch(() => {});
  const confirmado = page.url().includes('/checkout/success');
  const modulosCheckout = [...modulos];
  await ctx.close();
  return {
    plantilla, piezas, textos, menciones, guardado, paginaCombo, confirmado, errores,
    modulosCompra, modulosCheckout, escrituras: log.escrituras, n: pedidos.length,
    crudoPedido: pedidos[0]?.p_order ?? null, cuerpo: normal(pedidos[0] ?? null, base),
  };
}

const sinCombo = (p) => {
  const items = p?.items ?? [];
  const campos = items.flatMap((l) => Object.keys(l).filter((k) => /^combo/.test(k)));
  const suma = items.reduce((s, l) => s + l.price * l.quantity, 0);
  const pb = p?.price_breakdown ?? {};
  return {
    ok: items.length === 2 && campos.length === 0 && !('combos' in pb) && suma === TOTAL_LLENO && p?.total === TOTAL_LLENO && (pb.promo_discount ?? 0) === 0 && !/combo/i.test(JSON.stringify(p ?? {})),
    detalle: `${items.map((l) => `${l.name} ×${l.quantity} $${l.price}`).join(' · ')} · total ${p?.total} · promo ${pb.promo_discount} · campos de combo: ${campos.join(', ') || 'ninguno'}${'combos' in pb ? ' · price_breakdown.combos presente' : ''}`,
  };
};

try {
  for (const [idTpl, tpl] of Object.entries(PLANTILLAS)) {
    const casos = ESCENARIOS.filter((e) => (idTpl === 'classic' || EN_PLANTILLAS.test(e.id)) && (!SOLO || SOLO.test(`${idTpl}-${e.id}`)));
    const conControl = !SOLO || SOLO.test(`${idTpl}-control`);
    if (casos.length === 0 && !conControl) continue;

    // Referencia: el código de main con el mismo carrito y la misma plantilla, sin combos.
    const ref = await recorrer(BASE_REF, { d: { combos: [] }, tpl, conPaginaCombo: false });
    const mismaPlantilla = ref.plantilla === idTpl;
    check(`[${idTpl}] referencia (main): llega un pedido a precio lleno`, ref.n === 1 && ref.errores.length === 0 && ref.crudoPedido?.total === TOTAL_LLENO, `${ref.n} pedido(s) · total ${ref.crudoPedido?.total} · plantilla montada en main: ${ref.plantilla}`);

    // Control: con el combo vigente, el mismo recorrido SÍ muestra y cobra el combo.
    if (conControl) {
      const con = await recorrer(BASE, { d: {}, tpl });
      const lineasCombo = (con.crudoPedido?.items ?? []).filter((l) => 'combo_id' in l).length;
      check(`[${idTpl}] control, combo vigente: la plantilla montada es la pedida`, con.plantilla === idTpl, con.plantilla);
      check(`[${idTpl}] control, combo vigente: hay piezas de combo en ficha, carrito y checkout`, con.piezas.ficha > 0 && con.piezas['carrito lateral'] > 0 && con.piezas.carrito > 0 && con.piezas.checkout > 0, JSON.stringify(con.piezas));
      check(`[${idTpl}] control, combo vigente: /combo/<slug> deja armar el combo`, (con.paginaCombo?.armado ?? 0) > 0, `${con.paginaCombo?.h1} · ${con.paginaCombo?.armado} piezas`);
      check(`[${idTpl}] control, combo vigente: el pedido declara el combo y cobra $1.500 menos`, con.n === 1 && lineasCombo === 2 && con.crudoPedido?.total === TOTAL_LLENO - 1500, `${lineasCombo} líneas de combo · total ${con.crudoPedido?.total}`);
      check(`[${idTpl}] control, combo vigente: el motor se descarga`, con.modulosCompra.some((m) => MOTOR.test(m)), [...new Set(con.modulosCompra)].join(', '));
    }

    for (const e of casos) {
      const tag = `[${idTpl} · ${e.id}]`;
      const r = await recorrer(BASE, { d: e.d, tpl, crudo: e.crudo, falla: e.falla, cortarMotor: e.cortarMotor, conPaginaCombo: !e.cortarMotor });
      check(`${tag} la plantilla montada es la pedida`, r.plantilla === idTpl, r.plantilla);
      // a. nada de combos a la vista
      const totalPiezas = Object.values(r.piezas).reduce((s, n) => s + n, 0);
      check(`${tag} a. ninguna pieza de combo en ficha, carrito lateral, carrito ni checkout`, totalPiezas === 0, JSON.stringify(r.piezas));
      const totalMenciones = Object.values(r.menciones).reduce((s, n) => s + n, 0);
      check(`${tag} a. la palabra «combo» no aparece en ninguna pantalla`, totalMenciones === 0, JSON.stringify(r.menciones));
      check(`${tag} a. el carrito guarda las dos prendas a su precio, sin datos de combo`, r.guardado.length === 2 && r.guardado.every((i) => !('combo' in i)) && r.guardado.find((i) => i.variant_id === V_REMERA)?.unit_price === 20000 && r.guardado.find((i) => i.variant_id === V_SHORT_AZUL_M)?.unit_price === 15000, r.guardado.map((i) => `${i.name} ×${i.qty} $${i.unit_price}`).join(' · '));
      // b. página del combo
      if (e.cortarMotor) {
        console.log(`NOTA  ${tag} b. /combo/<slug> no se visita: la página trae el motor en su propio código y acá su descarga está cortada`);
      } else {
        check(`${tag} b. /combo/<slug>: «ya no está disponible», sin selector ni botón para sumar`, /ya no está disponible/i.test(r.paginaCombo.h1) && r.paginaCombo.armado === 0 && r.paginaCombo.botones === 0, `«${r.paginaCombo.h1}» · ${r.paginaCombo.armado} piezas · ${r.paginaCombo.botones} botones`);
      }
      // c. motor
      const pesados = [...new Set([...r.modulosCompra, ...r.modulosCheckout])];
      if (e.motorBaja) {
        const extra = pesados.filter((m) => !MOTOR.test(m) && !/comboTexts/.test(m));
        check(`${tag} c. la consulta trae una fila: baja el motor, pero ni el selector ni la lista de sugerencias`, extra.length === 0, `descargado: ${pesados.join(', ') || 'nada'}`);
      } else if (e.cortarMotor) {
        check(`${tag} c. el motor se pide y no llega: la tienda sigue sin combos y sin errores`, r.modulosCompra.some((m) => MOTOR.test(m)) && r.errores.length === 0, `pedido: ${pesados.join(', ') || 'nada'}`);
      } else {
        check(`${tag} c. no se descarga el motor, el selector ni la lista en el recorrido de compra`, pesados.length === 0, pesados.join(', ') || '0 pedidos');
      }
      // d. igual a main
      const igual = JSON.stringify(r.cuerpo) === JSON.stringify(ref.cuerpo);
      let detalle = `total ${r.crudoPedido?.total}`;
      if (!igual) {
        const a = r.cuerpo?.p_order ?? {};
        const b = ref.cuerpo?.p_order ?? {};
        detalle = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k}: ${JSON.stringify(a[k])?.slice(0, 240)} ≠ ${JSON.stringify(b[k])?.slice(0, 240)}`).join(' || ');
      }
      check(`${tag} d. el pedido es idéntico, campo por campo, al del código de main`, r.n === 1 && r.confirmado && igual, detalle);
      if (mismaPlantilla) {
        const distintas = ['ficha', 'carrito', 'checkout'].filter((k) => r.textos[k] !== ref.textos[k]);
        check(`${tag} d. ficha, carrito y checkout muestran el mismo texto que main`, distintas.length === 0, distintas.length ? distintas.map((k) => `${k}: «${r.textos[k].slice(0, 160)}» ≠ «${ref.textos[k].slice(0, 160)}»`).join(' || ') : `${['ficha', 'carrito', 'checkout'].map((k) => `${k} ${r.textos[k].length}`).join(' · ')} caracteres`);
      } else {
        console.log(`NOTA  ${tag} d. el servidor de referencia montó «${ref.plantilla}»: los textos no se comparan (el pedido sí)`);
      }
      // e. servidor
      const s = sinCombo(r.crudoPedido);
      check(`${tag} e. el pedido no declara combos y cobra precio lleno (el control del servidor ni se ejecuta)`, s.ok, s.detalle);
      check(`${tag} sin errores de página ni escrituras a tablas`, r.errores.length === 0 && r.escrituras.length === 0, `${r.errores.join(' | ').slice(0, 200)} ${r.escrituras.join(', ')}`.trim());
    }
  }

  // ── Pestaña vieja: el comercio pausa el combo con el checkout abierto ────────
  if (!SOLO || SOLO.test('pestana-vieja')) {
    const tag = '[classic · pestaña vieja]';
    const directo = async (base, d, alConfirmar) => {
      const pedidos = [];
      const rechazos = [];
      const estado = { pausado: false };
      const ctx = await browser.newContext(VIEWPORTS.escritorio);
      const data = datos({
        ...d,
        rpc: {
          // Como el trigger real: un pedido que declara un combo que ya no está vigente no entra.
          create_catalog_order_dedup: (body) => {
            const declara = (body?.p_order?.items ?? []).some((l) => l.combo_id);
            if (estado.pausado && declara) {
              rechazos.push(body);
              return { status: 400, error: { code: 'P0001', message: 'PC_COMBO_INVALIDO', details: 'PC_COMBO_NO_VIGENTE', hint: 'El combo del carrito cambió o ya no está disponible. Actualizá el carrito.' } };
            }
            pedidos.push(body);
            return ORDER_ID;
          },
        },
      });
      await installMock(ctx, data, { base });
      await ctx.addInitScript(
        ([k, cart]) => {
          if (sessionStorage.getItem('sembrado')) return;
          sessionStorage.setItem('sembrado', '1');
          localStorage.setItem(k, cart);
        },
        [K_CART, JSON.stringify([linea.remera(1), linea.short(1)])],
      );
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', (e) => errores.push(e.message));
      await page.goto(`${base}/checkout`);
      await quieto(page, 900);
      await completarCheckout(page);
      const fuera = alConfirmar ? await alConfirmar({ page, data, estado, pedidos, rechazos }) : {};
      await confirmar(page);
      for (let i = 0; i < 50 && pedidos.length === 0; i++) await page.waitForTimeout(200);
      await ctx.close();
      return { ...fuera, pedidos, rechazos, errores, cuerpo: normal(pedidos[0] ?? null, base) };
    };

    const ref = await directo(BASE_REF, { combos: [] });
    check(`${tag} referencia (main): llega un pedido a precio lleno`, ref.pedidos.length === 1 && ref.pedidos[0]?.p_order?.total === TOTAL_LLENO, `total ${ref.pedidos[0]?.p_order?.total}`);

    const r = await directo(BASE, {}, async ({ page, data, estado, pedidos, rechazos }) => {
      const antes = await texto(await visible(page.locator('[data-combo-savings]')));
      // El comercio pausa el combo: la base deja de devolverlo y el servidor lo rechaza.
      data.tablas.ecommerce_combos = [combo({ is_active: false })];
      estado.pausado = true;
      await confirmar(page);
      for (let i = 0; i < 40 && rechazos.length === 0; i++) await page.waitForTimeout(200);
      await quieto(page, 900);
      const aviso = await page.getByText(/El combo de tu carrito cambió/i).count();
      const piezas = await page.locator(PIEZAS).count();
      const form = await page.evaluate(() => ({ n: document.querySelector('input[name="name"]')?.value, t: document.querySelector('input[name="tel"]')?.value, e: document.querySelector('input[name="email"]')?.value }));
      return { antes, aviso, piezas, form, creadosAlRechazar: pedidos.length, enCheckout: page.url().endsWith('/checkout'), resumen: await principal(page) };
    });
    check(`${tag} antes de pausar: el checkout muestra el combo aplicado`, /Combos\s*-\$\s?1\.500/.test(r.antes), r.antes);
    check(`${tag} el servidor rechaza el pedido con el combo pausado: no se crea nada`, r.rechazos.length === 1 && r.creadosAlRechazar === 0, `${r.rechazos.length} rechazo(s) · ${r.creadosAlRechazar} pedido(s) creados`);
    check(`${tag} aviso al cliente, sin salir del checkout ni perder los datos`, r.aviso >= 1 && r.enCheckout && r.form.n === 'Ana Prueba' && r.form.t === '3415550000' && r.form.e === 'ana@example.com', `aviso ${r.aviso} · ${JSON.stringify(r.form)}`);
    check(`${tag} la tienda vuelve a leer y el combo desaparece del checkout`, r.piezas === 0 && !/combos\s*-\$/i.test(r.resumen), `${r.piezas} piezas`);
    const s = sinCombo(r.pedidos[0]?.p_order);
    check(`${tag} el segundo intento sale sin combo y a precio lleno`, r.pedidos.length === 1 && s.ok, s.detalle);
    check(`${tag} y ese pedido es idéntico al del código de main`, JSON.stringify(r.cuerpo) === JSON.stringify(ref.cuerpo), `total ${r.pedidos[0]?.p_order?.total}`);
    check(`${tag} sin errores de página`, r.errores.length === 0, r.errores.join(' | ').slice(0, 200));
  }
} catch (e) {
  // Sin esto, un error a mitad de camino terminaba en «N/N OK» con salida 0 (cerrar() sale con el resultado).
  check('el arnés corre todos los casos sin errores', false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await cerrar(browser);
}
