#!/usr/bin/env node
/**
 * COMBOS de productos en TODAS las plantillas, en escritorio y celular, con
 * Supabase simulado (sin red real).
 *
 *   # vite local con las plantillas habilitadas (desde la raíz del repo):
 *   VITE_TEMPLATE_APPS=1 VITE_SUPABASE_URL=http://supabase.mock.test VITE_SUPABASE_ANON_KEY=mock VITE_DEV_SLUG=prueba \
 *     npx vite --host 127.0.0.1 --port 5253 --strictPort
 *   # pruebas (PW_DIR=<carpeta con node_modules/playwright>; SOLO=<regex> para una parte):
 *   BASE=http://127.0.0.1:5253 OUT=<carpeta de capturas> node e2e/combos/plantillas.mjs
 *
 * Classic, Atelier, Distrito y Momentum se montan por el camino REAL (la tienda
 * tiene la plantilla guardada en `settings.template`), así que el pedido sale de
 * verdad hacia el Supabase simulado. Atelier 2 sólo existe en la vista previa de
 * desarrollo (?pc_dev_tpl=atelier&pc_dev_atelier=2), que corta toda escritura a
 * propósito: ahí se comprueba el pedido que el checkout ARMA y manda, capturado
 * antes de la guarda, y que la guarda lo corta (no se crea nada).
 *
 * En cada plantilla y pantalla:
 *  F  ficha: el combo como opción de «Elegí cómo comprar» que abre su panel, táctil y sin desbordes;
 *  D  carrito lateral: sugerencia, selector de color y talle con stock real (el
 *     talle sin stock no se puede elegir), descuento aplicado solo;
 *  K  página del carrito: «Combo: …» por línea y «Combos −$X»; 2 remeras + 1 short
 *     = un combo y una remera a su precio; 2 + 2 = dos combos; dos remeras no; al
 *     quitar el short el descuento se va solo;
 *  G  /combo/<slug>: se arma eligiendo producto, color y talle y se suma entero;
 *  P  checkout hasta el pedido: contrato por línea (combo_id, combo_group,
 *     combo_sets [{s,q}] con Σq = quantity, price, price_card, price_original).
 * En todas las pantallas: sin emojis y sin desborde a lo ancho.
 */
import path from 'node:path';
import {
  chromium, SOLO, outDir, installMock, VIEWPORTS, K_CART, ORDER_ID, COMBO_ID, REMERA, V_REMERA, V_ESTAMPADA, V_SHORT_AZUL_M, V_SHORT_ROJO_L,
  combo, linea, datos, check, cerrar, quieto, texto, visible, aLaVista, elegir, completarCheckout, confirmar, sinEmojis, sinDesborde, contrato, desgloseCierra,
} from './comun.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:5253';
const OUT = outDir('combos-plantillas');

/** Cómo se monta cada plantilla y cómo se llaman sus botones. */
const PLANTILLAS = {
  classic: { s: {}, agregar: /agregar al carrito/i, quitar: () => 'Eliminar', sumar: () => 'Sumar' },
  atelier: { s: { template: { id: 'atelier', version: 1 } }, agregar: /agregar a la bolsa/i },
  atelier2: { s: {}, q: '?pc_dev_tpl=atelier&pc_dev_atelier=2', agregar: /agregar a la bolsa/i, vistaPrevia: true },
  distrito: { s: { template: { id: 'distrito', version: 1 } }, agregar: /agregar al carrito/i },
  momentum: { s: { template: { id: 'momentum', version: 1 } }, agregar: /agregar al carrito/i },
};
const quitarDe = (tpl, nombre) => (tpl.quitar ? tpl.quitar(nombre) : `Quitar ${nombre}`);

const browser = await chromium.launch();
try {
  for (const [id, tpl] of Object.entries(PLANTILLAS)) {
    for (const [vista, opts] of Object.entries(VIEWPORTS)) {
      if (SOLO && !SOLO.test(`${id}-${vista}`)) continue;
      const tag = `[${id} · ${vista}]`;
      const shot = (n) => path.join(OUT, `${id}-${vista}-${n}.png`);
      const pedidos = [];
      const ctx = await browser.newContext(opts);
      const log = await installMock(ctx, datos({ s: tpl.s, rpc: { create_catalog_order_dedup: (body) => (pedidos.push(body?.p_order), ORDER_ID) } }), { base: BASE });
      if (tpl.vistaPrevia) {
        // La vista previa corta el pedido antes de salir: se anota lo que el checkout manda.
        await ctx.addInitScript(() => {
          let actual = window.fetch;
          window.__pedidos = [];
          Object.defineProperty(window, 'fetch', {
            configurable: true,
            get: () => actual,
            set: (fn) => {
              actual = (input, init) => {
                try {
                  const url = typeof input === 'string' ? input : (input?.url ?? String(input));
                  if (/rpc\/create_catalog_order_dedup/.test(url) && init?.body) window.__pedidos.push(JSON.parse(init.body).p_order);
                } catch { /* sólo se anota */ }
                return fn(input, init);
              };
            },
          });
        });
      }
      const page = await ctx.newPage();
      const errores = [];
      page.on('pageerror', (err) => errores.push(err.message));
      const revisar = async (donde) => {
        const e = await sinEmojis(page);
        const d = await sinDesborde(page);
        check(`${tag} ${donde}: sin emojis y sin desborde`, e.ok && d.ok, `${e.detalle} ${d.detalle}`.trim());
      };
      const ponerCarrito = async (lineas) => {
        await page.evaluate(([k, val]) => localStorage.setItem(k, val), [K_CART, JSON.stringify(lineas)]);
        await page.goto(`${BASE}/carrito`);
        await quieto(page, 700);
      };

      // ── F · ficha ───────────────────────────────────────────────────────────
      await page.goto(`${BASE}/producto/${REMERA}${tpl.q ?? ''}`);
      await quieto(page, 900);
      const montada = await page.evaluate(() => (document.querySelector('.at-shell, [class^="at-"]') ? 'atelier' : document.querySelector('[class^="a2-"]') ? 'atelier2' : document.querySelector('[class^="di-"]') ? 'distrito' : document.querySelector('[class^="mo-"]') ? 'momentum' : 'classic'));
      check(`${tag} la plantilla montada es la pedida`, montada === id, montada);
      const cartel = await visible(page.locator('[data-combo-hint="remera-short"]'));
      const cartelTxt = await texto(cartel);
      check(`${tag} F el combo es una opción de «Elegí cómo comprar»`, (await cartel.evaluate((el) => !!el.closest('[data-purchase-options]')).catch(() => false)) && /short/i.test(cartelTxt) && /\$\s?30\.000/.test(cartelTxt), cartelTxt);
      check(`${tag} F la opción abre el panel del combo (no enlaza)`, (await cartel.getAttribute('aria-haspopup').catch(() => '')) === 'dialog' && (await cartel.getAttribute('href').catch(() => null)) === null);
      const cb = await cartel.boundingBox().catch(() => null);
      check(`${tag} F cartel táctil (≥ 44 px) y dentro de la pantalla`, (cb?.height ?? 0) >= 44 && (cb?.x ?? -1) >= 0 && (cb?.x ?? 0) + (cb?.width ?? 9999) <= opts.viewport.width + 1, cb ? `${Math.round(cb.height)} px · ${Math.round(cb.x)}..${Math.round(cb.x + cb.width)}` : 'sin cartel');
      await cartel.scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(250);
      await revisar('F ficha');
      await page.screenshot({ path: shot('1-ficha') });

      // ── D · carrito lateral ─────────────────────────────────────────────────
      await (await visible(page.getByRole('button', { name: tpl.agregar }))).click();
      const sug = page.locator('[role="dialog"] [data-combo-suggestion="remera-short"]');
      await sug.first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
      const cajon = page.locator('[role="dialog"]').filter({ has: page.locator('[data-combo-suggestion], [data-combo-note]') }).first();
      const sugTxt = await texto(sug);
      check(`${tag} D sugerencia en el carrito lateral`, /Sumá un short y pagá \$\s?30\.000 por el combo/.test(sugTxt), sugTxt);
      check(`${tag} D sin descuento todavía`, (await cajon.locator('[data-combo-savings]').count()) === 0 && (await cajon.locator('[data-combo-note]').count()) === 0);
      await sug.first().scrollIntoViewIfNeeded().catch(() => {});
      await page.screenshot({ path: shot('2-cajon-sugerencia') });
      const btnAgregar = sug.getByRole('button', { name: 'Agregar' });
      const bb = await btnAgregar.boundingBox().catch(() => null);
      check(`${tag} D botón «Agregar» táctil (≥ 44 px)`, (bb?.height ?? 0) >= 44, `${Math.round(bb?.height ?? 0)} px`);
      await btnAgregar.click();
      // El panel del combo se abre encima del carrito lateral (en portal).
      const panel = page.locator('[data-combo-sheet] [role="dialog"]');
      const picker = panel.locator('[data-combo-picker]');
      await picker.locator('[data-combo-card]').first().waitFor({ timeout: 10000 }).catch(() => {});
      const sumarPanel = panel.locator('footer button');
      check(`${tag} D sin color no se puede sumar`, (await sumarPanel.isDisabled().catch(() => false)) && /Elegí/i.test(await texto(sumarPanel)), await texto(sumarPanel));
      await elegir(panel, { color: 'Azul' });
      const talles = picker.getByRole('group', { name: 'Talle' });
      check(`${tag} D el talle sin stock (Azul L) no se puede elegir`, await talles.getByRole('button', { name: 'L', exact: true }).isDisabled().catch(() => false));
      check(`${tag} D el único talle con stock queda elegido`, (await talles.getByRole('button', { name: 'M', exact: true }).getAttribute('aria-pressed').catch(() => '')) === 'true');
      const chips = await picker.locator('[role="group"] button').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
      // El color se elige con la tarjeta de ese color: en el bloque quedan los talles.
      check(`${tag} D talles táctiles (≥ 44 px)`, chips.length >= 2 && chips.every((h) => h >= 44), chips.join(', '));
      await picker.scrollIntoViewIfNeeded().catch(() => {});
      await revisar('D selector');
      // Con las transiciones de color ya terminadas: el talle elegido y el botón de
      // sumar se tienen que leer (contraste texto/fondo ≥ 4,5) y distinguirse del resto.
      await page.waitForTimeout(450);
      const tonos = await panel.evaluate((el) => {
        const lum = (c) => {
          const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => {
            const s = Number(v) / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
        const de = (b) => {
          const st = getComputedStyle(b);
          return { fondo: st.backgroundColor, texto: st.color, borde: st.borderTopStyle, contraste: Math.round(ratio(st.backgroundColor.includes('0, 0, 0, 0') ? 'rgb(255,255,255)' : st.backgroundColor, st.color) * 10) / 10 };
        };
        const elegido = el.querySelector('[role="group"] button[aria-pressed="true"]');
        const libre = el.querySelector('[role="group"] button[aria-pressed="false"]:not(:disabled)');
        const sumar = Array.from(el.querySelectorAll('button')).find((b) => /Sumar al carrito/.test(b.innerText));
        return { elegido: elegido && de(elegido), libre: libre && de(libre), sumar: sumar && de(sumar) };
      });
      check(
        `${tag} D el talle elegido y «Sumar al carrito» se leen y se distinguen (contraste ≥ 4,5, bordes dibujados)`,
        !!tonos.elegido && !!tonos.sumar && tonos.elegido.contraste >= 4.5 && tonos.sumar.contraste >= 4.5 && tonos.elegido.fondo !== tonos.libre?.fondo && tonos.elegido.borde === 'solid' &&
          // Lo elegido es un bloque de color, no un gris casi blanco que parece apagado.
          !/^rgb\((2[2-5]\d), (2[2-5]\d), (2[2-5]\d)\)$/.test(tonos.elegido.fondo),
        JSON.stringify(tonos),
      );
      await page.screenshot({ path: shot('3-cajon-selector') });
      await panel.getByRole('button', { name: 'Sumar al carrito' }).click();
      await page.waitForTimeout(600);
      check(`${tag} D se cierra el panel y el carrito sigue abierto`, (await page.locator('[data-combo-sheet]').count()) === 0 && (await cajon.isVisible().catch(() => false)));
      const notasD = await cajon.locator('[data-combo-note]').allInnerTexts();
      check(`${tag} D «Combo: Remera + short» en las dos líneas`, notasD.length === 2 && notasD.every((n) => /^Combo: Remera \+ short$/i.test(n.trim())), notasD.join(' | '));
      const ahorroD = await texto(cajon.locator('[data-combo-savings]'));
      check(`${tag} D «Combos −$1.500»`, /Combos\s*−\$\s?1\.500/i.test(ahorroD), ahorroD);
      check(`${tag} D combo completo: ya no se sugiere`, (await cajon.locator('[data-combo-suggestion]').count()) === 0);
      const carritoD = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), K_CART);
      check(`${tag} D el carrito guarda variantes reales, sin precios de combo`, carritoD.length === 2 && carritoD.some((i) => i.variant_id === V_SHORT_AZUL_M && i.unit_price === 15000) && carritoD.every((i) => !('combo' in i)), carritoD.map((i) => `${i.name} ${i.color}/${i.size} ×${i.qty} $${i.unit_price}`).join(' · '));
      await revisar('D aplicado');
      await page.screenshot({ path: shot('4-cajon-aplicado') });

      // ── K · página del carrito y reglas ─────────────────────────────────────
      await page.goto(`${BASE}/carrito`);
      await quieto(page, 800);
      const notasK = await aLaVista(page.locator('[data-combo-note]'));
      const ahorroK = await texto(await visible(page.locator('[data-combo-savings]')));
      check(`${tag} K página del carrito: nota en las dos líneas y «Combos −$1.500»`, notasK.length === 2 && /Combos\s*−\$\s?1\.500/i.test(ahorroK), `${notasK.join(' | ')} · ${ahorroK}`);
      await revisar('K carrito');
      await page.screenshot({ path: shot('5-carrito'), fullPage: true });
      // 2 remeras + 1 short: sumando una remera con el botón de la fila.
      await (await visible(page.getByRole('button', { name: tpl.sumar ? tpl.sumar() : 'Sumar una unidad de Remera lisa', exact: true }))).click();
      await page.waitForTimeout(500);
      const filas = (await aLaVista(page.locator('[data-combo-note]'))).length;
      const ahorro21 = await texto(await visible(page.locator('[data-combo-savings]')));
      const guardado21 = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), K_CART);
      check(`${tag} K 2 remeras + 1 short = un combo y una remera a su precio`, filas === 2 && /Combos\s*−\$\s?1\.500/i.test(ahorro21) && guardado21.find((i) => i.variant_id === V_REMERA)?.qty === 2, `${filas} notas · ${ahorro21}`);
      await page.screenshot({ path: shot('6-carrito-2-1'), fullPage: true });
      // Al quitar el short el descuento se va solo y vuelve la sugerencia.
      await (await visible(page.getByRole('button', { name: quitarDe(tpl, 'Short deportivo') }).nth(tpl.quitar ? 1 : 0))).click();
      await page.waitForTimeout(500);
      const sinShort = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), K_CART);
      check(
        `${tag} K al quitar el short el descuento se va y la sugerencia vuelve (dos remeras no son combo)`,
        sinShort.length === 1 && sinShort[0].variant_id === V_REMERA && (await aLaVista(page.locator('[data-combo-savings]'))).length === 0 && (await aLaVista(page.locator('[data-combo-note]'))).length === 0 && (await aLaVista(page.locator('[data-combo-suggestion]'))).length === 1,
        sinShort.map((i) => `${i.name} ×${i.qty}`).join(' · '),
      );
      // 2 + 2 = dos combos.
      await ponerCarrito([linea.remera(2), linea.short(2)]);
      const ahorro22 = await texto(await visible(page.locator('[data-combo-savings]')));
      check(`${tag} K 2 + 2 = dos combos`, /Combos\s*−\$\s?3\.000/i.test(ahorro22) && (await aLaVista(page.locator('[data-combo-suggestion]'))).length === 0 && (await aLaVista(page.locator('[data-combo-note]'))).length === 2, ahorro22);
      await revisar('K 2+2');
      await page.screenshot({ path: shot('7-carrito-2-2'), fullPage: true });

      // ── G · página del combo ────────────────────────────────────────────────
      await ponerCarrito([linea.remera(2)]);
      await page.goto(`${BASE}/combo/remera-short`);
      await quieto(page, 800);
      const h1 = await texto(page.locator('h1'));
      check(`${tag} G título de la página del combo`, /^Remera \+ short por \$\s?30\.000$/i.test(h1), h1);
      // Un solo botón a la vista: el del resumen (escritorio) o el de la barra fija (celular).
      const cta = page.locator('[data-combo-cta]:visible');
      check(`${tag} G no se suma hasta elegir cada prenda`, (await cta.count()) === 1 && (await cta.isDisabled().catch(() => false)) && /Elegí/i.test(await texto(cta)), await texto(cta));
      await revisar('G combo sin elegir');
      await page.screenshot({ path: shot('8-combo'), fullPage: true });
      await elegir(page.locator('[data-combo-slot="g1#0"]'), { producto: 'Remera estampada' });
      const slotShort = page.locator('[data-combo-slot="g2#0"]');
      await elegir(slotShort, { color: 'Rojo' });
      await elegir(slotShort, { size: 'L' });
      await page.waitForTimeout(400);
      // Precio original (remera estampada + short Rojo L, sin combo), final y ahorro real.
      const total = await texto(page.locator('[data-combo-total]:visible'));
      check(`${tag} G total del combo con precio original y ahorro`, /\$\s?33\.300\s?\$\s?30\.000\s?Con transferencia o efectivo\s?Ahorrás \$\s?3\.300/i.test(total), total);
      await revisar('G combo elegido');
      await page.screenshot({ path: shot('9-combo-elegido'), fullPage: true });
      await page.getByRole('button', { name: 'Sumar el combo al carrito' }).click();
      await page.waitForTimeout(700);
      const carritoG = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), K_CART);
      check(
        `${tag} G el combo entra entero al carrito, con las variantes elegidas`,
        carritoG.length === 3 && carritoG.find((i) => i.variant_id === V_REMERA)?.qty === 2 && carritoG.find((i) => i.variant_id === V_ESTAMPADA)?.qty === 1 && carritoG.find((i) => i.variant_id === V_SHORT_ROJO_L)?.qty === 1 && carritoG.every((i) => !('combo' in i)),
        carritoG.map((i) => `${i.name} ${i.color}/${i.size} ×${i.qty}`).join(' · '),
      );
      // El Rojo L tenía una sola unidad: ya no se puede volver a elegir.
      const slot2 = page.locator('[data-combo-slot="g2#0"]');
      await elegir(slot2, { color: 'Rojo' }).catch(() => {});
      check(`${tag} G el talle que quedó sin stock (Rojo L, tomado por el carrito) ya no se puede elegir`, await slot2.getByRole('group', { name: 'Talle' }).getByRole('button', { name: 'L', exact: true }).isDisabled().catch(async () => (await slot2.getByRole('group', { name: 'Talle' }).count()) === 0));

      // ── P · checkout hasta el pedido ────────────────────────────────────────
      await page.goto(`${BASE}/checkout`);
      await quieto(page, 900);
      await completarCheckout(page);
      const resumen = await texto(await visible(page.locator('[data-combo-savings]')));
      // Juego elegido en tarjeta: la estampada ($22.000) + el short ($15.000) → $30.000. De contado, $33.300 → $30.000.
      check(`${tag} P resumen del checkout con «Combos -$3.300»`, /Combos\s*-\$\s?3\.300/.test(resumen), resumen);
      const notasP = await aLaVista(page.locator('[data-combo-note]'));
      check(`${tag} P el resumen nombra el combo en sus dos líneas`, notasP.length === 2 && notasP.every((n) => /Combo: Remera \+ short/.test(n)), notasP.join(' | '));
      await revisar('P checkout');
      await page.screenshot({ path: shot('10-checkout'), fullPage: true });
      await confirmar(page);
      if (tpl.vistaPrevia) {
        await page.waitForFunction(() => (window.__pedidos ?? []).length > 0, null, { timeout: 10000 }).catch(() => {});
        pedidos.push(...(await page.evaluate(() => window.__pedidos ?? [])));
        check(`${tag} P la vista previa corta el pedido: no se crea nada`, !page.url().includes('/checkout/success') && !log.desconocidas.has('rpc create_catalog_order_dedup') && pedidos.length === 1, `${pedidos.length} pedido(s) armados`);
      } else {
        await page.waitForURL(/checkout\/success/, { timeout: 15000 }).catch(() => {});
        check(`${tag} P el pedido se confirma`, page.url().includes('/checkout/success') && pedidos.length === 1, `${page.url()} · ${pedidos.length} pedido(s)`);
        await quieto(page, 400);
        await revisar('P pedido confirmado');
        await page.screenshot({ path: shot('11-pedido') });
      }
      const p = pedidos[0] ?? {};
      const c = contrato(p, { unidades: { [V_REMERA]: 2, [V_ESTAMPADA]: 1, [V_SHORT_ROJO_L]: 1 } });
      check(`${tag} P contrato por línea: combo_id, combo_group, combo_sets (Σq = quantity), price, price_card, price_original`, c.ok && c.deCombo.length === 2 && c.juegos.size === 1, c.detalle);
      check(`${tag} P el juego cobra $30.000 y las dos remeras lisas van a su precio de contado`, c.deCombo.reduce((s, l) => s + l.price * l.quantity, 0) === 30000 && c.comunes.length === 1 && c.comunes[0].variant_id === V_REMERA && c.comunes[0].quantity === 2 && c.comunes[0].price === 18000 && p.total === 66000, `total ${p.total}`);
      const d = desgloseCierra(p);
      check(`${tag} P el desglose cierra y trae el combo`, d.ok && JSON.stringify(p.price_breakdown?.combos) === JSON.stringify([{ combo_id: COMBO_ID, name: combo().name, sets: 1, discount: 3300 }]), d.detalle);
      check(`${tag} P medio de pago del pedido`, p.payment_method === 'Transferencia', p.payment_method);
      check(`${tag} sin errores de página`, errores.length === 0, errores.join(' | ').slice(0, 300));
      check(`${tag} sin escrituras a tablas`, log.escrituras.length === 0, log.escrituras.join(', '));
      await ctx.close();
    }
  }
} catch (e) {
  // Sin esto, un error a mitad de camino terminaba en «N/N OK» con salida 0 (cerrar() sale con el resultado).
  check('el arnés corre todos los casos sin errores', false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await cerrar(browser, OUT);
}
