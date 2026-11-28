// CLARITY-1A · pruebas unitarias del piloto (sin red, sin navegador).
// Corre con `npm run test:clarity`. Empaqueta los módulos con el esbuild que trae
// Vite (igual que store-templates.test.mjs) y los ejecuta sobre un DOM simulado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/clarity-test');
let n = 0;

async function load(entry, env = {}) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const outfile = resolve(CACHE_DIR, `m-${process.pid}-${n++}.mjs`);
  await build({
    stdin: { contents: entry, resolveDir: repoRoot, loader: 'ts', sourcefile: 'entry.ts' },
    bundle: true, platform: 'node', format: 'esm', outfile, packages: 'external',
    alias: { '@': resolve(repoRoot, 'src') },
    define: { 'import.meta.env': JSON.stringify(env) },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

// ── DOM simulado mínimo ──────────────────────────────────────────────────────
function fakeDom(href = 'https://www.rosariosportwear.com/', { storageRoto = false, webdriver = false } = {}) {
  const listeners = {};
  const nav = { assign: [], replace: [], reload: 0 };
  const loc = new URL(href);
  const location = {
    get href() { return loc.href; }, get origin() { return loc.origin; }, get hostname() { return loc.hostname; },
    get pathname() { return loc.pathname; }, get search() { return loc.search; }, get hash() { return loc.hash; },
    assign: (u) => nav.assign.push(String(u)), replace: (u) => nav.replace.push(String(u)), reload: () => { nav.reload += 1; },
  };
  const historial = { push: [], replace: [] };
  const history = {
    pushState(_d, _u, url) { historial.push.push(String(url)); if (url) { const u = new URL(String(url), loc.href); loc.href = u.href; } },
    replaceState(_d, _u, url) { historial.replace.push(String(url)); if (url) { const u = new URL(String(url), loc.href); loc.href = u.href; } },
  };
  const mapa = new Map();
  const storage = {
    getItem: (k) => { if (storageRoto) throw new Error('bloqueado'); return mapa.has(k) ? mapa.get(k) : null; },
    setItem: (k, v) => { if (storageRoto) throw new Error('bloqueado'); mapa.set(k, String(v)); },
    removeItem: (k) => mapa.delete(k),
  };
  const nodos = {};
  const head = { children: [], appendChild(el) { this.children.push(el); if (el.id) nodos[el.id] = el; return el; } };
  const cookies = [];
  const document = {
    readyState: 'complete', head,
    getElementById: (id) => nodos[id] || null,
    createElement: (tag) => ({ tagName: tag.toUpperCase(), id: '', async: false, src: '', onerror: null }),
    set cookie(v) { cookies.push(v); }, get cookie() { return ''; },
  };
  const window = {
    location, history, localStorage: storage, sessionStorage: storage, document,
    addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); },
    removeEventListener: (t, fn) => { listeners[t] = (listeners[t] || []).filter((f) => f !== fn); },
    setTimeout: (fn) => { fn(); return 1; }, clearTimeout: () => {},
    requestIdleCallback: (fn) => { fn(); return 1; },
  };
  window.parent = window;
  globalThis.window = window;
  globalThis.document = document;
  Object.defineProperty(globalThis, 'navigator', { value: { webdriver }, configurable: true, writable: true });
  const emitir = (t, ev) => { for (const fn of listeners[t] || []) fn(ev); };
  return { window, document, nav, historial, listeners, emitir, cookies, head, loc, mapa };
}

const RSW = '71ee0d15-57c6-4f9d-9f3e-0585e2479d71';
const OTRA = 'e5f81ec4-57ef-4158-8813-96a58811d102';
const ENV_OK = {
  VITE_CLARITY_ENABLED: '1', VITE_CLARITY_PROJECT_ID: 'labprueba01',
  VITE_CLARITY_ALLOWED: `${RSW}@www.rosariosportwear.com,${RSW}@rosariosportwear.procurva.app`,
  VITE_CLARITY_BUSQUEDA_RESUELTA: '1',
};
const consentir = (dom, e = 'granted', ts = Date.now()) =>
  dom.mapa.set('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e, ts } } }));

// ── config ───────────────────────────────────────────────────────────────────
test('config: apagado por defecto y validación estricta de la lista', async () => {
  const { leerConfigClarity } = await load(`export * from '@/lib/clarity/config';`);
  const vacia = leerConfigClarity({});
  assert.equal(vacia.habilitado, false);
  assert.equal(vacia.projectId, null);
  assert.deepEqual(vacia.permitidos, []);
  assert.equal(vacia.busquedaResuelta, false);
  const c = leerConfigClarity({
    VITE_CLARITY_ENABLED: '1', VITE_CLARITY_PROJECT_ID: 'AbC123xyz',
    VITE_CLARITY_ALLOWED: ` ${RSW}@WWW.RosarioSportwear.com ,nouuid@x.com,${RSW}@*.procurva.app,${RSW}@a.com@b.com,${OTRA}@host con espacio.com,${RSW}@rosariosportwear.procurva.app:443`,
  });
  assert.equal(c.projectId, 'abc123xyz');
  assert.deepEqual(c.permitidos, [{ companyId: RSW, host: 'www.rosariosportwear.com' }]);
  assert.equal(leerConfigClarity({ VITE_CLARITY_PROJECT_ID: 'x"><script>' }).projectId, null);
  assert.equal(leerConfigClarity({ VITE_CLARITY_PROJECT_ID: 'abc' }).projectId, null);
});

// ── rutas y parámetros ───────────────────────────────────────────────────────
test('rutas: excluidas con mayúsculas, barras, codificación; no excluye vecinas', async () => {
  const { rutaExcluida, normalizarRuta } = await load(`export * from '@/lib/clarity/rutas';`);
  for (const p of ['/checkout', '/Checkout', '/CHECKOUT/', '//checkout', '/%63heckout', '/checkout/success', '/checkout/failure/', '/resena/abc123', '/Resena/ABC', '/cuenta', '/login', '/registro', '/mi-cuenta/pedidos'])
    assert.equal(rutaExcluida(p), true, p);
  for (const p of ['/', '/carrito', '/productos', '/checkouts', '/producto/checkout', '/resenas', '/categoria/cuenta', '/pagina/login-info'])
    assert.equal(rutaExcluida(p), false, p);
  assert.equal(normalizarRuta('/%E0%A4%A'), '/%e0%a4%a'); // codificación rota: no lanza
});

test('parámetros: anuncios, búsqueda, pedido y datos personales; utm y filtros permitidos', async () => {
  const { tieneParametroSensible, urlSensible } = await load(`export * from '@/lib/clarity/rutas';`);
  for (const s of ['?fbclid=abc', '?FBCLID=abc', '?gclid=x', '?gbraid=x', '?wbraid=x', '?ttclid=x', '?msclkid=x', '?srsltid=x', '?_gl=x', '?q=remera', '?coupon=HOLA', '?order=1&total=2', '?token=x', '?email=a@b.c', '?utm_source=fb&fbclid=1'])
    assert.equal(tieneParametroSensible(s), true, s);
  for (const s of ['', '?', '?utm_source=meta&utm_campaign=verano', '?categoria=remeras&orden=precio', '?color=negro', '?seccion=nuevos', '?gad_source=1'])
    assert.equal(tieneParametroSensible(s), false, s);
  assert.equal(tieneParametroSensible('', '#outfits'), false);
  assert.equal(tieneParametroSensible('', '#token=abc'), true);
  assert.equal(urlSensible(new URL('https://x.com/productos?q=hola')), true);
  assert.equal(urlSensible(new URL('https://x.com/producto/1')), false);
});

// ── consentimiento ───────────────────────────────────────────────────────────
test('consentimiento: falla cerrado (sin dato, versión, vencido, futuro, roto)', async () => {
  const dom = fakeDom();
  const m = await load(`export * from '@/lib/clarity/consentimiento';`);
  assert.equal(m.leerConsentimiento('comportamiento'), null);
  consentir(dom, 'granted');
  assert.equal(m.leerConsentimiento('comportamiento'), 'granted');
  consentir(dom, 'denied');
  assert.equal(m.leerConsentimiento('comportamiento'), 'denied');
  dom.mapa.set('pc_consent', JSON.stringify({ v: 99, c: { comportamiento: { e: 'granted', ts: Date.now() } } }));
  assert.equal(m.leerConsentimiento('comportamiento'), null, 'otra versión del texto');
  consentir(dom, 'granted', Date.now() - 183 * 864e5);
  assert.equal(m.leerConsentimiento('comportamiento'), null, 'vencido');
  consentir(dom, 'granted', Date.now() + 864e5);
  assert.equal(m.leerConsentimiento('comportamiento'), null, 'fecha futura');
  dom.mapa.set('pc_consent', '{roto');
  assert.equal(m.leerConsentimiento('comportamiento'), null, 'JSON roto');
  dom.mapa.set('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e: 'yes', ts: Date.now() } } }));
  assert.equal(m.leerConsentimiento('comportamiento'), null, 'valor inválido');
  assert.equal(m.guardarConsentimiento('comportamiento', 'granted'), true);
  assert.equal(m.leerConsentimiento('comportamiento'), 'granted');
});

test('consentimiento: sin almacenamiento vale sólo para este documento', async () => {
  fakeDom('https://www.rosariosportwear.com/', { storageRoto: true });
  const m = await load(`export * from '@/lib/clarity/consentimiento';`);
  assert.equal(m.leerConsentimiento('comportamiento'), null);
  assert.equal(m.guardarConsentimiento('comportamiento', 'granted'), false);
  assert.equal(m.leerConsentimiento('comportamiento'), 'granted');
  // Documento nuevo (módulo nuevo): no quedó nada.
  const m2 = await load(`export * from '@/lib/clarity/consentimiento';`);
  assert.equal(m2.leerConsentimiento('comportamiento'), null);
});

test('consentimiento: avisa cambios de otra pestaña', async () => {
  const dom = fakeDom();
  const m = await load(`export * from '@/lib/clarity/consentimiento';`);
  let avisos = 0;
  const baja = m.escucharConsentimientoExterno(() => avisos++);
  dom.emitir('storage', { key: 'pc_consent' });
  dom.emitir('storage', { key: 'otra' });
  dom.emitir('storage', { key: null });
  baja();
  dom.emitir('storage', { key: 'pc_consent' });
  assert.equal(avisos, 2);
});

// ── elegibilidad ─────────────────────────────────────────────────────────────
test('elegibilidad: cada motivo, aislamiento por empresa y por host', async () => {
  const { evaluarElegibilidad, defensasActivas } = await load(`export * from '@/lib/clarity/elegibilidad';`);
  const { leerConfigClarity } = await load(`export * from '@/lib/clarity/config';`);
  const config = leerConfigClarity(ENV_OK);
  const base = { config, host: 'www.rosariosportwear.com', companyId: RSW, consentimiento: 'granted', vistaPrevia: false, enmarcada: false, automatizado: false };
  assert.deepEqual(evaluarElegibilidad(base), { ok: true });
  const casos = [
    [{ config: leerConfigClarity({}) }, 'apagado'],
    [{ config: leerConfigClarity({ ...ENV_OK, VITE_CLARITY_PROJECT_ID: '' }) }, 'sin_project_id'],
    [{ config: leerConfigClarity({ ...ENV_OK, VITE_CLARITY_BUSQUEDA_RESUELTA: '' }) }, 'busqueda_pendiente'],
    [{ vistaPrevia: true }, 'vista_previa'],
    [{ enmarcada: true }, 'enmarcada'],
    [{ automatizado: true }, 'automatizado'],
    [{ host: 'mayoristarosario.procurva.app' }, 'host_no_permitido'],
    [{ host: 'indumentaria-vr.procurva.app', companyId: OTRA }, 'host_no_permitido'],
    [{ consentimiento: null }, 'sin_consentimiento'],
    [{ consentimiento: 'denied' }, 'rechazado'],
    [{ companyId: null }, 'sin_empresa'],
    [{ companyId: OTRA }, 'empresa_no_permitida'],
  ];
  for (const [cambio, motivo] of casos) assert.deepEqual(evaluarElegibilidad({ ...base, ...cambio }), { ok: false, motivo }, motivo);
  assert.equal(defensasActivas({ ...base, companyId: null }), true, 'defensas antes de resolver la empresa');
  assert.equal(defensasActivas({ ...base, consentimiento: null }), false);
});

// ── cargador ─────────────────────────────────────────────────────────────────
test('cargador: una sola inyección, ad_Storage denegado, re-chequeo al inyectar', async () => {
  const dom = fakeDom();
  const m = await load(`export * from '@/lib/clarity/cargador';`);
  m.programarCarga('labprueba01', () => true);
  m.programarCarga('labprueba01', () => true);
  m.programarCarga('labprueba01', () => true);
  const scripts = dom.head.children.filter((e) => e.tagName === 'SCRIPT');
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, 'https://www.clarity.ms/tag/labprueba01');
  assert.equal(scripts[0].async, true);
  assert.deepEqual(dom.window.clarity.q[0], ['consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' }]);
  assert.equal(m.estadoCarga(), 'inyectado');
  scripts[0].onerror();
  assert.equal(m.estadoCarga(), 'fallido');
  assert.doesNotThrow(() => dom.window.clarity('event', 'x')); // cola inerte
});

test('cargador: si al momento de inyectar ya no corresponde, no inyecta y permite reintentar', async () => {
  const dom = fakeDom();
  const m = await load(`export * from '@/lib/clarity/cargador';`);
  m.programarCarga('labprueba01', () => false);
  assert.equal(dom.head.children.length, 0);
  assert.equal(m.estadoCarga(), 'inactivo');
  m.programarCarga('labprueba01', () => true);
  assert.equal(dom.head.children.length, 1);
});

test('cargador: revocación avisa a Clarity, borra cookies y recarga', async () => {
  const dom = fakeDom('https://www.rosariosportwear.com/productos');
  const m = await load(`export * from '@/lib/clarity/cargador';`);
  m.programarCarga('labprueba01', () => true);
  m.cortarClarityYRecargar();
  const q = dom.window.clarity.q.map((a) => JSON.stringify(a));
  assert.ok(q.includes(JSON.stringify(['consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' }])));
  assert.ok(q.includes(JSON.stringify(['consent', false])));
  assert.ok(dom.cookies.some((c) => c.startsWith('_clck=;') && c.includes('Max-Age=0')));
  assert.ok(dom.cookies.some((c) => c.startsWith('_clsk=;') && c.includes('domain=.rosariosportwear.com')));
  assert.equal(dom.nav.reload, 1);
});

// ── navegación segura ────────────────────────────────────────────────────────
function clic(dom, href, extra = {}) {
  const a = { getAttribute: (k) => (k === 'href' ? href : extra[k] ?? null), hasAttribute: (k) => k in extra };
  const ev = { target: { closest: () => a }, button: 0, defaultPrevented: false, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false,
    preventDefault() { this.defaultPrevented = true; }, stopped: false, stopImmediatePropagation() { this.stopped = true; }, ...extra.ev };
  dom.emitir('click', ev);
  return ev;
}

test('navegación: L1 clic a /checkout pasa a carga completa sólo con defensas activas', async () => {
  const dom = fakeDom('https://www.rosariosportwear.com/carrito');
  const m = await load(`export * from '@/lib/clarity/navegacionSegura';`);
  let activas = false;
  m.instalarNavegacionSegura(() => activas);
  let ev = clic(dom, '/checkout');
  assert.equal(ev.defaultPrevented, false, 'sin defensas: comportamiento de siempre');
  activas = true;
  ev = clic(dom, '/checkout');
  assert.equal(ev.defaultPrevented, true);
  assert.equal(ev.stopped, true);
  assert.deepEqual(dom.nav.assign, ['https://www.rosariosportwear.com/checkout']);
  for (const [href, extra] of [['/productos', {}], ['/checkout', { ev: { ctrlKey: true } }], ['/checkout', { ev: { button: 1 } }], ['/checkout', { target: '_blank' }], ['https://otro.com/checkout', {}], ['/checkout', { download: '' }]]) {
    const e = clic(dom, href, extra);
    assert.equal(e.defaultPrevented, false, `${href} ${JSON.stringify(extra)}`);
  }
  assert.equal(m.contadoresNavegacion().l1, 1);
});

test('navegación: L2 navegarSeguro y L3 red del historial', async () => {
  const dom = fakeDom('https://www.rosariosportwear.com/producto/1');
  const m = await load(`export * from '@/lib/clarity/navegacionSegura';`);
  let activas = true;
  m.instalarNavegacionSegura(() => activas);
  const spa = [];
  m.navegarSeguro((to) => spa.push(to), '/checkout');
  assert.deepEqual(spa, []);
  assert.deepEqual(dom.nav.assign, ['https://www.rosariosportwear.com/checkout']);
  m.navegarSeguro((to) => spa.push(to), '/carrito');
  assert.deepEqual(spa, ['/carrito']);
  dom.window.history.pushState({}, '', '/Checkout/');
  assert.deepEqual(dom.historial.push, [], 'no llega al historial original');
  assert.equal(dom.nav.assign.at(-1), 'https://www.rosariosportwear.com/Checkout/');
  dom.window.history.replaceState({}, '', '/resena/x');
  assert.deepEqual(dom.nav.replace, ['https://www.rosariosportwear.com/resena/x']);
  dom.window.history.replaceState({}, '', '/productos?categoria=remeras'); // CouponContext y filtros
  assert.equal(dom.historial.replace.length, 1);
  assert.deepEqual(m.contadoresNavegacion(), { l1: 0, l2: 1, l3: 2, l5: 0 });
  activas = false;
  m.navegarSeguro((to) => spa.push(to), '/checkout');
  assert.equal(spa.at(-1), '/checkout', 'sin defensas: SPA como siempre');
});

test('navegación: documento contaminado por parámetros (inicial o por SPA)', async () => {
  let dom = fakeDom('https://www.rosariosportwear.com/?fbclid=abc&utm_source=fb');
  let m = await load(`export * from '@/lib/clarity/navegacionSegura';`);
  m.instalarNavegacionSegura(() => true);
  assert.equal(m.documentoContaminado(), true);
  dom = fakeDom('https://www.rosariosportwear.com/');
  m = await load(`export * from '@/lib/clarity/navegacionSegura';`);
  m.instalarNavegacionSegura(() => true);
  assert.equal(m.documentoContaminado(), false);
  dom.window.history.pushState({}, '', '/productos?q=remera');
  assert.equal(m.documentoContaminado(), true);
  assert.equal(dom.historial.push.length, 1, 'la búsqueda sigue funcionando igual');
  // Referrer con parámetros (pestaña nueva desde una página con ?fbclid= o ?q=).
  for (const [ref, esperado] of [['https://www.rosariosportwear.com/?fbclid=x', true], ['https://www.rosariosportwear.com/productos?q=hola', true], ['https://www.rosariosportwear.com/checkout', true], ['https://l.facebook.com/', false], ['https://www.google.com/', false], ['', false]]) {
    dom = fakeDom('https://www.rosariosportwear.com/producto/1');
    dom.document.referrer = ref;
    m = await load(`export * from '@/lib/clarity/navegacionSegura';`);
    m.instalarNavegacionSegura(() => true);
    assert.equal(m.documentoContaminado(), esperado, `referrer ${ref}`);
  }
});

test('navegación: L5 recarga si con Clarity presente la URL queda sensible (atrás/adelante)', async () => {
  const dom = fakeDom('https://www.rosariosportwear.com/productos');
  const m = await load(`export * from '@/lib/clarity/navegacionSegura'; export * from '@/lib/clarity/cargador';`);
  m.instalarNavegacionSegura(() => true);
  m.programarCarga('labprueba01', () => true);
  dom.loc.href = 'https://www.rosariosportwear.com/checkout';
  dom.emitir('popstate', {});
  assert.equal(dom.nav.reload, 1);
  assert.equal(m.contadoresNavegacion().l5, 1);
});

// ── orquestación completa ────────────────────────────────────────────────────
// INDEX abre la llave de la tienda (como un payload fresco con clarity "activo")
// para que las pruebas de flujo se concentren en lo suyo. INDEX_SIN_LLAVE la deja
// como arranca un documento real: cerrada hasta que llegue el payload.
const INDEX_SIN_LLAVE = `export * from '@/lib/clarity'; export * from '@/lib/clarity/cargador'; export * from '@/lib/clarity/navegacionSegura'; export * from '@/lib/clarity/llave';`;
const INDEX = `import { fijarLlaveClarity } from '@/lib/clarity/llave'; fijarLlaveClarity({ clarity: 'activo' }); ${INDEX_SIN_LLAVE}`;

test('aislamiento: fuera de la lista no instala NADA (ni historial, ni listeners)', async () => {
  for (const [href, env] of [
    ['https://indumentaria-vr.procurva.app/', ENV_OK],
    ['https://mayoristarosario.procurva.app/', ENV_OK],
    ['https://www.rosariosportwear.com/', {}],
    ['https://www.rosariosportwear.com/', { ...ENV_OK, VITE_CLARITY_ENABLED: '0' }],
  ]) {
    const dom = fakeDom(href);
    consentir(dom);
    const push = dom.window.history.pushState;
    const m = await load(INDEX, env);
    m.iniciarClarity();
    m.intentarCargaClarity(RSW);
    assert.equal(dom.window.history.pushState, push, href);
    assert.equal(Object.keys(dom.listeners).length, 0, href);
    assert.equal(dom.head.children.length, 0, href);
  }
});

test('flujo: sin consentimiento no carga; al aceptar carga; búsqueda pendiente bloquea', async () => {
  let dom = fakeDom('https://www.rosariosportwear.com/');
  let m = await load(INDEX, ENV_OK);
  m.iniciarClarity();
  m.intentarCargaClarity(RSW);
  assert.equal(dom.head.children.length, 0);
  m.aceptarClarity();
  assert.equal(dom.head.children.length, 1);

  dom = fakeDom('https://www.rosariosportwear.com/');
  consentir(dom);
  m = await load(INDEX, { ...ENV_OK, VITE_CLARITY_BUSQUEDA_RESUELTA: '' });
  m.iniciarClarity();
  m.intentarCargaClarity(RSW);
  assert.equal(dom.head.children.length, 0, 'busqueda_pendiente');
  assert.equal(m.clarityDisponibleEnEsteHost(), false);
});

test('flujo: otra empresa en un host permitido no carga; automatización no carga', async () => {
  let dom = fakeDom('https://www.rosariosportwear.com/');
  consentir(dom);
  let m = await load(INDEX, ENV_OK);
  m.iniciarClarity();
  m.intentarCargaClarity(OTRA);
  assert.equal(dom.head.children.length, 0);
  dom = fakeDom('https://www.rosariosportwear.com/', { webdriver: true });
  consentir(dom);
  m = await load(INDEX, ENV_OK);
  m.iniciarClarity();
  m.intentarCargaClarity(RSW);
  assert.equal(dom.head.children.length, 0);
});

test('flujo: llegada desde anuncio (fbclid) no carga en ese documento, ni después de navegar', async () => {
  const dom = fakeDom('https://www.rosariosportwear.com/?fbclid=IwAR123&utm_source=facebook');
  consentir(dom);
  const m = await load(INDEX, ENV_OK);
  m.iniciarClarity();
  m.intentarCargaClarity(RSW);
  dom.window.history.pushState({}, '', '/producto/1');
  m.intentarCargaClarity(RSW);
  assert.equal(dom.head.children.length, 0);
  assert.equal(globalThis.window.__pcClarityDiag.motivo, 'contaminado');
});

test('flujo: en ruta excluida no carga; rechazo con Clarity presente recarga', async () => {
  let dom = fakeDom('https://www.rosariosportwear.com/checkout');
  consentir(dom);
  let m = await load(INDEX, ENV_OK);
  m.iniciarClarity();
  m.intentarCargaClarity(RSW);
  assert.equal(dom.head.children.length, 0);

  dom = fakeDom('https://www.rosariosportwear.com/');
  consentir(dom);
  m = await load(INDEX, ENV_OK);
  m.iniciarClarity();
  m.intentarCargaClarity(RSW);
  assert.equal(dom.head.children.length, 1);
  m.rechazarClarity();
  assert.equal(dom.nav.reload, 1);
  assert.match(dom.mapa.get('pc_consent'), /"denied"/);
});

test('flujo: revocación en otra pestaña y página restaurada (bfcache) recargan', async () => {
  let dom = fakeDom('https://www.rosariosportwear.com/');
  consentir(dom);
  let m = await load(INDEX, ENV_OK);
  m.iniciarClarity();
  m.intentarCargaClarity(RSW);
  consentir(dom, 'denied');
  dom.emitir('storage', { key: 'pc_consent' });
  assert.equal(dom.nav.reload, 1, 'otra pestaña');

  dom = fakeDom('https://www.rosariosportwear.com/');
  consentir(dom);
  m = await load(INDEX, ENV_OK);
  m.iniciarClarity();
  m.intentarCargaClarity(RSW);
  dom.emitir('pageshow', { persisted: false });
  assert.equal(dom.nav.reload, 0);
  consentir(dom, 'granted', Date.now() - 200 * 864e5); // venció mientras estaba en caché
  dom.emitir('pageshow', { persisted: true });
  assert.equal(dom.nav.reload, 1, 'bfcache');
});

test('newsletter: espera al aviso de privacidad y nunca abren juntos', async () => {
  fakeDom();
  const m = await load(`export * from '@/lib/clarity/avisoPrivacidad';`);
  assert.equal(m.avisoPrivacidadVisible(), false);
  let abiertos = 0;
  m.marcarAvisoPrivacidad(true);
  m.alCerrarAvisoPrivacidad(() => abiertos++);
  assert.equal(abiertos, 0);
  m.marcarAvisoPrivacidad(false);
  assert.equal(abiertos, 1);
  m.marcarAvisoPrivacidad(false);
  assert.equal(abiertos, 1, 'una sola vez');
});

// ── Aviso V2 (CLARITY-1C.3) ──────────────────────────────────────────────────
test('aviso: el pie reabre el aviso; la baja deja de escuchar', async () => {
  fakeDom();
  const m = await load(`export * from '@/lib/clarity/avisoPrivacidad';`);
  let pedidos = 0;
  const baja = m.alPedirPreferencias(() => pedidos++);
  m.abrirPreferenciasPrivacidad();
  assert.equal(pedidos, 1);
  baja();
  m.abrirPreferenciasPrivacidad();
  assert.equal(pedidos, 1);
});

test('aviso: "Tu elección actual" sólo con una elección vigente, con su fecha', async () => {
  const dom = fakeDom();
  const m = await load(`export * from '@/lib/clarity/consentimiento';`);
  assert.equal(m.leerEleccion('comportamiento'), null);
  const ts = Date.now() - 864e5;
  consentir(dom, 'denied', ts);
  assert.deepEqual(m.leerEleccion('comportamiento'), { estado: 'denied', ts });
  consentir(dom, 'granted', Date.now() - 183 * 864e5);
  assert.equal(m.leerEleccion('comportamiento'), null, 'vencida: se vuelve a preguntar');
});

test('aviso: corresponde sólo en el host del piloto, fuera de checkout, reseñas y vista previa', async () => {
  const casos = [
    ['https://www.rosariosportwear.com/', ENV_OK, true],
    ['https://www.rosariosportwear.com/producto/1?color=rojo', ENV_OK, true],
    ['https://www.rosariosportwear.com/checkout', ENV_OK, false],
    ['https://www.rosariosportwear.com/Checkout/success', ENV_OK, false],
    ['https://www.rosariosportwear.com/resena', ENV_OK, false],
    ['https://www.rosariosportwear.com/?pc_preview=1', ENV_OK, false],
    ['https://indumentaria-vr.procurva.app/', ENV_OK, false],
    ['https://www.rosariosportwear.com/', {}, false],
    ['https://www.rosariosportwear.com/', { ...ENV_OK, VITE_CLARITY_BUSQUEDA_RESUELTA: '' }, false],
  ];
  for (const [href, env, esperado] of casos) {
    fakeDom(href);
    const m = await load(INDEX, env);
    assert.equal(m.avisoCorresponde(new URL(href).pathname), esperado, `${href} ${JSON.stringify(env).slice(0, 40)}`);
  }
});

// ── D11: etiquetas (CLARITY-1B) ──────────────────────────────────────────────
test('etiquetas: tienda, modalidad, plantilla y tipo de página con valores controlados', async () => {
  fakeDom();
  const m = await load(`export * from '@/lib/clarity/etiquetas';`);
  assert.equal(m.etiquetaTienda('rosariosportwear'), 'rosariosportwear');
  for (const malo of ['Rosario Sportwear', 'a/b', 'https://x.com', '', null, 'x'.repeat(60), 'juan@mail.com']) assert.equal(m.etiquetaTienda(malo), 'otra', String(malo));
  assert.equal(m.etiquetaModalidad('retail'), 'minorista');
  assert.equal(m.etiquetaModalidad('wholesale'), 'mayorista');
  assert.equal(m.etiquetaModalidad('cualquiera'), 'otra');
  assert.deepEqual(m.etiquetasPlantilla({ id: 'atelier', version: 2 }), { plantilla: 'atelier', plantilla_version: '2' });
  for (const t of [null, { id: 'Atelier Pro', version: 1 }, { id: 'atelier', version: 0 }, { id: 'atelier', version: 1.5 }, { id: 'x', version: '2' }])
    assert.deepEqual(m.etiquetasPlantilla(t), { plantilla: 'ninguna', plantilla_version: 'ninguna' });
  const casos = { '/': 'inicio', '/productos': 'listado', '/Productos/': 'listado', '/producto/abc': 'producto', '/categorias': 'categorias', '/categoria/remeras': 'categoria', '/promo/x': 'promo', '/pagina/cambios': 'pagina', '/carrito': 'carrito', '/checkout': 'otra', '/producto/a/b': 'otra', '/cualquier/cosa': 'otra' };
  for (const [p, t] of Object.entries(casos)) assert.equal(m.etiquetaTipoPagina(p), t, p);
});

test('etiquetas: canal por categorías, sin identificadores ni texto del toque', async () => {
  fakeDom();
  const m = await load(`export * from '@/lib/clarity/etiquetas';`);
  const ahora = Date.now();
  const at = new Date(ahora - 3600e3).toISOString();
  const casos = [
    [null, 'directo'],
    [{ at, fbclid: 'IwAR-secreto' }, 'pago'],
    [{ at, gclid: 'Cj0-secreto', utm_source: 'google' }, 'pago'],
    [{ at, utm_source: 'facebook', utm_medium: 'paid_social' }, 'pago'],
    [{ at, utm_source: 'newsletter', utm_medium: 'email' }, 'email'],
    [{ at, utm_source: 'ig', utm_medium: 'bio' }, 'social'],
    [{ at, utm_source: 'instagram' }, 'social'],
    [{ at, referrer: 'l.instagram.com' }, 'social'],
    [{ at, referrer: 'www.google.com.ar' }, 'buscador'],
    [{ at, referrer: 'blog.ejemplo.com' }, 'referido'],
    [{ at, utm_source: 'volante-local', utm_campaign: 'verano' }, 'campana'],
    [{ at: new Date(ahora - 30 * 864e5).toISOString(), fbclid: 'x' }, 'directo'],
    [{ at: 'no-fecha', fbclid: 'x' }, 'directo'],
  ];
  const permitidos = new Set(['directo', 'buscador', 'social', 'pago', 'email', 'referido', 'campana']);
  for (const [toque, esperado] of casos) {
    const c = m.canalDesdeToque(toque, ahora);
    assert.equal(c, esperado, JSON.stringify(toque));
    assert.ok(permitidos.has(c));
  }
});

test('etiquetas: se envían al inyectar y al navegar sólo cambia tipo_pagina; nunca valores fuera de lista', async () => {
  const dom = fakeDom('https://www.rosariosportwear.com/producto/1');
  consentir(dom);
  dom.mapa.set('pc_attr_last', JSON.stringify({ at: new Date().toISOString(), fbclid: 'IwAR-SECRETO', utm_campaign: 'texto libre' }));
  const m = await load(INDEX, ENV_OK);
  m.iniciarClarity();
  const datos = { slug: 'rosariosportwear', storeType: 'retail', template: null, pathname: '/producto/1' };
  m.intentarCargaClarity(RSW, datos);
  const sets = () => dom.window.clarity.q.filter((a) => a[0] === 'set');
  assert.deepEqual(sets(), [
    ['set', 'tienda', 'rosariosportwear'], ['set', 'modalidad', 'minorista'], ['set', 'plantilla', 'ninguna'],
    ['set', 'plantilla_version', 'ninguna'], ['set', 'tipo_pagina', 'producto'], ['set', 'canal', 'pago'],
  ]);
  dom.window.history.pushState({}, '', '/carrito');
  m.intentarCargaClarity(RSW, { ...datos, pathname: '/carrito' });
  assert.deepEqual(sets().slice(6), [['set', 'tipo_pagina', 'carrito']]);
  assert.ok(!JSON.stringify(dom.window.clarity.q).includes('SECRETO'));
  assert.ok(!JSON.stringify(dom.window.clarity.q).includes('texto libre'));
});

test('precarga del checkout: sólo con defensas activas', async () => {
  let dom = fakeDom('https://www.rosariosportwear.com/');
  let m = await load(INDEX, ENV_OK);
  assert.equal(m.defensasActivasAhora(), false, 'sin consentimiento');
  consentir(dom);
  assert.equal(m.defensasActivasAhora(), true);
  dom = fakeDom('https://indumentaria-vr.procurva.app/');
  consentir(dom);
  m = await load(INDEX, ENV_OK);
  assert.equal(m.defensasActivasAhora(), false, 'otro host');
  dom = fakeDom('https://www.rosariosportwear.com/');
  consentir(dom);
  m = await load(INDEX, { ...ENV_OK, VITE_CLARITY_BUSQUEDA_RESUELTA: '' });
  assert.equal(m.defensasActivasAhora(), false, 'búsqueda pendiente');
});

// ── CLARITY-1C.2 · lista completa de parámetros sensibles ───────────────────
// 13 cargados en el panel + 37 agregados (50, el máximo de Clarity) + 15 que
// quedan sólo en el código. El panel distingue mayúsculas; el código no.
const SENSIBLES_PANEL = ['q', 'fbclid', 'gclid', 'gbraid', 'wbraid', 'msclkid', 'ttclid', 'dclid', 'twclid', 'srsltid', 'coupon', 'email', 'token',
  'gclsrc', '_gl', 'igshid', 'li_fat_id', 'epik', 'sccid', 'irclickid', 'rb_clickid', 'yclid', 'utm_term', 'utm_content',
  'mc_eid', '_kx', '_hsenc', '_hsmi', 'mkt_tok', 'mail', 'phone', 'tel', 'telefono', 'dni', 'cuit', 'name', 'nombre'];
const SENSIBLES_SOLO_CODIGO = ['order', 'total', 'transfer', 'method', 'payment_id', 'collection_id', 'collection_status', 'preference_id',
  'external_reference', 'merchant_order_id', 'status', 'payment_type', 'pc_preview', 'preview', 'pc_template'];
const TODOS_SENSIBLES = [...SENSIBLES_PANEL, ...SENSIBLES_SOLO_CODIGO];
const variantes = (n) => [...new Set([n, n.toUpperCase(), n.charAt(0).toUpperCase() + n.slice(1), n.replace(/[a-z]/g, (c, i) => (i % 2 ? c.toUpperCase() : c))])];
const BENIGNOS = ['utm_source', 'utm_medium', 'utm_campaign', 'color', 'seccion', 'categoria', 'orden', 'gad_source', 'page'];

test('parámetros 1C.2: los 52 sensibles en todas sus variantes de mayúsculas, en query y en hash', async () => {
  const { tieneParametroSensible, urlSensible } = await load(`export * from '@/lib/clarity/rutas';`);
  assert.equal(TODOS_SENSIBLES.length, 52);
  for (const n of TODOS_SENSIBLES) for (const v of variantes(n)) {
    assert.equal(tieneParametroSensible(`?${v}=ZQX`), true, `query ${v}`);
    assert.equal(tieneParametroSensible(`?color=negro&${v}=ZQX`), true, `query mezclada ${v}`);
    assert.equal(tieneParametroSensible(`?${v}`), true, `sin valor ${v}`);
    assert.equal(tieneParametroSensible('', `#${v}=ZQX`), true, `hash ${v}`);
    assert.equal(urlSensible(new URL(`https://www.rosariosportwear.com/producto/1?${encodeURIComponent(v)}=ZQX`)), true, `url ${v}`);
  }
  for (const n of BENIGNOS) assert.equal(tieneParametroSensible(`?${n}=x`), false, `benigno ${n}`);
});

test('parámetros 1C.2: referrer con cualquier sensible (cualquier mayúscula) contamina el documento', async () => {
  for (const n of TODOS_SENSIBLES) for (const v of variantes(n)) {
    for (const origen of ['https://www.rosariosportwear.com/productos', 'https://otro-sitio.example/landing']) {
      const dom = fakeDom('https://www.rosariosportwear.com/producto/1');
      dom.document.referrer = `${origen}?${encodeURIComponent(v)}=ZQX`;
      const m = await load(`export * from '@/lib/clarity/navegacionSegura';`);
      m.instalarNavegacionSegura(() => true);
      assert.equal(m.documentoContaminado(), true, `referrer ${origen} ${v}`);
    }
  }
  const dom = fakeDom('https://www.rosariosportwear.com/producto/1');
  dom.document.referrer = 'https://www.rosariosportwear.com/productos?utm_source=meta&color=negro';
  const m = await load(`export * from '@/lib/clarity/navegacionSegura';`);
  m.instalarNavegacionSegura(() => true);
  assert.equal(m.documentoContaminado(), false, 'referrer benigno');
});

test('parámetros 1C.2: con Clarity ya cargado, pushState/replaceState a URL sensible pasa a carga completa', async () => {
  for (const n of TODOS_SENSIBLES) for (const v of variantes(n)) {
    for (const metodo of ['pushState', 'replaceState']) {
      const dom = fakeDom('https://www.rosariosportwear.com/productos');
      const m = await load(`export * from '@/lib/clarity/navegacionSegura'; export * from '@/lib/clarity/cargador';`);
      m.instalarNavegacionSegura(() => true);
      m.programarCarga('labprueba01', () => true);
      assert.equal(m.clarityPresente(), true);
      const destino = `/productos?${encodeURIComponent(v)}=ZQX`;
      dom.window.history[metodo]({}, '', destino);
      const lista = metodo === 'pushState' ? dom.historial.push : dom.historial.replace;
      assert.equal(lista.length, 0, `${metodo} ${v}: no entra al historial del documento grabado`);
      const salida = metodo === 'pushState' ? dom.nav.assign : dom.nav.replace;
      assert.deepEqual(salida, [`https://www.rosariosportwear.com${destino}`], `${metodo} ${v}: carga completa`);
      assert.equal(m.documentoContaminado(), true);
    }
  }
  // Sin Clarity presente la tienda navega igual que siempre (sólo marca el documento).
  const dom = fakeDom('https://www.rosariosportwear.com/productos');
  const m = await load(`export * from '@/lib/clarity/navegacionSegura'; export * from '@/lib/clarity/cargador';`);
  m.instalarNavegacionSegura(() => true);
  dom.window.history.pushState({}, '', '/productos?q=remera');
  assert.equal(dom.historial.push.length, 1);
  assert.deepEqual(dom.nav.assign, []);
  // Con Clarity presente, parámetros benignos siguen por SPA.
  const dom2 = fakeDom('https://www.rosariosportwear.com/productos');
  const m2 = await load(`export * from '@/lib/clarity/navegacionSegura'; export * from '@/lib/clarity/cargador';`);
  m2.instalarNavegacionSegura(() => true);
  m2.programarCarga('labprueba01', () => true);
  dom2.window.history.pushState({}, '', '/productos?categoria=remeras&orden=precio&utm_source=meta');
  dom2.window.history.replaceState({}, '', '/productos?color=negro');
  assert.equal(dom2.historial.push.length, 1);
  assert.equal(dom2.historial.replace.length, 1);
  assert.deepEqual([...dom2.nav.assign, ...dom2.nav.replace], []);
});

test('parámetros 1C.2: atrás/adelante a una URL sensible con Clarity presente recarga (L5)', async () => {
  for (const n of TODOS_SENSIBLES) for (const v of [n, n.toUpperCase()]) {
    const dom = fakeDom('https://www.rosariosportwear.com/productos');
    const m = await load(`export * from '@/lib/clarity/navegacionSegura'; export * from '@/lib/clarity/cargador';`);
    m.instalarNavegacionSegura(() => true);
    m.programarCarga('labprueba01', () => true);
    dom.loc.href = `https://www.rosariosportwear.com/producto/1?${encodeURIComponent(v)}=ZQX`;
    dom.emitir('popstate', {});
    assert.equal(dom.nav.reload, 1, `popstate ${v}`);
  }
});

test('parámetros 1C.2: los 15 fuera del panel, en accesos inesperados fuera de checkout y vista previa, no cargan Clarity', async () => {
  const RUTAS = ['/', '/producto/1', '/productos', '/categorias', '/carrito', '/pagina/nosotros'];
  for (const n of SENSIBLES_SOLO_CODIGO) for (const v of [n, n.toUpperCase(), n.charAt(0).toUpperCase() + n.slice(1)]) for (const r of RUTAS) {
    // pc_preview/preview con un valor distinto de "1" NO es vista previa: el bloqueo es por parámetro.
    const valor = /^(pc_preview|preview)$/i.test(n) ? 'abc' : 'ZQX';
    const dom = fakeDom(`https://www.rosariosportwear.com${r}?${encodeURIComponent(v)}=${valor}`);
    consentir(dom);
    const m = await load(INDEX, ENV_OK);
    m.iniciarClarity();
    m.intentarCargaClarity(RSW);
    dom.window.history.pushState({}, '', '/producto/2');
    m.intentarCargaClarity(RSW);
    assert.equal(dom.head.children.length, 0, `${r}?${v}`);
    assert.equal(globalThis.window.__pcClarityDiag.motivo, 'contaminado', `${r}?${v}`);
  }
  // Variantes que tampoco son vista previa válida.
  for (const q of ['?PC_PREVIEW=1', '?Preview=1', '?preview=true', '?pc_template=atelier']) {
    const dom = fakeDom(`https://www.rosariosportwear.com/${q}`);
    consentir(dom);
    const m = await load(INDEX, ENV_OK);
    m.iniciarClarity();
    m.intentarCargaClarity(RSW);
    assert.equal(dom.head.children.length, 0, q);
  }
  // Llegada a una SPA ya grabando: ningún nombre de los 15 entra al documento.
  for (const n of SENSIBLES_SOLO_CODIGO) {
    const dom = fakeDom('https://www.rosariosportwear.com/');
    consentir(dom);
    const m = await load(INDEX, ENV_OK);
    m.iniciarClarity();
    m.intentarCargaClarity(RSW);
    assert.equal(dom.head.children.length, 1, 'Clarity cargó');
    dom.window.history.pushState({}, '', `/producto/1?${n.toUpperCase()}=ZQX`);
    assert.equal(dom.historial.push.length, 0, n);
    assert.equal(dom.nav.assign.length, 1, n);
  }
});

// ── Apagado de emergencia: llave de la tienda (CLARITY-1C.4) ────────────────
test('llave: cerrada por defecto; sólo "activo" exacto la abre; un error sólo la cierra', async () => {
  fakeDom();
  const m = await load(`export * from '@/lib/clarity/llave';`);
  assert.equal(m.estadoLlaveClarity(), 'sin_respuesta');
  assert.equal(m.llaveClarityAbierta(), false);
  for (const v of [null, undefined, {}, { clarity: true }, { clarity: 'Activo' }, { clarity: 'activo ' }, { clarity: 1 }, 'activo', []]) {
    m.fijarLlaveClarity(v);
    assert.equal(m.llaveClarityAbierta(), false, JSON.stringify(v));
  }
  m.fijarLlaveClarity({ clarity: 'activo', otro: 1 });
  assert.equal(m.llaveClarityAbierta(), true);
  m.cerrarLlaveClarity();
  assert.equal(m.estadoLlaveClarity(), 'cerrada');
  const raro = new Proxy({}, { get() { throw new Error('x'); } });
  m.fijarLlaveClarity(raro);
  assert.equal(m.llaveClarityAbierta(), false, 'payload que explota: cerrada');
});

test('llave: sin respuesta todavía (sólo caché) no carga; el payload fresco con "activo" carga', async () => {
  const dom = fakeDom('https://www.rosariosportwear.com/');
  consentir(dom);
  const m = await load(INDEX_SIN_LLAVE, ENV_OK);
  m.iniciarClarity();
  m.intentarCargaClarity(RSW); // status 'ready' por la caché de sessionStorage
  assert.equal(dom.head.children.length, 0);
  assert.equal(dom.window.__pcClarityDiag.motivo, 'llave_cerrada');
  assert.equal(dom.window.__pcClarityDiag.llave, 'sin_respuesta');
  m.fijarLlaveClarity({ clarity: 'activo' }); // llega la revalidación
  assert.equal(dom.head.children.length, 1, 'carga sin esperar otro cambio de ruta');
  assert.equal(dom.window.__pcClarityDiag.llave, 'activa');
});

test('llave: campo ausente, otro valor o RPC caída no cargan, ni al navegar ni al aceptar', async () => {
  for (const cierre of [(m) => m.fijarLlaveClarity({}), (m) => m.fijarLlaveClarity({ clarity: 'apagado' }), (m) => m.cerrarLlaveClarity()]) {
    const dom = fakeDom('https://www.rosariosportwear.com/');
    const m = await load(INDEX_SIN_LLAVE, ENV_OK);
    m.iniciarClarity();
    cierre(m);
    m.intentarCargaClarity(RSW);
    m.aceptarClarity();
    dom.loc.href = 'https://www.rosariosportwear.com/productos';
    m.intentarCargaClarity(RSW);
    assert.equal(dom.head.children.length, 0);
    assert.equal(dom.window.__pcClarityDiag.motivo, 'llave_cerrada');
    assert.equal(dom.nav.reload, 0, 'sin Clarity presente no recarga');
  }
});

test('llave: cerrarla con Clarity presente avisa la revocación, borra cookies y recarga', async () => {
  const dom = fakeDom('https://www.rosariosportwear.com/');
  consentir(dom);
  const m = await load(INDEX_SIN_LLAVE, ENV_OK);
  m.iniciarClarity();
  m.fijarLlaveClarity({ clarity: 'activo' });
  m.intentarCargaClarity(RSW);
  assert.equal(dom.head.children.length, 1);
  m.fijarLlaveClarity({ clarity: 'apagado' });
  assert.equal(dom.nav.reload, 1);
  assert.ok(dom.window.clarity.q.map((a) => JSON.stringify(a)).includes(JSON.stringify(['consent', false])));
  assert.ok(dom.cookies.some((c) => c.startsWith('_clck=;')));
});

test('llave: en un host fuera de la lista la llave abierta no hace nada', async () => {
  const dom = fakeDom('https://indumentaria-vr.procurva.app/');
  consentir(dom);
  const m = await load(INDEX_SIN_LLAVE, ENV_OK);
  m.iniciarClarity();
  m.fijarLlaveClarity({ clarity: 'activo' });
  m.intentarCargaClarity(OTRA);
  assert.equal(dom.head.children.length, 0);
  assert.equal(dom.window.__pcClarityDiag, undefined);
});
