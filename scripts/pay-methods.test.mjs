/**
 * CLASSIC-FIX-01 · Bloque A: medios de pago y cuotas desde UNA regla
 * (src/lib/payMethods.ts). Corre con `npm run test:pay-methods`.
 *
 * Garantiza:
 *  1. El checkout cobra igual que antes: `storePayMethods` da la MISMA lista que
 *     el código que tenía Checkout.tsx, en las 16 combinaciones de MP, WhatsApp,
 *     cuenta bancaria y GoCuotas.
 *  2. El pie muestra sólo lo que el checkout ofrece: sin medios no hay fila, las
 *     casillas contradictorias no habilitan nada, las marcas de tarjeta exigen
 *     Mercado Pago, el efectivo dice con qué entregas se cobra y no se anuncia
 *     mientras no se sabe.
 *  3. Cuotas: sin la presunción de 3, sólo con tarjeta y número o texto guardado;
 *     la ficha, la portada (Momentum) y el checkout dicen lo mismo.
 *  4. Configuraciones viejas de clientes (normalizadas por storeConfig).
 *  5. Guardas estáticas: nadie vuelve a leer las casillas ni a inventar medios.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/pay-methods-test');
mkdirSync(CACHE_DIR, { recursive: true });
const outfile = resolve(CACHE_DIR, `entry-${process.pid}.mjs`);
await build({
  stdin: {
    contents: `export * from './src/lib/payMethods.ts';
      export { installmentsLabel } from './src/lib/utils.ts';
      export { normalizeStoreConfig } from './src/lib/storeConfig.ts';
      export { FALLBACK_SHIPPING_OPTIONS } from './src/lib/shipping.ts';`,
    resolveDir: repoRoot,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  alias: { '@': resolve(repoRoot, 'src') },
  // shipping.ts importa el cliente de Supabase: URL de mentira, nunca se llama.
  define: { 'import.meta.env': JSON.stringify({ VITE_SUPABASE_URL: 'http://127.0.0.1:9', VITE_SUPABASE_ANON_KEY: 'x' }) },
  logLevel: 'silent',
  outfile,
});
const M = await import(pathToFileURL(outfile).href);
const code = (f) => readFileSync(resolve(repoRoot, f), 'utf8');

/** La lista que armaba Checkout.tsx antes de CLASSIC-FIX-01 (copiada tal cual). */
function checkoutAntes({ mpEnabled, waEnabled, hasTransferAccount, gcEnabled }) {
  const list = [];
  if (mpEnabled || waEnabled || hasTransferAccount) list.push('transferencia');
  if (waEnabled) list.push('efectivo');
  if (mpEnabled) list.push('mp_cuenta');
  if (mpEnabled) list.push('tarjeta');
  if (gcEnabled) list.push('gocuotas');
  return list;
}
const ACCOUNT = { name: '', alias: 'tienda.alias', cbu: '', holder: '', cuit: '', details: '' };
const cfg = (o = {}) => ({ mercadopagoEnabled: false, gocuotasEnabled: false, whatsapp: '', transferAccount: null, ...o });

test('1. el checkout ofrece exactamente lo mismo que antes (16 combinaciones)', () => {
  for (let i = 0; i < 16; i++) {
    const f = { mpEnabled: !!(i & 1), waEnabled: !!(i & 2), hasTransferAccount: !!(i & 4), gcEnabled: !!(i & 8) };
    const c = cfg({
      mercadopagoEnabled: f.mpEnabled,
      whatsapp: f.waEnabled ? '5493410000000' : '',
      transferAccount: f.hasTransferAccount ? ACCOUNT : null,
      gocuotasEnabled: f.gcEnabled,
    });
    assert.deepEqual(M.storePayMethods(c), checkoutAntes(f), JSON.stringify(f));
  }
});

const opt = (kind, allowsCash) => ({ kind, allowsCash });

test('2a. efectivo según las entregas: ninguna, todas, sólo retiro, algunas', () => {
  assert.equal(M.cashScope([opt('home', false), opt('branch', false)]), 'none');
  assert.equal(M.cashScope([opt('home', true), opt('local-pickup', true)]), 'all');
  assert.equal(M.cashScope([opt('local-pickup', true), opt('home', false)]), 'pickup');
  assert.equal(M.cashScope([opt('home', true), opt('branch', false)]), 'some');
  // Tienda sin entregas cargadas: el checkout usa el envío «a coordinar», con efectivo.
  assert.equal(M.cashScope(M.FALLBACK_SHIPPING_OPTIONS), 'all');
});

test('2b. tienda sin medios de pago: el pie no pinta la fila', () => {
  assert.deepEqual(M.footerPayments(M.storePayMethods(cfg()), null, []), []);
  // Ni con casillas tildadas: las casillas no habilitan nada.
  assert.deepEqual(M.footerPayments(M.storePayMethods(cfg()), null, ['mercadopago', 'visa', 'mastercard', 'efectivo', 'transferencia']), []);
});

test('2c. cada medio por separado y combinados', () => {
  const pie = (c, cash = 'all', icons = []) => M.footerPayments(M.storePayMethods(cfg(c)), cash, icons);
  assert.deepEqual(pie({ transferAccount: ACCOUNT }), ['Transferencia']);
  assert.deepEqual(pie({ mercadopagoEnabled: true }), ['Transferencia', 'Mercado Pago', 'Tarjeta']);
  assert.deepEqual(pie({ gocuotasEnabled: true }), ['GoCuotas']);
  assert.deepEqual(pie({ whatsapp: '549341' }), ['Transferencia', 'Efectivo']);
  assert.deepEqual(pie({ mercadopagoEnabled: true, whatsapp: '549341', gocuotasEnabled: true }), [
    'Transferencia',
    'Efectivo',
    'Mercado Pago',
    'Tarjeta',
    'GoCuotas',
  ]);
});

test('2d. efectivo condicionado: nunca como universal si depende de la entrega', () => {
  const m = M.storePayMethods(cfg({ whatsapp: '549341' }));
  assert.deepEqual(M.footerPayments(m, 'pickup', []), ['Transferencia', 'Efectivo al retirar']);
  assert.deepEqual(M.footerPayments(m, 'some', []), ['Transferencia', 'Efectivo según la entrega']);
  assert.deepEqual(M.footerPayments(m, 'none', []), ['Transferencia']);
  // Mientras se leen las entregas (o si falla la lectura) no se anuncia.
  assert.deepEqual(M.footerPayments(m, null, []), ['Transferencia']);
});

test('2e. casillas contradictorias: sólo eligen entre lo disponible', () => {
  // Visa / Mastercard / MercadoPago tildados sin Mercado Pago activo.
  assert.deepEqual(M.footerPayments(M.storePayMethods(cfg({ transferAccount: ACCOUNT })), null, ['visa', 'mastercard', 'mercadopago']), ['Transferencia']);
  // Efectivo tildado sin WhatsApp.
  assert.deepEqual(M.footerPayments(M.storePayMethods(cfg({ mercadopagoEnabled: true })), 'all', ['efectivo']), ['Transferencia', 'Mercado Pago', 'Tarjeta']);
  // Con MP: las marcas tildadas reemplazan a «Tarjeta»; lo no tildado no se muestra.
  assert.deepEqual(M.footerPayments(M.storePayMethods(cfg({ mercadopagoEnabled: true })), null, ['visa', 'mastercard']), ['Visa', 'Mastercard']);
  assert.deepEqual(M.footerPayments(M.storePayMethods(cfg({ mercadopagoEnabled: true })), null, ['mercadopago', 'amex']), ['Mercado Pago', 'American Express']);
  // GoCuotas no tiene casilla: con preferencias igual se muestra.
  assert.deepEqual(M.footerPayments(M.storePayMethods(cfg({ mercadopagoEnabled: true, gocuotasEnabled: true })), null, ['visa']), ['Visa', 'GoCuotas']);
  // Ninguna marca respaldada nunca, ni con todo tildado y sin MP.
  for (const icons of [['visa'], ['amex', 'naranja'], ['visa', 'mastercard', 'amex', 'mercadopago']]) {
    const out = M.footerPayments(M.storePayMethods(cfg({ whatsapp: '549341', gocuotasEnabled: true })), 'all', icons);
    for (const marca of ['Visa', 'Mastercard', 'American Express', 'Naranja X', 'Mercado Pago', 'Tarjeta']) assert.ok(!out.includes(marca), `${marca} sin MP: ${out}`);
  }
});

const inst = (o = {}) => ({ installmentsCount: 3, installmentsExplicit: false, cardPaymentText: '', mercadopagoEnabled: true, ...o });

test('3a. cuotas: sin la presunción de 3, sólo con tarjeta y dato guardado', () => {
  assert.equal(M.installmentsOffer(inst()), null, '3 por defecto no se anuncia');
  assert.deepEqual(M.installmentsOffer(inst({ installmentsCount: 6, installmentsExplicit: true })), { count: 6, text: '' });
  assert.deepEqual(M.installmentsOffer(inst({ installmentsCount: 3, installmentsExplicit: true })), { count: 3, text: '' }, '3 guardado sí');
  assert.equal(M.installmentsOffer(inst({ installmentsCount: 6, installmentsExplicit: true, mercadopagoEnabled: false })), null, 'sin tarjeta no hay cuotas');
  assert.equal(M.installmentsOffer(inst({ installmentsCount: 0, installmentsExplicit: true, cardPaymentText: 'Hasta 6 cuotas' })), null, '0 apaga también el texto');
  assert.equal(M.installmentsOffer(inst({ installmentsCount: 1, installmentsExplicit: true })), null, '1 cuota no es financiación');
  assert.deepEqual(M.installmentsOffer(inst({ cardPaymentText: 'Hasta 6 cuotas con bancos' })), { count: 3, text: 'Hasta 6 cuotas con bancos' });
  assert.equal(M.installmentsOffer(inst({ cardPaymentText: 'Hasta 6 cuotas', mercadopagoEnabled: false })), null, 'texto sin tarjeta tampoco');
});

test('3b. ficha: el renglón de cuotas sigue la misma regla', () => {
  assert.equal(M.installmentsLabel(inst(), 30000), '');
  assert.equal(M.installmentsLabel(inst({ installmentsCount: 6, installmentsExplicit: true }), 30000), '6 cuotas sin interés de $5.000');
  assert.equal(M.installmentsLabel(inst({ installmentsCount: 6, installmentsExplicit: true, mercadopagoEnabled: false }), 30000), '');
  assert.equal(M.installmentsLabel(inst({ cardPaymentText: 'Hasta 6 cuotas con bancos' }), 30000), 'Hasta 6 cuotas con bancos');
  assert.equal(M.installmentsLabel(inst({ installmentsCount: 6, installmentsExplicit: true }), 0), '', 'sin precio de tarjeta no se calcula');
});

test('3c. checkout y portada (Momentum) usan installmentsOffer', () => {
  const ck = code('src/pages/Checkout.tsx');
  assert.match(ck, /const cardOffer = installmentsOffer\(config\)/);
  assert.doesNotMatch(ck, /Hasta \$\{config\.installmentsCount\} cuotas/);
  const mo = code('src/templates/momentum/Momentum.tsx');
  assert.match(mo, /const offer = installmentsOffer\(c\)/);
  assert.doesNotMatch(mo, /c\.installmentsCount >= 2/);
});

const store = (settings) =>
  M.normalizeStoreConfig({ company_id: 'c1', name: 'Tienda', slug: 'tienda', plan: 'TIENDA', store_type: 'retail', settings });

test('4. configuraciones viejas de clientes existentes', () => {
  // Tienda vieja sin nada de pagos ni cuotas: hoy anunciaba 5 medios y «3 cuotas».
  const vieja = store({});
  assert.deepEqual(M.footerPayments(M.storePayMethods(vieja), null, vieja.paymentMethods), []);
  assert.equal(M.installmentsLabel(vieja, 30000), '');
  // Íconos guardados en formato viejo + WhatsApp + MP, sin card_installments.
  const conMp = store({ payment_methods_icons: ['mercadopago', 'visa', 'efectivo'], whatsapp: '5493415550000', mercadopago_enabled: true });
  assert.deepEqual(M.footerPayments(M.storePayMethods(conMp), 'pickup', conMp.paymentMethods), ['Efectivo al retirar', 'Mercado Pago', 'Visa']);
  assert.equal(M.installmentsLabel(conMp, 30000), '', 'el 3 por defecto ya no se anuncia');
  // card_installments guardado y MP: se anuncia como siempre.
  const seis = store({ mercadopago_enabled: true, card_installments: 6 });
  assert.equal(M.installmentsLabel(seis, 30000), '6 cuotas sin interés de $5.000');
  // payment_methods_icons con basura: no rompe ni inventa.
  const basura = store({ payment_methods_icons: 'visa', transfer_enabled: true, transfer_account: { alias: 'x' } });
  assert.deepEqual(M.footerPayments(M.storePayMethods(basura), null, basura.paymentMethods), ['Transferencia']);
});

test('5. guardas: nadie vuelve a inventar medios ni a leer las casillas como habilitación', () => {
  const footer = code('src/components/Footer.tsx');
  assert.doesNotMatch(footer, /'mercadopago', 'visa', 'mastercard'/, 'sin lista de fábrica');
  assert.match(footer, /useStorePayments\(\)/);
  assert.match(footer, /payments\.length > 0 &&/, 'fila oculta sin medios');
  const mo = code('src/templates/momentum/Momentum.tsx');
  assert.match(mo, /const payments = useStorePayments\(\)/);
  assert.doesNotMatch(mo, /config\.paymentMethods/);
  assert.match(code('src/pages/Checkout.tsx'), /storePayMethods\(config\)/);
  // Ninguna plantilla vuelve a leer las casillas por su cuenta (Atelier, Distrito
  // y Atelier 2 no muestran fila de medios; Momentum usa el hook).
  for (const f of ['atelier/Atelier.tsx', 'distrito/Distrito.tsx', 'atelier2/Chrome.tsx', 'atelier2/Product.tsx']) {
    assert.doesNotMatch(code(`src/templates/${f}`), /paymentMethods|payment_methods_icons/, f);
  }
});

test('ocultar transferencia online (hide_transfer_online, LAS POPAS 14/12/2026)', () => {
  // Sin la clave (o con cualquier cosa que no sea true exacto): igual que siempre.
  assert.equal(store({}).hideTransferOnline, false);
  assert.equal(store({ hide_transfer_online: 'true' }).hideTransferOnline, false);
  assert.equal(store({ hide_transfer_online: true }).hideTransferOnline, true);
  // Con Mercado Pago: queda dinero en cuenta y tarjeta (y efectivo si hay WhatsApp).
  assert.deepEqual(M.storePayMethods(cfg({ mercadopagoEnabled: true, hideTransferOnline: true })), ['mp_cuenta', 'tarjeta']);
  assert.deepEqual(
    M.storePayMethods(cfg({ mercadopagoEnabled: true, whatsapp: '549341', transferAccount: ACCOUNT, hideTransferOnline: true })),
    ['efectivo', 'mp_cuenta', 'tarjeta'],
  );
  assert.deepEqual(M.storePayMethods(cfg({ gocuotasEnabled: true, transferAccount: ACCOUNT, hideTransferOnline: true })), ['gocuotas']);
  // Sin Mercado Pago ni GoCuotas no se oculta: la tienda nunca queda sin medios.
  assert.deepEqual(M.storePayMethods(cfg({ transferAccount: ACCOUNT, hideTransferOnline: true })), ['transferencia']);
  assert.deepEqual(M.storePayMethods(cfg({ whatsapp: '549341', hideTransferOnline: true })), ['transferencia', 'efectivo']);
  // El pie tampoco la anuncia.
  assert.deepEqual(M.footerPayments(M.storePayMethods(cfg({ mercadopagoEnabled: true, hideTransferOnline: true })), null, []), ['Mercado Pago', 'Tarjeta']);
  // El checkout pasa la clave a la dependencia de la lista.
  assert.match(code('src/pages/Checkout.tsx'), /config\.hideTransferOnline\]/);
});