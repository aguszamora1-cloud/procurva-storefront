/**
 * Prueba de navegador sobre el checkout real de un catálogo local sintético.
 * CHECKOUT_URL: origen loopback. QA_CART: JSON de líneas de un carrito de ensayo.
 * No carga sesiones existentes, no envía formularios ni acepta tráfico externo.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { CHECKOUT_URL, PW_DEPS, QA_CART } = process.env;
const root = new URL(CHECKOUT_URL);
assert.equal(root.hostname, '127.0.0.1');
assert.equal(root.protocol, 'http:');
const cart = JSON.parse(readFileSync(QA_CART, 'utf8'));
assert.ok(Array.isArray(cart) && cart.length);
cart[0].name = 'Pantalón de lino con pinzas y bolsillos laterales · Serie de verano';
const require = createRequire(import.meta.url);
const { chromium } = require(PW_DEPS ? resolve(PW_DEPS, 'playwright') : 'playwright');
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    const read = ['GET', 'HEAD'].includes(req.method()) ||
      (req.method() === 'POST' && /^\/rest\/v1\/rpc\/(get_[a-z_]+|leg_datos_tienda|leg_consent_config|catalog_cart_stock_shortfalls|storefront_design_enabled)$/.test(url.pathname));
    return url.origin === root.origin && read ? route.continue() : route.abort();
  });
  await context.addInitScript(rows => localStorage.setItem('procurva_storefront_cart_v1', JSON.stringify(rows)), cart);
  const page = await context.newPage();
  await page.goto(new URL('/checkout', root).href, { timeout: 90000 });
  await page.getByText(cart[0].name, { exact: true }).filter({ visible: true }).first().waitFor();
  await page.locator('input[autocomplete="tel"]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  const methods = page.locator('input[name="metodo-pago"]');
  const count = await methods.count();
  for (let i = 0; i < Math.max(count, 1); i++) {
    if (count) {
      await methods.nth(i).evaluate(input => input.click());
      assert.ok(await methods.nth(i).isChecked());
    }
    for (const width of [320, 375, 390, 414, 768, 1024, 1366]) {
      await page.setViewportSize({ width, height: 850 });
      const metrics = await page.evaluate(async () => {
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const tel = document.querySelector('input[autocomplete="tel"]');
        const summary = [...document.querySelectorAll('aside')].find(a => a.querySelector('.truncate') && a.offsetWidth);
        const inside = el => el && el.getBoundingClientRect().left >= -1 && el.getBoundingClientRect().right <= innerWidth + 1;
        return [document.documentElement.scrollWidth - innerWidth, inside(tel), inside(summary)];
      });
      assert.deepEqual(metrics, [0, true, true], 'Checkout fuera de pantalla a ' + width + ' px');
    }
  }
  console.log('OK · siete anchos · medios de pago seleccionables', count);
} finally {
  await browser.close();
}
