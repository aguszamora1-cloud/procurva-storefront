/**
 * VIS-03.A · C14 · Encabezado, pie y estados de página (A.7a).
 *
 * Datos para las plantillas (A.7a); desde A.9 los pinta sólo Atelier 2:
 *  - menú (core/chrome/menu.ts): mismas entradas y mismo orden que la navegación
 *    de Classic (`desktopNavEntries`), «pestaña nueva» según el comercio y
 *    seguimiento de pedido con sus datos (CH-1 a CH-4);
 *  - pie (core/chrome/footer.ts): medios de pago reales, texto del comercio,
 *    «Powered by» según el comercio, políticas y contacto (CF-1 a CF-4);
 *  - estados (core/states/page.ts): un solo estado por combinación, error siempre
 *    con reintento y nunca disfrazado de vacío (CE-1 a CE-3);
 *  - adaptadores (shared/useChrome.ts, shared/usePageState.ts): corren como hooks
 *    reales (react-dom/server) con la tienda simulada y dan lo mismo que los
 *    hooks de Classic en el mismo render;
 *  - A.9: los usa sólo Atelier 2 (su kit); ni las v1, ni Classic, ni el montaje.
 *
 * Límite conocido: react-dom/server no corre efectos, así que las categorías del
 * menú, Outfits y el efectivo (que Classic lee en efectos) se prueban en el
 * núcleo con datos sintéticos, no a través del hook.
 *
 * ESTRICTA.
 */
import { test } from 'node:test';
import { COMMERCE, approvedCommerce } from './cuotas-aprobadas.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { BASE, V1_KITS, files, gitShow, hasGit, importsOf, read, repoRoot, stripComments } from './lib.mjs';

const WORK = mkdtempSync(resolve(tmpdir(), 'vis03a-c14-'));
process.on('exit', () => rmSync(WORK, { recursive: true, force: true }));

const MENU = 'src/templates/core/chrome/menu.ts';
const FOOTER = 'src/templates/core/chrome/footer.ts';
const PAGE = 'src/templates/core/states/page.ts';
const USE_CHROME = 'src/templates/shared/useChrome.ts';
const USE_PAGE = 'src/templates/shared/usePageState.ts';

async function bundle(name, contents, extra = {}) {
  const outfile = resolve(WORK, `${name}.mjs`);
  await build({
    stdin: { contents, resolveDir: repoRoot, loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    alias: { '@': resolve(repoRoot, 'src') },
    define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
    ...extra,
  });
  return import(pathToFileURL(outfile).href);
}

const M = await bundle('menu', `export * from './${MENU}';`);
const F = await bundle('footer', `export * from './${FOOTER}';`);
const S = await bundle('page', `export * from './${PAGE}';`);
/** Las fuentes de Classic, tal cual están en el repo. */
const C = await bundle(
  'classic',
  `export { desktopNavEntries, isPrimaryEntry } from './src/components/header/navEntries';
   export { footerPolicyLinks } from './src/lib/footerPolicies';
   export { footerPayments, storePayMethods } from './src/lib/payMethods';
   export { promoPath } from './src/lib/promoPage';`,
);

// ── Menú ─────────────────────────────────────────────────────────────────────
const promoTo = (p) => `/promo/${p.id}`;
const ITEMS = [
  { kind: 'page', id: 'p1', label: 'Nosotros', slug: 'nosotros', body: '', imageUrl: '' },
  { kind: 'link', id: 'l1', label: 'Talles', url: '/pagina/talles', external: false, newTab: false },
  { kind: 'link', id: 'l2', label: 'Blog', url: 'https://blog.example/a', external: true, newTab: true },
  { kind: 'link', id: 'l3', label: 'Mayoristas', url: 'https://mayorista.example', external: true, newTab: false },
  { kind: 'tracking', id: 't1', label: 'Seguí tu pedido', help: 'Ingresá el código', carriers: [{ name: 'Correo', url: 'https://correo.example/{code}' }] },
];
const PROMOS = [{ id: 'aaaaaaaa-1', name: 'Hot Sale' }, { id: 'bbbbbbbb-2', name: '3x2' }];
const NAVS = {
  'tienda vacía': { categories: [], menuPromos: [], showOutfitsLink: false, menuItems: [] },
  'con categorías': { categories: ['Remeras', 'Shorts'], menuPromos: [], showOutfitsLink: false, menuItems: [] },
  'con promociones': { categories: ['Remeras'], menuPromos: PROMOS, showOutfitsLink: false, menuItems: [] },
  'con outfits': { categories: [], menuPromos: [], showOutfitsLink: true, menuItems: [] },
  'con ítems del comercio': { categories: ['Remeras'], menuPromos: [], showOutfitsLink: false, menuItems: ITEMS },
  'con todo': { categories: ['Remeras', 'Shorts'], menuPromos: PROMOS, showOutfitsLink: true, menuItems: ITEMS },
  'ítems en otro orden': { categories: [], menuPromos: PROMOS.slice(1), showOutfitsLink: true, menuItems: [...ITEMS].reverse() },
};

test('C14 · CH-1: mismas entradas y mismo orden que la navegación de Classic', () => {
  for (const [name, nav] of Object.entries(NAVS)) {
    const data = M.menuData(nav, promoTo);
    const classic = C.desktopNavEntries(nav, promoTo);
    assert.deepEqual(data.entries, classic, name);
    assert.deepEqual(data.primary, classic.filter((e) => C.isPrimaryEntry(e)), `${name}: fijas`);
    assert.deepEqual(data.secondary, classic.filter((e) => !C.isPrimaryEntry(e)), `${name}: del comercio`);
    assert.deepEqual([...data.primary, ...data.secondary], data.entries, `${name}: las fijas van primero y no se pierde ninguna`);
  }
});

test('C14 · CH-1: el orden esperado, escrito a mano', () => {
  const keys = (nav) => M.menuData(nav, promoTo).entries.map((e) => `${e.key}:${e.kind}`);
  assert.deepEqual(keys(NAVS['tienda vacía']), ['productos:route', 'categorias:route']);
  assert.deepEqual(keys(NAVS['con categorías']), ['productos:route', 'categorias:categories']);
  assert.deepEqual(keys(NAVS['con todo']), [
    'productos:route',
    'categorias:categories',
    'promociones:promos',
    'outfits:outfits',
    'item:p1:route',
    'item:l1:route',
    'item:l2:external',
    'item:l3:external',
    'item:t1:tracking',
  ]);
  const promos = M.menuData(NAVS['con todo'], promoTo).entries.find((e) => e.kind === 'promos');
  assert.deepEqual(promos.promos, [{ id: 'aaaaaaaa-1', name: 'Hot Sale', to: '/promo/aaaaaaaa-1' }, { id: 'bbbbbbbb-2', name: '3x2', to: '/promo/bbbbbbbb-2' }]);
  assert.equal(M.menuData(NAVS['tienda vacía'], promoTo).entries.some((e) => e.kind === 'promos'), false, 'sin promociones vigentes no hay entrada');
});

test('C14 · CH-2: la pestaña nueva la decide el comercio', () => {
  const ext = Object.fromEntries(M.menuData(NAVS['con todo'], promoTo).entries.filter((e) => e.kind === 'external').map((e) => [e.key, e]));
  assert.equal(ext['item:l2'].newTab, true);
  assert.equal(ext['item:l3'].newTab, false);
  assert.deepEqual(M.externalLinkProps(ext['item:l2']), { href: 'https://blog.example/a', target: '_blank', rel: 'noopener noreferrer' });
  assert.deepEqual(M.externalLinkProps(ext['item:l3']), { href: 'https://mayorista.example' }, 'sin la marca del comercio no se abre otra pestaña');
});

test('C14 · CH-3: el seguimiento de pedido llega con sus datos', () => {
  const t = M.menuData(NAVS['con todo'], promoTo).entries.filter((e) => e.kind === 'tracking');
  assert.equal(t.length, 1);
  assert.deepEqual(t[0].item, ITEMS[4]);
  assert.deepEqual(M.trackingData(t[0]), { label: 'Seguí tu pedido', help: 'Ingresá el código', carriers: [{ name: 'Correo', url: 'https://correo.example/{code}' }] });
});

// ── Pie ──────────────────────────────────────────────────────────────────────
const CONTACT = [{ label: 'Instagram', href: 'https://instagram.com/x' }, { label: 'TikTok', href: 'https://tiktok.com/@x' }, { label: 'WhatsApp', href: 'https://wa.me/549' }];
const cfg = (o = {}) => ({ name: 'Tienda', footerText: '', showPoweredBy: false, policyShipping: '', policyReturns: '', policyPayments: '', ...o });

test('C14 · CF-1: los medios de pago son los que llegan, ni uno más', () => {
  const lists = [[], ['Transferencia'], ['Transferencia', 'Mercado Pago', 'Visa', 'Mastercard'], ['Transferencia', 'Efectivo', 'GoCuotas']];
  for (const list of lists) {
    const d = F.footerData(cfg(), list, []);
    assert.deepEqual(d.payments, list);
    assert.equal(d.payments, list, 'la misma lista: el núcleo no la rearma');
  }
  // Con la regla real de Classic: sin Mercado Pago no aparece ninguna marca de tarjeta aunque esté tildada.
  const real = C.footerPayments(C.storePayMethods({ mercadopagoEnabled: false, gocuotasEnabled: false, whatsapp: '', transferAccount: 'CBU' }), 'none', ['visa', 'mastercard']);
  assert.deepEqual(F.footerData(cfg(), real, []).payments, real);
  assert.deepEqual(real, ['Transferencia']);
});

test('C14 · CF-2: el texto del comercio llega sin cambios, o no llega', () => {
  assert.equal(F.footerData(cfg({ footerText: 'Indumentaria deportiva.' }), [], []).text, 'Indumentaria deportiva.');
  assert.equal(F.footerData(cfg({ footerText: '  Con espacios  \n' }), [], []).text, '  Con espacios  \n', 'tal cual lo escribió');
  for (const empty of ['', '   ', '\n', null, undefined]) assert.equal(F.footerData(cfg({ footerText: empty }), [], []).text, null, JSON.stringify(empty));
});

test('C14 · CF-3: «Powered by» sólo si el comercio lo tiene prendido', () => {
  assert.deepEqual(F.footerData(cfg({ showPoweredBy: true }), [], []).poweredBy, { label: 'Powered by ProCurva', href: 'https://procurva.app' });
  for (const off of [false, null, undefined]) assert.equal(F.footerData(cfg({ showPoweredBy: off }), [], []).poweredBy, null, String(off));
  assert.match(read('src/components/Footer.tsx'), /config\.showPoweredBy && \(\s*<a href="https:\/\/procurva\.app"/, 'el mismo enlace que el pie de Classic');
});

test('C14 · CF-4: políticas iguales a las del pie de Classic; contacto tal cual', () => {
  const variants = [
    cfg(),
    cfg({ policyShipping: 'Enviamos a todo el país' }),
    cfg({ policyReturns: '30 días', policyPayments: '  ' }),
    cfg({ policyShipping: 'A', policyReturns: 'B', policyPayments: 'C' }),
    cfg({ policyShipping: null, policyPayments: undefined, policyReturns: 'Sólo cambios' }),
  ];
  for (const c of variants) {
    const d = F.footerData(c, [], CONTACT);
    assert.deepEqual(d.policies, C.footerPolicyLinks(c));
    assert.deepEqual(d.contact, CONTACT);
    assert.equal(d.name, 'Tienda');
  }
  assert.deepEqual(F.footerData(variants[3], [], []).policies.map((p) => p.key), ['envios', 'cambios', 'pagos']);
  assert.deepEqual(F.footerData(variants[2], [], []).policies.map((p) => p.key), ['cambios'], 'una política en blanco no se ofrece');
});

test('C14 · CF-5: la privacidad llega resuelta desde afuera; el núcleo no decide nada (A.7b)', () => {
  // El núcleo sigue puro: no conoce Clarity ni el aviso. Sólo pasa lo que le dan.
  assert.doesNotMatch(stripComments(read(FOOTER)), /clarity|Clarity|abrirPreferencias|useClarity/);
  assert.equal(F.footerData(cfg(), [], []).privacy, null, 'sin dato, no se ofrece');
  assert.equal(F.footerData(cfg(), [], [], null).privacy, null);
  const prefs = { label: 'Preferencias de privacidad', open() {} };
  assert.equal(F.footerData(cfg(), [], [], prefs).privacy, prefs, 'el mismo dato, sin copiar ni envolver la acción');
  assert.deepEqual(Object.keys(F.footerData(cfg(), [], [])).sort(), ['contact', 'name', 'payments', 'policies', 'poweredBy', 'privacy', 'text']);
});

// ── Estados ──────────────────────────────────────────────────────────────────
/** Regla escrita aparte, como la lee una persona: cargando, error, inexistente, vacío, listo. */
function expected(f) {
  if (f.loading) return 'loading';
  if (typeof f.error === 'string' && f.error.length > 0) return 'error';
  if (f.exists === false) return 'missing';
  if (f.count === 0) return 'empty';
  return 'ready';
}
const COMBOS = [];
for (const loading of [true, false])
  for (const error of [undefined, null, '', 'falló la red'])
    for (const count of [undefined, null, 0, 1, 37])
      for (const exists of [undefined, null, true, false]) COMBOS.push({ loading, error, count, exists });

test('C14 · CE-1: un solo estado por combinación (160 combinaciones)', () => {
  const retry = () => {};
  const seen = new Set();
  for (const f of COMBOS) {
    const st = S.pageState(f, retry);
    assert.equal(st.status, expected(f), JSON.stringify(f));
    assert.ok(['loading', 'error', 'missing', 'empty', 'ready'].includes(st.status));
    seen.add(st.status);
  }
  assert.equal(COMBOS.length, 160);
  assert.deepEqual([...seen].sort(), ['empty', 'error', 'loading', 'missing', 'ready']);
});

test('C14 · CE-2: el error siempre trae el reintento que le pasaron', () => {
  let calls = 0;
  const retry = () => { calls += 1; };
  for (const f of COMBOS) {
    const st = S.pageState(f, retry);
    if (st.status !== 'error') { assert.equal('retry' in st, false, 'sólo el error ofrece reintentar'); continue; }
    assert.equal(st.retry, retry, JSON.stringify(f));
    assert.equal(st.message, f.error);
  }
  S.pageState({ loading: false, error: 'x' }, retry).retry();
  assert.equal(calls, 1);
});

test('C14 · CE-3: un error no se muestra como vacío ni como inexistente', () => {
  const retry = () => {};
  assert.equal(S.pageState({ loading: false, error: 'falló la red', count: 0 }, retry).status, 'error');
  assert.equal(S.pageState({ loading: false, error: 'falló la red', count: 0, exists: false }, retry).status, 'error');
  assert.equal(S.pageState({ loading: false, error: null, count: 0 }, retry).status, 'empty');
  assert.equal(S.pageState({ loading: false, error: null, count: 0, exists: false }, retry).status, 'missing');
  // Mismo orden que el listado de Classic: cargando, después el error, después el contenido.
  assert.match(read('src/pages/ProductList.tsx').replace(/\s+/g, ' '), /\{isLoading \? \(.*?\) : error \? \( <InlineError message="No pudimos cargar los productos\." onRetry=\{reload\} \/>/);
});

// ── Adaptadores: hooks reales con la tienda simulada ───────────────────────────────
const fakes = {
  name: 'tienda-simulada',
  setup(b) {
    const mods = {
      'react-router-dom': `export const useParams = () => ({}); export const useSearchParams = () => [new URLSearchParams(''), () => {}]; export const useNavigate = () => () => {}; export const useLocation = () => ({ pathname: '/', search: '' }); export const Link = () => null; /* combos (main #62): sólo se importa */`,
      '@/context/StoreProvider': `export const useStore = () => globalThis.__chr.config;
        export const useDesignDraft = () => undefined;
        export const useStoreStatus = () => globalThis.__chr.status;
        export const useStoreType = () => globalThis.__chr.status.storeType;`,
      '@/context/PromotionsContext': `export const usePromotions = () => ({ promotions: globalThis.__chr.promotions });`,
      '@/context/CartContext': `export const useCart = () => ({ items: [], addItem() {} });`,
      '@/hooks/useProducts': `export const useProducts = () => ({ products: [], isLoading: false, error: null, reload() {} });`,
      '@/hooks/useCategories': `export const useCategories = () => ({ categories: [], isLoading: false });`,
      '@/lib/supabase': `export const supabase = {};`,
      '@/lib/clarity/avisoPrivacidad': `export const abrirPreferenciasPrivacidad = () => { globalThis.__chr.abiertas = (globalThis.__chr.abiertas || 0) + 1; };`,
    };
    // Las fuentes de Classic importan a veces con ruta relativa ('../lib/supabase'): cada
    // import se lleva a su ruta dentro de src/ y se busca en la misma tabla.
    const key = (a) => {
      if (mods[a.path]) return a.path;
      if (!a.path.startsWith('.') || !a.resolveDir) return null;
      const rel = relative(resolve(repoRoot, 'src'), resolve(a.resolveDir, a.path)).split(sep).join('/').replace(/[.]tsx?$/, '');
      return mods[`@/${rel}`] ? `@/${rel}` : null;
    };
    b.onResolve({ filter: /.*/ }, (a) => {
      const k = key(a);
      return k ? { path: k, namespace: 'fake' } : undefined;
    });
    b.onLoad({ filter: /.*/, namespace: 'fake' }, (a) => ({ contents: mods[a.path], loader: 'js', resolveDir: repoRoot }));
  },
};
const H = await bundle(
  'hooks',
  `import { createElement } from 'react';
   import { renderToString } from 'react-dom/server.node';
   import { useMenu, useFooter } from './${USE_CHROME}';
   import { PrivacyAvailableContext } from './src/templates/shared/usePrivacy';
   import { usePageState } from './${USE_PAGE}';
   import { useHeaderNav } from './src/components/header/useHeaderNav';
   import { desktopNavEntries } from './src/components/header/navEntries';
   import { useStorePayments } from './src/hooks/useStorePayments';
   import { useContact } from './src/templates/shared/commerce';
   import { promoPath } from './src/lib/promoPage';
   export function run() {
     let out;
     const C = () => {
       out = { menu: useMenu(), footer: useFooter(), classicMenu: desktopNavEntries(useHeaderNav(), promoPath), classicPayments: useStorePayments(), contact: useContact() };
       return null;
     };
     renderToString(createElement(PrivacyAvailableContext.Provider, { value: globalThis.__chr.clarity === true }, createElement(C)));
     return out;
   }
   export function runPage(source, shown) { let out; const C = () => { out = usePageState(source, shown); return null; }; renderToString(createElement(C)); return out; }`,
  { plugins: [fakes], banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } },
);

const promo = (id, name, o = {}) => ({ id, name, channel: 'both', discount_value_minorista: 10, discount_value_mayorista: 0, ...o });
const STORES = {
  'sin nada': { config: {}, promotions: [] },
  'con Mercado Pago y casillas': { config: { mercadopagoEnabled: true, paymentMethods: ['visa', 'mastercard', 'transferencia'] }, promotions: [] },
  'sólo transferencia': { config: { transferAccount: 'CBU 123' }, promotions: [] },
  'con GoCuotas, texto y Powered by': { config: { mercadopagoEnabled: true, gocuotasEnabled: true, footerText: 'Hecho en Rosario', showPoweredBy: true }, promotions: [] },
  'con WhatsApp (efectivo sin confirmar)': { config: { whatsapp: '5493410000000', instagramUrl: 'https://instagram.com/x', tiktokUrl: 'https://tiktok.com/@x', contactEmail: 'hola@tienda.example' }, promotions: [] },
  'con promociones, ítems y políticas': {
    config: { menuItems: ITEMS, policyShipping: 'Enviamos a todo el país', policyReturns: '30 días' },
    promotions: [promo('aaaaaaaa-0000', 'Hot Sale'), promo('bbbbbbbb-0000', 'Sólo mayorista', { channel: 'wholesale', discount_value_mayorista: 15 }), promo('cccccccc-0000', 'Sin descuento', { discount_value_minorista: 0 })],
  },
  'mayorista con promociones': {
    config: { menuItems: ITEMS.slice(0, 2) },
    status: { storeType: 'wholesale' },
    promotions: [promo('aaaaaaaa-0000', 'Hot Sale'), promo('bbbbbbbb-0000', 'Sólo mayorista', { channel: 'wholesale', discount_value_mayorista: 15 })],
  },
};
const BASE_CONFIG = {
  companyId: '', name: 'Tienda', isPro: true, sections: { outfits: true }, menuItems: [], footerText: '', showPoweredBy: false, paymentMethods: [],
  mercadopagoEnabled: false, gocuotasEnabled: false, whatsapp: '', transferAccount: '', instagramUrl: '', tiktokUrl: '', facebookUrl: '', contactEmail: '',
  policyShipping: '', policyReturns: '', policyPayments: '',
};
function store(name) {
  const s = STORES[name];
  globalThis.__chr = {
    config: { ...BASE_CONFIG, ...s.config },
    status: { storeType: 'retail', storeKey: '', productFilter: null, hideOutOfStock: false, companyId: '', ...s.status },
    promotions: s.promotions,
    clarity: s.clarity === true,
  };
  return { ...H.run(), config: globalThis.__chr.config };
}

test('C14 · CF-5: useFooter ofrece «Preferencias de privacidad» sólo donde el host tiene Clarity, y la acción reabre el aviso', () => {
  for (const name of Object.keys(STORES)) assert.equal(store(name).footer.privacy, null, `${name}: sin Clarity no hay enlace`);
  STORES['con Clarity'] = { config: {}, promotions: [], clarity: true };
  try {
    const r = store('con Clarity');
    assert.equal(r.footer.privacy.label, 'Preferencias de privacidad', 'el mismo texto que el pie de Classic');
    assert.match(read('src/components/Footer.tsx'), /onClick=\{abrirPreferenciasPrivacidad\}[\s\S]{0,200}Preferencias de privacidad/, 'Classic: mismo texto y misma acción');
    r.footer.privacy.open();
    r.footer.privacy.open();
    assert.equal(globalThis.__chr.abiertas, 2, 'abre el aviso de Classic (abrirPreferenciasPrivacidad)');
  } finally {
    delete STORES['con Clarity'];
  }
  const code = stripComments(read('src/templates/shared/usePrivacy.ts'));
  // Las plantillas no leen nada de Clarity: la disponibilidad la entrega quien monta el host,
  // con la misma condición que usa el pie de Classic (lo verifica C15 sobre cada montaje).
  assert.deepEqual(importsOf(read('src/templates/shared/usePrivacy.ts')).filter((s) => s.startsWith('@/lib/clarity')), ['@/lib/clarity/avisoPrivacidad']);
  assert.match(code, /createContext\(false\)/, 'sin nadie que la entregue, no hay enlace');
  // LEG B2 (15/12/2026): con el gestor de consentimiento habilitado, el pie de Classic también ofrece preferencias.
  assert.match(read('src/components/Footer.tsx'), /const preferencias = useClarityDisponible\(\)(?: \|\| gestorConsentimiento)?;/);
  assert.doesNotMatch(code, /aceptarClarity|rechazarClarity|intentarCargaClarity|guardarConsentimiento|localStorage|document\./, 'el enlace no consiente ni carga nada');
});

test('C14 · useMenu da lo mismo que la navegación de Classic en el mismo render', () => {
  for (const name of Object.keys(STORES)) {
    const r = store(name);
    assert.deepEqual(r.menu.entries, r.classicMenu, name);
  }
  const r = store('con promociones, ítems y políticas');
  assert.deepEqual(r.menu.entries.map((e) => e.key), ['productos', 'categorias', 'promociones', 'item:p1', 'item:l1', 'item:l2', 'item:l3', 'item:t1']);
  const promos = r.menu.entries.find((e) => e.key === 'promociones').promos;
  assert.deepEqual(promos.map((p) => p.name), ['Hot Sale'], 'sólo las promociones que descuentan algo en este canal');
  assert.equal(promos[0].to, C.promoPath({ id: 'aaaaaaaa-0000', name: 'Hot Sale' }));
  const w = store('mayorista con promociones');
  assert.deepEqual(w.menu.entries.find((e) => e.key === 'promociones').promos.map((p) => p.name), ['Sólo mayorista']);
  assert.equal(store('sin nada').menu.entries.some((e) => e.key === 'promociones'), false);
});

test('C14 · useFooter: medios de pago de useStorePayments de Classic; texto, Powered by, políticas y contacto de la tienda', () => {
  for (const name of Object.keys(STORES)) {
    const r = store(name);
    assert.deepEqual(r.footer.payments, r.classicPayments, name);
    assert.deepEqual(r.footer.payments, C.footerPayments(C.storePayMethods(r.config), r.config.whatsapp ? null : 'none', r.config.paymentMethods), `${name}: regla de Classic`);
    assert.deepEqual(r.footer.policies, C.footerPolicyLinks(r.config), name);
    assert.deepEqual(r.footer.contact, r.contact, name);
    assert.equal(r.footer.text, r.config.footerText || null, name);
    assert.equal(r.footer.poweredBy !== null, r.config.showPoweredBy === true, name);
  }
  assert.deepEqual(store('sin nada').footer.payments, [], 'sin medios, la fila no se muestra');
  assert.deepEqual(store('con Mercado Pago y casillas').footer.payments, ['Transferencia', 'Visa', 'Mastercard']);
  assert.deepEqual(store('con WhatsApp (efectivo sin confirmar)').footer.payments, ['Transferencia'], 'el efectivo no se anuncia sin confirmar las entregas');
  assert.deepEqual(store('con WhatsApp (efectivo sin confirmar)').footer.contact.map((c) => c.label), ['Instagram', 'TikTok', 'WhatsApp', 'hola@tienda.example']);
});

test('C14 · usePageState: el estado sale de lo que leyó la página, con su «reload»', () => {
  let calls = 0;
  const reload = () => { calls += 1; };
  assert.deepEqual(H.runPage({ isLoading: true, error: null, reload }), { status: 'loading' });
  assert.deepEqual(H.runPage({ isLoading: false, error: null, reload }, { count: 0 }), { status: 'empty' });
  assert.deepEqual(H.runPage({ isLoading: false, error: null, reload }, { count: 4 }), { status: 'ready' });
  assert.deepEqual(H.runPage({ isLoading: false, error: null, reload }, { exists: false }), { status: 'missing' });
  const err = H.runPage({ isLoading: false, error: 'falló la red', reload }, { count: 0 });
  assert.equal(err.status, 'error');
  assert.equal(err.retry, reload);
  err.retry();
  assert.equal(calls, 1);
});

// ── Fuentes y alcance ────────────────────────────────────────────────────────
test('C14 · los adaptadores leen de las fuentes de Classic, sin copias', () => {
  const src = stripComments(read(USE_CHROME));
  const imports = importsOf(src);
  for (const spec of ['@/components/header/useHeaderNav', '@/hooks/useStorePayments', '@/lib/promoPage', '@/context/StoreProvider']) assert.ok(imports.includes(spec), `useChrome importa ${spec}`);
  assert.match(src, /menuData\(useHeaderNav\(\), promoPath\)/);
  assert.match(src, /const payments = useStorePayments\(\);/);
  assert.ok(importsOf(stripComments(read(MENU))).includes('@/components/header/navEntries'), 'el menú usa desktopNavEntries de Classic');
  assert.match(stripComments(read(MENU)), /const entries = desktopNavEntries\(source, promoTo\);/);
  assert.ok(importsOf(stripComments(read(FOOTER))).includes('@/lib/footerPolicies'), 'el pie usa footerPolicyLinks de Classic');
  // Sin consultas ni reglas de pago propias en los archivos nuevos.
  for (const f of [MENU, FOOTER, PAGE, USE_CHROME, USE_PAGE]) {
    const code = stripComments(read(f));
    assert.doesNotMatch(code, /supabase|\.from\(|storePayMethods|footerPayments|cashScope/, f);
  }
});

test('C14 · shared/commerce.ts conserva la base salvo la línea aprobada de cuotas F (useMenuLinks, useContact y usePolicies son de las v1)', () => {
  assert.ok(hasGit(), 'esta prueba necesita git');
  assert.equal(read('src/templates/shared/commerce.ts').replace(/\r\n/g, '\n'), approvedCommerce(gitShow(BASE, COMMERCE)), `commerce.ts cambió fuera de F respecto de ${BASE}`);
});

test('C14 · A.9 · sólo las plantillas nuevas (Atelier 2 y, desde H7, Mostrador) usan los datos nuevos: ni las v1, ni Classic, ni el montaje', () => {
  const users = [];
  const outside = [];
  const targets = /(^|\/)(useChrome|usePageState)$|core\/(chrome|states)\//;
  const own = new Set([MENU, FOOTER, PAGE, USE_CHROME, USE_PAGE]);
  // Adaptadores compartidos que sólo se los entregan al kit (no pintan nada).
  const relay = new Set(['src/templates/shared/useCatalogView.ts']);
  for (const f of files('src', /\.tsx?$/)) {
    if (own.has(f)) continue;
    for (const spec of importsOf(read(f))) {
      if (!targets.test(spec)) continue;
      users.push(f);
      if (!/^src\/templates\/(atelier2|mostrador)\//.test(f) && !relay.has(f)) outside.push(`${f} → ${spec}`);
    }
  }
  assert.deepEqual(outside, [], 'el encabezado, el pie y los errores del núcleo los pintan sólo las plantillas nuevas (A.9, H7)');
  assert.ok(users.some((f) => f.startsWith('src/templates/atelier2/')), 'Atelier 2 los usa');
  assert.ok(V1_KITS.every((k) => files(`src/templates/${k}`).length > 0));
});
