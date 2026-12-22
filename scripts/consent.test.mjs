// LEG B2 · Gestor universal de consentimiento (navegador). Sin red, sin navegador.
//
// Corre con `npm run test:consent`. Mismo patrón que clarity.test.mjs: se empaqueta
// con el esbuild de Vite y se ejecuta sobre un DOM simulado.
//
// Lo que garantiza:
//   1. Techo de build: apagado por defecto. Apagado, nada cambia: ninguna
//      consulta, todo permitido, los cuerpos de los eventos son los de siempre.
//   2. Antes de conocer el modo no sale nada; al resolverse, sale lo que esperaba.
//   3. Matriz modo × categoría × elección para cada emisor: analítica propia,
//      Conversions API (track-event), atribución, Meta Pixel, etiqueta de Google.
//   4. `pc_consent`: migra de 1 a 2 sin perder la elección ni la fecha de Clarity;
//      Clarity lee y escribe sobre el formato 2 sin degradarlo.
//   5. Registro y vínculo con el pedido: sólo host, id seudónimo, versión,
//      categorías y origen. Ningún dato personal.
//   6. Falla cerrado sólo con un modo activo conocido; si no, la tienda queda como siempre.
//   7. Revocar borra lo guardado por la categoría.
//   8. Guardas estáticas: una sola capa para todas las plantillas; los scripts
//      de terceros declaran el consentimiento antes de inicializarse.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/consent-test');
let n = 0;

const ENTRADA = `
export * as estado from '@/lib/consent/estado';
export * as bandera from '@/lib/consent/bandera';
export * as limpieza from '@/lib/consent/limpieza';
export * as tracking from '@/lib/tracking';
export * as server from '@/lib/serverEvents';
export * as attr from '@/lib/attribution';
export * as meta from '@/lib/metaPixel';
export * as google from '@/lib/googleTag';
export * as almacen from '@/lib/clarity/consentimiento';
export * as token from '@/lib/legal/tokenVerificacion';
`;

async function load(env = {}) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const outfile = resolve(CACHE_DIR, `m-${process.pid}-${n++}.mjs`);
  await build({
    stdin: { contents: ENTRADA, resolveDir: repoRoot, loader: 'ts', sourcefile: 'entry.ts' },
    bundle: true, platform: 'node', format: 'esm', outfile, packages: 'external',
    alias: { '@': resolve(repoRoot, 'src') },
    define: { 'import.meta.env': JSON.stringify({ VITE_SUPABASE_URL: 'http://supabase.mock.test', VITE_SUPABASE_ANON_KEY: 'mock', ...env }) },
    plugins: [{
      name: 'sin-cliente',
      setup(b) {
        b.onResolve({ filter: /lib\/supabase$/ }, () => ({ path: 'supabase-stub', namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
          contents: `export const supabase = { functions: { invoke: (fn, o) => { globalThis.__invocado.push({ fn, body: o.body }); return Promise.resolve({}); } } };`,
          loader: 'js',
        }));
      },
    }],
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

// ── DOM simulado mínimo ──────────────────────────────────────────────────────
function fakeDom(href = 'https://tienda.test/?utm_source=ig&fbclid=ABC') {
  const loc = new URL(href);
  const mk = () => {
    const m = new Map();
    return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  };
  const local = mk();
  const sesion = mk();
  const cookies = new Map();
  const listeners = {};
  const fetches = [];
  let responder = () => ({ ok: true, json: async () => null });
  globalThis.__invocado = [];
  const document = {
    referrer: '',
    get cookie() { return [...cookies].map(([k, v]) => `${k}=${v}`).join('; '); },
    set cookie(s) {
      const [par, ...resto] = String(s).split(';');
      const [k, v] = par.split('=');
      if (/expires=Thu, 01 Jan 1970/.test(resto.join(';'))) cookies.delete(k.trim());
      else cookies.set(k.trim(), v);
    },
  };
  const window = {
    location: loc, localStorage: local, sessionStorage: sesion, document,
    addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); },
    removeEventListener: () => {},
    setTimeout: (fn, ms) => setTimeout(fn, ms).unref(), clearTimeout: (t) => clearTimeout(t),
    history: { state: null, replaceState() {} },
  };
  window.parent = window;
  globalThis.window = window;
  globalThis.document = document;
  globalThis.localStorage = local;
  globalThis.sessionStorage = sesion;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'UA de prueba' } });
  globalThis.fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    fetches.push({ url: String(url), body, keepalive: init?.keepalive === true });
    return responder(String(url), body);
  };
  return {
    local, sesion, cookies, fetches, window,
    responder: (fn) => { responder = fn; },
    emitir: (t, e) => (listeners[t] || []).forEach((fn) => fn(e)),
    rpc: (nombre) => fetches.filter((f) => f.url.endsWith(`/rpc/${nombre}`)),
    funcion: (nombre) => fetches.filter((f) => f.url.endsWith(`/functions/v1/${nombre}`)),
  };
}

const tick = () => new Promise((r) => setTimeout(r, 5));
const CONFIG = (modo, extra = {}) => ({ gestor: modo !== 'apagado', modo, version: 2, vigencia_dias: 182, categorias: ['analitica', 'comportamiento', 'publicidad'], analitica_propia: 'requiere_consentimiento', ...extra });
const ON = { VITE_LEG_CONSENT: '1' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TENANT = { companyId: 'c1', channel: 'minorista', slug: 'prueba' };

/** Build prendido, con el servidor respondiendo `modo`, ya resuelto. */
async function conModo(modo, extra = {}, href, emisores = true) {
  const dom = fakeDom(href);
  dom.responder((url) => ({ ok: true, json: async () => (url.endsWith('/rpc/leg_consent_config') ? CONFIG(modo, extra) : { ok: true }) }));
  const m = await load(ON);
  m.estado.iniciarConsentimiento();
  await tick();
  // En la tienda lo hace components/Analytics después de instalar los scripts.
  if (emisores) m.estado.marcarEmisoresListos();
  return { dom, m };
}

// ── 1. Techo de build ────────────────────────────────────────────────────────
test('bandera: apagada por defecto; sólo "1" la prende', async () => {
  fakeDom();
  assert.equal((await load()).bandera.CONSENT_ENABLED, false);
  assert.equal((await load({ VITE_LEG_CONSENT: 'true' })).bandera.CONSENT_ENABLED, false);
  assert.equal((await load(ON)).bandera.CONSENT_ENABLED, true);
});

test('piloto: otros dominios no consultan ni esperan para emitir, incluso con nombres parecidos', async () => {
  for (const h of ['otra.test', 'tienda.test.otra.test', 'mitienda.test']) {
    const dom = fakeDom('https://' + h + '/?fbclid=ABC');
    const m = await load({ ...ON, VITE_LEG_CONSENT_HOSTS: 'tienda.test, piloto.procurva.app' });
    m.estado.iniciarConsentimiento();
    let n = 0;
    m.estado.alResolverConsentimiento(() => n++);
    m.estado.alInstalarEmisores(() => n++);
    assert.equal(n, 2);
    assert.equal(dom.fetches.length, 0);
    assert.equal(m.estado.modoConsentimiento(), 'apagado');
  }
});

test('piloto: incluye aliases exactos y una falla inicial no autoriza medición', async () => {
  for (const h of ['tienda.test','www.tienda.test','piloto.procurva.app']) {
    const dom = fakeDom('https://' + h);
    const m = await load({ ...ON, VITE_LEG_CONSENT_HOSTS: 'WWW.TIENDA.TEST, piloto.procurva.app' });
    m.estado.iniciarConsentimiento();
    assert.equal(m.estado.permitido('publicidad'), false);
    await tick();
    assert.equal(dom.rpc('leg_consent_config').length, 1);
    assert.equal(m.estado.permitido('analitica'), false);
    assert.equal(m.estado.permitido('publicidad'), false);
  }
});

test('piloto: una lista inválida o un modo activo previo nunca saltean la consulta', async () => {
  for (const lista of ['*.test', 'https://otra.test', 'otra.test']) {
    const dom = fakeDom();
    if (lista === 'otra.test') dom.local.setItem('pc_consent_modo', 'activo');
    const m = await load({ ...ON, VITE_LEG_CONSENT_HOSTS: lista });
    m.estado.iniciarConsentimiento();
    assert.equal(dom.rpc('leg_consent_config').length, 1);
    await tick();
  }
});

test('build apagado: sin consultas, todo permitido, sin gestor, y los cuerpos de siempre', async () => {
  const dom = fakeDom();
  const m = await load();
  m.estado.iniciarConsentimiento();
  await tick();
  assert.equal(dom.rpc('leg_consent_config').length, 0, 'no consulta al servidor');
  assert.equal(m.estado.consentimientoResuelto(), true);
  assert.equal(m.estado.modoConsentimiento(), 'apagado');
  assert.equal(m.estado.permitido('analitica'), true);
  assert.equal(m.estado.permitido('publicidad'), true);
  assert.equal(m.estado.gestorDisponible(), false);
  assert.equal(m.estado.idConsentimiento(), undefined);

  // Atribución: se guarda al instante, como siempre.
  m.attr.captureAttribution();
  assert.match(dom.local.getItem('pc_attr_last'), /"fbclid":"ABC"/);

  // Analítica propia: mismo cuerpo que antes de B2 (claves y orden).
  m.tracking.setTrackingTenant(TENANT);
  m.tracking.track('page_view', { metadata: { a: 1 } });
  const [ev] = dom.funcion('storefront-track');
  assert.deepEqual(Object.keys(ev.body), ['event_type', 'session_id', 'visitor_id', 'channel', 'company_slug', 'metadata']);
  assert.equal(ev.body.visitor_id, dom.local.getItem('pc_vid'));
  assert.equal(ev.keepalive, true);

  // Conversions API: mismo cuerpo, sin consent_id.
  m.server.sendServerEvent({ companyId: 'c1', eventId: 'e1', eventName: 'AddToCart' });
  const [inv] = globalThis.__invocado;
  assert.equal(inv.fn, 'track-event');
  assert.equal(inv.body.fbclid, 'ABC');
  assert.equal('consent_id' in inv.body, false);

  // Guardar una elección o vincular un pedido no hace nada.
  m.estado.guardarEleccion({ analitica: true, publicidad: true, comportamiento: true }, 'aviso');
  m.estado.vincularPedidoConsentimiento('11111111-1111-4111-8111-111111111111');
  assert.equal(dom.local.getItem('pc_consent'), null);
  assert.equal(dom.fetches.filter((f) => f.url.includes('/rpc/')).length, 0);
  // El modo no deja rastro en el almacenamiento.
  assert.equal(dom.local.getItem('pc_consent_modo'), null);
});

// ── 2. Antes de conocer el modo ──────────────────────────────────────────────
test('build prendido: hasta que responde el servidor no sale nada; después sale lo que esperaba', async () => {
  const dom = fakeDom();
  let soltar;
  dom.responder(() => new Promise((r) => { soltar = () => r({ ok: true, json: async () => CONFIG('apagado') }); }));
  const m = await load(ON);
  m.estado.iniciarConsentimiento();
  assert.equal(dom.rpc('leg_consent_config').length, 1);
  assert.deepEqual(dom.rpc('leg_consent_config')[0].body, { p_host: 'tienda.test' });
  assert.equal(m.estado.consentimientoResuelto(), false);
  assert.equal(m.estado.permitido('publicidad'), false);
  assert.equal(m.estado.permitido('analitica'), false);

  m.attr.captureAttribution();
  m.tracking.setTrackingTenant(TENANT);
  m.tracking.track('page_view');
  m.server.sendServerEvent({ companyId: 'c1', eventId: 'e1', eventName: 'ViewContent' });
  assert.equal(dom.local.getItem('pc_attr_last'), null, 'la atribución espera en memoria');
  assert.equal(dom.local.getItem('pc_vid'), null);
  assert.equal(dom.funcion('storefront-track').length, 0);
  assert.equal(globalThis.__invocado.length, 0);

  soltar();
  await tick();
  assert.equal(m.estado.modoConsentimiento(), 'apagado');
  assert.match(dom.local.getItem('pc_attr_last'), /"utm_source":"ig"/);
  assert.equal(dom.funcion('storefront-track').length, 1);
  assert.equal(globalThis.__invocado.length, 1);
  assert.equal('consent_id' in dom.funcion('storefront-track')[0].body, false, 'apagado: sin consent_id');
});

test('respuesta del servidor: cualquier forma inesperada vale apagado', async () => {
  fakeDom();
  const { estado } = await load(ON);
  for (const raro of [null, undefined, [], 'x', 3, {}, { modo: 'activo' }, { gestor: true, modo: 'otro' }, { gestor: false, modo: 'activo' }]) {
    assert.equal(estado.leerConfigConsentimiento(raro).modo, 'apagado', JSON.stringify(raro));
  }
  const c = estado.leerConfigConsentimiento(CONFIG('activo', { vigencia_dias: 90, analitica_propia: 'esencial' }));
  assert.deepEqual(c, { modo: 'activo', version: 2, vigenciaMs: 90 * 86_400_000, analiticaPropia: 'esencial' });
  assert.equal(estado.leerConfigConsentimiento(CONFIG('sombra', { vigencia_dias: 9999 })).vigenciaMs, 182 * 86_400_000);
});

// ── 3. Matriz modo × categoría × elección ────────────────────────────────────
const AHORA = Date.now();
const ELECCIONES = {
  'sin elegir': null,
  concedida: { e: 'granted', ts: AHORA - 1000 },
  denegada: { e: 'denied', ts: AHORA - 1000 },
  vencida: { e: 'granted', ts: AHORA - 183 * 86_400_000 },
  futura: { e: 'granted', ts: AHORA + 3_600_000 },
  rota: { e: 'si', ts: AHORA },
};

for (const modo of ['apagado', 'sombra', 'activo']) {
  for (const categoria of ['analitica', 'publicidad']) {
    for (const [nombre, item] of Object.entries(ELECCIONES)) {
      const espera = modo !== 'activo' ? true : nombre === 'concedida';
      test(`matriz: modo ${modo} · ${categoria} · ${nombre} → ${espera ? 'sale' : 'no sale'}`, async () => {
        const { dom, m } = await conModo(modo);
        if (item) dom.local.setItem('pc_consent', JSON.stringify({ v: 2, id: '3f0e2c0a-8a51-4a43-9d0e-1b8c1f0f7a11', c: { [categoria]: item } }));
        assert.equal(m.estado.permitido(categoria), espera);
        // La otra categoría no se contagia.
        const otra = categoria === 'analitica' ? 'publicidad' : 'analitica';
        assert.equal(m.estado.permitido(otra), modo !== 'activo');
      });
    }
  }
}

test('activo con una versión que este bundle no conoce: todo denegado y sin gestor', async () => {
  const { dom, m } = await conModo('activo', { version: 4 });
  dom.local.setItem('pc_consent', JSON.stringify({ v: 2, id: '3f0e2c0a-8a51-4a43-9d0e-1b8c1f0f7a11', c: { publicidad: { e: 'granted', ts: Date.now() }, analitica: { e: 'granted', ts: Date.now() } } }));
  assert.equal(m.estado.permitido('publicidad'), false);
  assert.equal(m.estado.permitido('analitica'), false);
  assert.equal(m.estado.gestorDisponible(), false);
  assert.equal(m.estado.idConsentimiento(), undefined);
});

// ── Emisores ─────────────────────────────────────────────────────────────────
function elegir(dom, { analitica, publicidad }) {
  const it = (v) => ({ e: v ? 'granted' : 'denied', ts: Date.now() });
  dom.local.setItem('pc_consent', JSON.stringify({ v: 2, id: '3f0e2c0a-8a51-4a43-9d0e-1b8c1f0f7a11', c: { analitica: it(analitica), publicidad: it(publicidad) } }));
}

test('analítica opcional · activo: sin permiso no hay sesión ni eventos, tampoco al revocar', async () => {
  const { dom, m } = await conModo('activo');
  m.tracking.setTrackingTenant(TENANT);
  const navegar = () => ['page_view','product_view','add_to_cart','checkout_start'].forEach(t => m.tracking.track(t));
  navegar();
  elegir(dom, { analitica: false, publicidad: true });
  navegar();
  assert.equal(dom.funcion('storefront-track').length, 0);
  assert.equal(dom.local.getItem('pc_vid'), null);
  assert.equal(dom.sesion.getItem('pc_sid'), null);
  elegir(dom, { analitica: true, publicidad: false });
  navegar();
  assert.equal(dom.funcion('storefront-track').length, 4);
  const ev = dom.funcion('storefront-track').at(-1);
  assert.equal(ev.body.visitor_id, dom.local.getItem('pc_vid'));
  assert.match(ev.body.visitor_id, /^[0-9a-f-]{36}$/);
  assert.equal(ev.body.consent_id, '3f0e2c0a-8a51-4a43-9d0e-1b8c1f0f7a11');
  elegir(dom, { analitica: false, publicidad: false });
  navegar();
  assert.equal(dom.funcion('storefront-track').length, 4);
});

test('analítica propia · activo con `analitica_propia: esencial`: el id del visitante sigue como hoy', async () => {
  const { dom, m } = await conModo('activo', { analitica_propia: 'esencial' });
  m.tracking.setTrackingTenant(TENANT);
  m.tracking.track('page_view');
  assert.equal(dom.funcion('storefront-track')[0].body.visitor_id, dom.local.getItem('pc_vid'));
});

test('analítica propia · sombra: igual que hoy, más consent_id si eligió', async () => {
  const { dom, m } = await conModo('sombra');
  elegir(dom, { analitica: false, publicidad: false });
  m.tracking.setTrackingTenant(TENANT);
  m.tracking.track('page_view');
  const ev = dom.funcion('storefront-track')[0];
  assert.equal(ev.body.visitor_id, dom.local.getItem('pc_vid'));
  assert.equal(ev.body.consent_id, '3f0e2c0a-8a51-4a43-9d0e-1b8c1f0f7a11');
});

test('track-event · activo: sin publicidad ni analítica no se llama; los click-ids y las cookies sólo con publicidad', async () => {
  const { dom, m } = await conModo('activo');
  dom.cookies.set('_fbp', 'fb.1.2.3');
  const ev = { companyId: 'c1', eventId: 'e1', eventName: 'AddToCart' };

  m.server.sendServerEvent(ev);
  assert.equal(globalThis.__invocado.length, 0, 'sin elegir');
  elegir(dom, { analitica: false, publicidad: false });
  m.server.sendServerEvent(ev);
  assert.equal(globalThis.__invocado.length, 0, 'todo rechazado');

  elegir(dom, { analitica: true, publicidad: false });
  m.server.sendServerEvent(ev);
  let b = globalThis.__invocado.at(-1).body;
  assert.equal(b.consent_id, '3f0e2c0a-8a51-4a43-9d0e-1b8c1f0f7a11');
  assert.equal(b.fbclid, undefined);
  assert.equal(b.ttclid, undefined);
  assert.equal('fbp' in b, false);

  elegir(dom, { analitica: false, publicidad: true });
  m.server.sendServerEvent(ev);
  b = globalThis.__invocado.at(-1).body;
  assert.equal(b.fbclid, 'ABC');
  assert.equal(b.fbp, 'fb.1.2.3');
  assert.equal(b.consent_id, '3f0e2c0a-8a51-4a43-9d0e-1b8c1f0f7a11');
});

test('track-event · sombra: sale como hoy, con consent_id', async () => {
  const { dom, m } = await conModo('sombra');
  elegir(dom, { analitica: false, publicidad: false });
  m.server.sendServerEvent({ companyId: 'c1', eventId: 'e1', eventName: 'ViewContent' });
  const b = globalThis.__invocado[0].body;
  assert.equal(b.fbclid, 'ABC');
  assert.equal(b.consent_id, '3f0e2c0a-8a51-4a43-9d0e-1b8c1f0f7a11');
});

test('atribución · activo: no se guarda sin publicidad; si la acepta en el mismo documento, se guarda; el pedido no la lleva sin permiso', async () => {
  const { dom, m } = await conModo('activo');
  m.attr.captureAttribution();
  assert.equal(dom.local.getItem('pc_attr_last'), null);
  assert.equal(dom.local.getItem('pc_attr_first'), null);
  assert.equal(m.attr.getAttribution(), null, 'el pedido va sin atribución ni datos del navegador');
  assert.equal(m.attr.getStoredClickId('fbclid'), undefined);
  assert.deepEqual(m.attr.getMetaCookies(), {});

  m.estado.guardarEleccion({ analitica: false, publicidad: true, comportamiento: false }, 'aviso');
  assert.match(dom.local.getItem('pc_attr_last'), /"fbclid":"ABC"/);
  assert.match(dom.local.getItem('pc_attr_first'), /"utm_source":"ig"/);
  const a = m.attr.getAttribution();
  assert.equal(a.fbclid, 'ABC');
  assert.equal(a.client.ua, 'UA de prueba');
});

test('atribución · activo y rechaza: el toque nunca llega al almacenamiento', async () => {
  const { dom, m } = await conModo('activo');
  m.attr.captureAttribution();
  m.estado.guardarEleccion({ analitica: true, publicidad: false, comportamiento: false }, 'aviso');
  assert.equal(dom.local.getItem('pc_attr_last'), null);
});

test('Meta Pixel y etiqueta de Google · activo: no disparan sin su categoría aunque estén cargados', async () => {
  const { dom, m } = await conModo('activo');
  const fbq = []; const gtag = [];
  dom.window.fbq = (...a) => fbq.push(a);
  dom.window.gtag = (...a) => gtag.push(a);
  m.google.registrarEtiquetaGoogle('G-ABCD1234');

  m.meta.trackAddToCart({ contentId: 'p1', name: 'x', value: 10 }, 'e1');
  assert.equal(fbq.length + gtag.length, 0, 'sin elegir');

  elegir(dom, { analitica: true, publicidad: false });
  m.meta.trackAddToCart({ contentId: 'p1', name: 'x', value: 10 }, 'e1');
  assert.equal(fbq.length, 0);
  assert.equal(gtag.length, 1, 'GA4 (medición) sale con analítica');

  elegir(dom, { analitica: false, publicidad: true });
  m.meta.trackAddToCart({ contentId: 'p1', name: 'x', value: 10 }, 'e1');
  assert.equal(fbq.length, 1);
  assert.equal(gtag.length, 1, 'GA4 no sale sólo con publicidad');

  // Una etiqueta de anuncios pide publicidad, no analítica.
  m.google.registrarEtiquetaGoogle('AW-123456789');
  assert.equal(m.google.googlePermitido('AW-123456789'), true);
  assert.equal(m.google.googlePermitido('G-ABCD1234'), false);
  elegir(dom, { analitica: true, publicidad: false });
  assert.equal(m.google.googlePermitido('AW-123456789'), false);
  assert.equal(m.google.isGoogleTagLoaded(), false);
});

test('Meta Pixel y etiqueta de Google · los eventos previos a instalar los scripts esperan y se evalúan con la elección vigente', async () => {
  for (const [modo, esperado] of [['apagado', 1], ['sombra', 1], ['activo', 0]]) {
    const { dom, m } = await conModo(modo, {}, undefined, false);
    const fbq = []; const gtag = [];
    m.meta.trackViewContent({ contentId: 'p1', name: 'x', value: 10 }, 'e1');
    // Recién ahora Analytics instala los scripts y avisa.
    dom.window.fbq = (...a) => fbq.push(a);
    dom.window.gtag = (...a) => gtag.push(a);
    assert.equal(fbq.length + gtag.length, 0, modo + ': nada sale antes');
    m.estado.marcarEmisoresListos();
    assert.equal(fbq.length, esperado, modo);
    assert.equal(gtag.length, esperado, modo);
    m.meta.trackViewContent({ contentId: 'p1', name: 'x', value: 10 }, 'e2');
    assert.equal(fbq.length, esperado * 2, modo + ': después, en el acto');
  }
});

test('Meta Pixel y etiqueta de Google · build apagado: disparan en el acto, sin esperar a nadie', async () => {
  const dom = fakeDom();
  const m = await load();
  const fbq = [];
  dom.window.fbq = (...a) => fbq.push(a);
  m.meta.trackViewContent({ contentId: 'p1', name: 'x', value: 10 }, 'e1');
  assert.equal(fbq.length, 1);
});

test('Meta Pixel y etiqueta de Google · apagado y sombra: disparan como hoy', async () => {
  for (const modo of ['apagado', 'sombra']) {
    const { dom, m } = await conModo(modo);
    const fbq = []; const gtag = [];
    dom.window.fbq = (...a) => fbq.push(a);
    dom.window.gtag = (...a) => gtag.push(a);
    elegir(dom, { analitica: false, publicidad: false });
    m.meta.trackViewContent({ contentId: 'p1', name: 'x', value: 10 }, 'e1');
    assert.equal(fbq.length, 1, modo);
    assert.equal(gtag.length, 1, modo);
  }
});

test('Purchase del navegador · activo y todo rechazado: el pendiente se descarta sin esperar al píxel', async () => {
  const { dom, m } = await conModo('activo');
  elegir(dom, { analitica: false, publicidad: false });
  m.meta.stashPendingPurchase({ orderId: 'o1', value: 10, contentIds: ['p1'], numItems: 1 });
  assert.equal(dom.sesion.getItem('procurva_meta_pending_purchase'), null, 'sin almacenamiento al salir a la pasarela');
  assert.equal(m.meta.flushPendingPurchase(), true);
  assert.equal(dom.sesion.getItem('procurva_meta_pending_purchase'), null);
  assert.equal(dom.local.getItem('procurva_meta_tracked_purchases'), null, 'no se marca como informado');
});

test('Purchase del navegador · elegir después no recupera una compra sin permiso', async () => {
  const { dom, m } = await conModo('activo');
  const llamadas = [];
  dom.window.fbq = (...args) => llamadas.push(args);
  dom.window.gtag = (...args) => llamadas.push(args);
  m.meta.stashPendingPurchase({ orderId: 'o2', value: 10, contentIds: ['p1'], numItems: 1 });
  assert.equal(m.meta.peekPendingPurchaseOrderId(), null);
  elegir(dom, { analitica: true, publicidad: true });
  assert.equal(m.meta.flushPendingPurchase(), true);
  assert.deepEqual(llamadas, []);
  m.meta.stashPendingPurchase({ orderId: 'o3', value: 10, contentIds: ['p1'], numItems: 1 });
  assert.equal(m.meta.peekPendingPurchaseOrderId(), 'o3');
  assert.equal(m.meta.flushPendingPurchase(), true);
  assert.ok(llamadas.length > 0);
});

test('Purchase del navegador · activo respeta cada categoría al guardar y al volver del pago', async () => {
  for (const [analitica, publicidad] of [[true, false], [false, true], [true, true], [false, false]]) {
    const { dom, m } = await conModo('activo');
    const meta = [], ga = [];
    dom.window.fbq = (...args) => meta.push(args);
    dom.window.gtag = (...args) => ga.push(args);
    m.google.registrarEtiquetaGoogle('G-ABCD1234');
    elegir(dom, { analitica, publicidad });
    const pedido = { orderId: 'o4', value: 10, contentIds: ['p1'], numItems: 1 };
    m.meta.stashPendingPurchase(pedido);
    assert.equal(m.meta.peekPendingPurchaseOrderId(), analitica || publicidad ? 'o4' : null);
    assert.equal(m.meta.flushPendingPurchase(), true);
    assert.equal(meta.length, Number(publicidad));
    assert.equal(ga.length, Number(analitica));
    assert.equal(m.meta.peekPendingPurchaseOrderId(), null);
    m.meta.stashPendingPurchase({ ...pedido, orderId: 'o5' });
    elegir(dom, { analitica: false, publicidad: false });
    assert.equal(m.meta.flushPendingPurchase(), true);
    assert.equal(m.meta.peekPendingPurchaseOrderId(), null);
    assert.equal(meta.length, Number(publicidad));
    assert.equal(ga.length, Number(analitica));
  }
});

test('Purchase del navegador · apagado: espera al píxel como hoy', async () => {
  const { m } = await conModo('apagado');
  m.meta.stashPendingPurchase({ orderId: 'o1', value: 10, contentIds: ['p1'], numItems: 1 });
  assert.equal(m.meta.flushPendingPurchase(), false);
});

// ── 4. pc_consent ────────────────────────────────────────────────────────────
test('pc_consent: migra de 1 a 2 conservando la elección y la fecha de Clarity; el id es un UUID al azar y se reutiliza', async () => {
  const { dom, m } = await conModo('activo', { version: 3 });
  const tsClarity = Date.now() - 40 * 86_400_000;
  dom.local.setItem('pc_consent', JSON.stringify({ v: 1, c: { comportamiento: { e: 'granted', ts: tsClarity, aviso: 3 } } }));
  assert.equal(m.almacen.leerConsentimiento('comportamiento'), 'granted');
  assert.equal(m.estado.idConsentimiento(), undefined);

  m.estado.guardarEleccion({ analitica: true, publicidad: false, comportamiento: true }, 'aviso');
  const g = JSON.parse(dom.local.getItem('pc_consent'));
  assert.equal(g.v, 2);
  assert.match(g.id, UUID);
  assert.deepEqual(g.c.comportamiento, { e: 'granted', ts: tsClarity, aviso: 3 }, 'Clarity intacto');
  assert.equal(g.c.analitica.e, 'granted');
  assert.equal(g.c.publicidad.e, 'denied');
  assert.deepEqual(Object.keys(g).sort(), ['c', 'id', 'v']);

  m.estado.guardarEleccion({ analitica: false, publicidad: false, comportamiento: true }, 'preferencias');
  assert.equal(JSON.parse(dom.local.getItem('pc_consent')).id, g.id, 'mismo id');
});

test('pc_consent: guardar sin Clarity disponible retira la concesión previa sin inventar otra elección', async () => {
  const { dom, m } = await conModo('activo');
  m.almacen.guardarConsentimiento('comportamiento', 'granted');
  assert.equal(m.almacen.leerConsentimiento('comportamiento'), 'granted');
  m.estado.guardarEleccion({ analitica: false, publicidad: false, comportamiento: false }, 'revocacion');
  assert.equal(m.almacen.leerConsentimiento('comportamiento'), null);
  assert.equal(JSON.parse(dom.local.getItem('pc_consent')).c.comportamiento, undefined);
  assert.equal(m.almacen.leerConsentimiento('analitica'), 'denied');
});

test('pc_consent: Clarity lee el formato 2 y, al guardar, no lo degrada ni pierde el id', async () => {
  const { dom, m } = await conModo('sombra');
  m.estado.guardarEleccion({ analitica: true, publicidad: true, comportamiento: false }, 'aviso');
  const id = JSON.parse(dom.local.getItem('pc_consent')).id;
  assert.equal(m.almacen.leerConsentimiento('comportamiento'), null, 'Clarity sin elegir: falla cerrado');
  m.almacen.guardarConsentimiento('comportamiento', 'granted');
  const g = JSON.parse(dom.local.getItem('pc_consent'));
  assert.equal(g.v, 2);
  assert.equal(g.id, id);
  assert.equal(g.c.analitica.e, 'granted');
  assert.equal(m.almacen.leerConsentimiento('comportamiento'), 'granted');
});

test('pc_consent: sin gestor, Clarity sigue escribiendo el formato 1 de siempre', async () => {
  const dom = fakeDom();
  const m = await load();
  m.almacen.guardarConsentimiento('comportamiento', 'denied', 1765000000000);
  assert.equal(dom.local.getItem('pc_consent'), JSON.stringify({ v: 1, c: { comportamiento: { e: 'denied', ts: 1765000000000 } } }));
});

// ── 5. Registro y vínculo ────────────────────────────────────────────────────
test('C04 exige acuse vigente y descarta una respuesta posterior al retiro', async () => {
  const { m } = await conModo('activo', { version: 3 });
  const e = { analitica: false, publicidad: false, comportamiento: true };
  const vence = Date.now() + 360000;
  const ok = { ok:true, vence_en: new Date(vence).toISOString() };
  for (const r of [{ok:false}, {ok:true}, {ok:true,vence_en:'2000-01-01'}, null]) {
    m.estado._usarPedidoConsentimiento(async () => r);
    assert.equal(await m.estado.guardarEleccion(e,'aviso'), null);
  }
  m.estado._usarPedidoConsentimiento(async () => ok);
  assert.equal(await m.estado.guardarEleccion(e,'aviso'), vence);
  const antes = m.estado.guardarEleccion(e,'aviso');
  await m.estado.guardarEleccion({...e,comportamiento:false},'revocacion');
  assert.equal(await antes,null);
  m.almacen.guardarConsentimiento('comportamiento','granted',Date.now(),vence);
  assert.equal(m.estado.eleccionVigente('comportamiento',vence),null);
});
test('C04 v3 no registra comportamiento con aviso anterior ni en sombra', async () => {
  for (const [modo, version] of [['activo', 2], ['sombra', 3]]) {
    const { dom, m } = await conModo(modo, { version });
    assert.equal(m.estado.avisoClarityCompatible(), false);
    m.estado.guardarEleccion({ analitica: true, comportamiento: true, publicidad: false }, 'aviso');
    const { body } = dom.rpc('leg_consent_registrar')[0];
    assert.equal(body.p_version, version);
    assert.deepEqual(body.p_categorias, { analitica: true, comportamiento: false, publicidad: false });
  }
});
test('registro: sólo host, id seudónimo, versión, categorías en booleanos y origen; sobrevive a una recarga', async () => {
  const { dom, m } = await conModo('activo', { version: 3 }, 'https://Tienda.Test:8443/producto/x?email=a@b.c');
  m.estado.guardarEleccion({ analitica: true, publicidad: false, comportamiento: true }, 'preferencias');
  const [r] = dom.rpc('leg_consent_registrar');
  assert.deepEqual(Object.keys(r.body).sort(), ['p_categorias', 'p_host', 'p_origen', 'p_sujeto', 'p_version']);
  assert.equal(r.body.p_host, 'tienda.test:8443');
  assert.match(r.body.p_sujeto, UUID);
  assert.equal(r.body.p_version, 3);
  assert.deepEqual(r.body.p_categorias, { analitica: true, comportamiento: true, publicidad: false });
  assert.equal(r.body.p_origen, 'preferencias');
  assert.equal(r.keepalive, true);
  assert.equal(JSON.stringify(r.body).includes('a@b.c'), false);
});

test('registro: si el servidor falla, la elección del navegador vale igual', async () => {
  const { dom, m } = await conModo('activo');
  dom.responder(() => { throw new Error('sin red'); });
  m.estado.guardarEleccion({ analitica: true, publicidad: true, comportamiento: false }, 'aviso');
  await tick();
  assert.equal(m.estado.permitido('publicidad'), true);
});

test('vínculo con el pedido: una llamada aparte, sólo con id; no repite si ya quedó', async () => {
  const { dom, m } = await conModo('activo');
  const pedido = '11111111-1111-4111-8111-111111111111';
  m.estado.vincularPedidoConsentimiento(pedido);
  assert.equal(dom.rpc('leg_consent_vincular_pedido').length, 0, 'nunca eligió: nada que vincular');

  elegir(dom, { analitica: false, publicidad: false });
  m.estado.vincularPedidoConsentimiento('no-es-uuid');
  assert.equal(dom.rpc('leg_consent_vincular_pedido').length, 0);
  m.estado.vincularPedidoConsentimiento(pedido);
  await tick();
  const [v] = dom.rpc('leg_consent_vincular_pedido');
  assert.deepEqual(v.body, { p_host: 'tienda.test', p_sujeto: '3f0e2c0a-8a51-4a43-9d0e-1b8c1f0f7a11', p_pedido: pedido });
  m.estado.vincularPedidoConsentimiento(pedido);
  assert.equal(dom.rpc('leg_consent_vincular_pedido').length, 1, 'ya vinculado en esta pestaña');
});

// ── 6. Sin respuesta del servidor ────────────────────────────────────────────
test('el servidor no responde y no hay modo conocido: la tienda queda como siempre (apagado)', async () => {
  const dom = fakeDom();
  dom.responder(() => ({ ok: false, json: async () => ({ code: 'PGRST202' }) }));
  const m = await load(ON);
  m.estado.iniciarConsentimiento();
  await tick();
  assert.equal(m.estado.modoConsentimiento(), 'apagado');
  assert.equal(m.estado.permitido('publicidad'), true);
});

test('el servidor no responde y el último modo conocido era activo: sigue fallando cerrado', async () => {
  const { dom } = await conModo('activo');
  assert.equal(dom.local.getItem('pc_consent_modo'), 'activo');
  const guardado = dom.local.m;
  const dom2 = fakeDom();
  for (const [k, v] of guardado) dom2.local.setItem(k, v);
  dom2.responder(() => { throw new Error('sin red'); });
  const m = await load(ON);
  m.estado.iniciarConsentimiento();
  await tick();
  assert.equal(m.estado.modoConsentimiento(), 'activo');
  assert.equal(m.estado.permitido('publicidad'), false);
});

test('el servidor apaga el gestor: se olvida el modo activo', async () => {
  const { dom } = await conModo('activo');
  const dom2 = fakeDom();
  for (const [k, v] of dom.local.m) dom2.local.setItem(k, v);
  dom2.responder(() => ({ ok: true, json: async () => CONFIG('apagado') }));
  const m = await load(ON);
  m.estado.iniciarConsentimiento();
  await tick();
  assert.equal(m.estado.modoConsentimiento(), 'apagado');
  assert.equal(dom2.local.getItem('pc_consent_modo'), null);
});

test('vista previa del ERP o tienda enmarcada: apagado sin consultar', async () => {
  const dom = fakeDom();
  dom.window.parent = {};
  const m = await load(ON);
  m.estado.iniciarConsentimiento();
  await tick();
  assert.equal(dom.rpc('leg_consent_config').length, 0);
  assert.equal(m.estado.modoConsentimiento(), 'apagado');
  assert.equal(m.estado.permitido('publicidad'), false);
  assert.equal(m.estado.permitido('analitica'), false);
});

test('gestor activo: retirar en otra pestaña y vencer sin navegar revocan las etiquetas cargadas', async () => {
  for (const evento of ['storage', 'vencimiento']) {
    const { dom, m } = await conModo('activo', { vigencia_dias: 30 });
    const mensajes = [];
    dom.window.fbq = (...a) => mensajes.push(a);
    dom.window.gtag = (...a) => mensajes.push(a);
    let timer;
    dom.window.document.addEventListener = () => {};
    dom.window.setTimeout = (fn,ms) => { timer = {fn,ms}; return 1; };
    const ahora = Date.now();
    m.estado.guardarEleccion({analitica:true, publicidad:true, comportamiento:false}, 'aviso', ahora - 29 * 86400000);
    assert.equal(m.estado.permitido('publicidad'), true);
    const original = Date.now;
    try {
      if (evento === 'storage') {
        const g = JSON.parse(dom.local.getItem('pc_consent'));
        g.c.publicidad.e = 'denied';
        dom.local.setItem('pc_consent',JSON.stringify(g));
        dom.emitir('storage',{key:'pc_consent'});
      } else {
        assert.ok(timer.ms > 86390000 && timer.ms <= 86400001);
        Date.now = () => ahora + 86400002;
        timer.fn();
      }
      await tick();
      assert.equal(m.estado.permitido('publicidad'),false);
      assert.deepEqual(mensajes[0],['consent','revoke']);
      assert.equal(mensajes[1][2].ad_storage,'denied');
      assert.equal(mensajes[1][2].analytics_storage, evento === 'storage' ? 'granted' : 'denied');
    } finally { Date.now = original; }
  }
});

// ── 7. Revocar ───────────────────────────────────────────────────────────────
test('revocar: borra cookies y almacenamiento de la categoría y avisa a las herramientas cargadas', async () => {
  const { dom, m } = await conModo('activo');
  for (const c of ['_fbp', '_fbc', '_gcl_au', '_ga', '_ga_ABC123', '_gid', 'sesion_propia']) dom.cookies.set(c, 'x');
  for (const k of ['pc_attr_last', 'pc_attr_first', 'procurva_meta_tracked_purchases', 'pc_vid', 'procurva_cart']) dom.local.setItem(k, 'x');
  dom.sesion.setItem('procurva_meta_pending_purchase', 'x');
  dom.sesion.setItem('pc_sid', 's');
  const fbq = []; const gtag = [];
  dom.window.fbq = (...a) => fbq.push(a);
  dom.window.gtag = (...a) => gtag.push(a);

  m.limpieza.avisarHerramientas(false, false);
  m.limpieza.limpiarCategoria('publicidad');
  assert.deepEqual(fbq, [['consent', 'revoke']]);
  assert.deepEqual(gtag, [['consent', 'update', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }]]);
  assert.deepEqual([...dom.cookies.keys()].sort(), ['_ga', '_ga_ABC123', '_gid', 'sesion_propia']);
  assert.equal(dom.local.getItem('pc_attr_last'), null);
  assert.equal(dom.local.getItem('pc_attr_first'), null);
  assert.equal(dom.local.getItem('procurva_meta_tracked_purchases'), null);
  assert.equal(dom.sesion.getItem('procurva_meta_pending_purchase'), null);
  assert.equal(dom.local.getItem('pc_vid'), 'x', 'la otra categoría no se toca');

  m.limpieza.limpiarCategoria('analitica', false);
  assert.equal(dom.local.getItem('pc_vid'), 'x', 'analítica propia esencial: el id queda');
  m.limpieza.limpiarCategoria('analitica');
  assert.equal(dom.local.getItem('pc_vid'), null);
  assert.deepEqual([...dom.cookies.keys()], ['sesion_propia']);
  // Lo necesario no se toca nunca.
  assert.equal(dom.local.getItem('procurva_cart'), 'x');
  assert.equal(dom.sesion.getItem('pc_sid'), 's');

  m.limpieza.avisarHerramientas(true, true);
  assert.deepEqual(fbq.at(-1), ['consent', 'grant']);
  assert.equal(gtag.at(-1)[2].ad_storage, 'granted');
});

test('otra pestaña cambia la elección: los emisores de ésta se enteran', async () => {
  const { dom, m } = await conModo('activo');
  let avisos = 0;
  m.estado.suscribirConsentimiento(() => { avisos += 1; });
  elegir(dom, { analitica: true, publicidad: true });
  dom.emitir('storage', { key: 'pc_consent' });
  assert.equal(avisos, 1);
  assert.equal(m.estado.permitido('publicidad'), true);
});

// ── Enlaces con token ────────────────────────────────────────────────────────
test('enlaces con token: se aceptan `token` y `t`; gana `token`', async () => {
  fakeDom();
  const { token } = await load({ VITE_LEG_TIENDA: '1' });
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);
  assert.equal(token.extraerToken('/solicitudes/verificar', `?t=${a}`), a);
  assert.equal(token.extraerToken('/solicitudes/verificar', `?token=${b}`), b);
  assert.equal(token.extraerToken('/solicitudes/verificar', `?t=${a}&token=${b}`), b);
  assert.equal(token.extraerToken('/baja', `?token=${'c'.repeat(96)}`, 'baja'), 'c'.repeat(96));
  assert.equal(token.extraerToken('/solicitudes/verificar', '?token=corto'), '');
});

// ── 8. Guardas estáticas ─────────────────────────────────────────────────────
const src = (p) => readFileSync(resolve(repoRoot, p), 'utf8');
const code = (p) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

test('una sola capa: el gestor se monta en CapaPrivacidad y en ningún otro lado', () => {
  const capa = code('src/components/legal/CapaPrivacidad.tsx');
  assert.match(capa, /<GestorConsentimiento\s*\/>/);
  assert.match(capa, /gestor === 'sin_gestor' && <AvisoPrivacidad/, 'nunca los dos avisos a la vez');
  for (const p of ['src/App.tsx', 'src/templates/TemplateApp.tsx']) {
    assert.match(code(p), /<CapaPrivacidad\s*\/>/, p);
    assert.equal(/GestorConsentimiento/.test(code(p)), false, `${p} no monta el gestor por su cuenta`);
  }
});

test('main.tsx: el consentimiento se inicia antes de la atribución y de Clarity', () => {
  const main = code('src/main.tsx');
  const i = main.indexOf('iniciarConsentimiento()');
  assert.ok(i > 0);
  assert.ok(i < main.indexOf('captureAttribution()'));
  assert.ok(i < main.indexOf('iniciarClarity()'));
  assert.ok(main.indexOf('capturarTokenVerificacion()') < i, 'el token sale de la URL antes que nada');
});

test('scripts de terceros: declaran el consentimiento antes de inicializarse y dependen de la decisión', () => {
  const a = code('src/components/Analytics.tsx');
  assert.ok(a.indexOf("gtag('consent','default'") > 0);
  assert.match(a, /\$\{consent\}gtag\('js'/, 'el consentimiento va antes de gtag js/config');
  assert.match(a, /fbq\('consent','grant'\);" : ''\}fbq\('init'/, 'el consentimiento va antes de fbq init');
  assert.match(a, /if \(!gaId \|\| isPreviewMode\(\) \|\| !google\) return;/);
  assert.match(a, /if \(!metaPixelId \|\| isPreviewMode\(\) \|\| !meta\) return;/);
});

test('ningún módulo instala un píxel ni escribe un id de seguimiento por fuera de los emisores conocidos', () => {
  const hallazgos = [];
  const PERMITIDOS = new Set(['components/Analytics.tsx', 'lib/tracking.ts', 'lib/attribution.ts', 'lib/metaPixel.ts', 'lib/consent/limpieza.ts']);
  const PATRON = /connect\.facebook\.net|googletagmanager\.com|analytics\.tiktok\.com|['"`]pc_vid['"`]|['"`]pc_attr_(last|first)['"`]/;
  const recorrer = (dir) => {
    for (const e of readdirSync(dir)) {
      const p = resolve(dir, e);
      if (statSync(p).isDirectory()) recorrer(p);
      else if (/\.(tsx?|html)$/.test(e)) {
        const rel = p.slice(resolve(repoRoot, 'src').length + 1).split('\\').join('/');
        if (rel.startsWith('lib/clarity/') || PERMITIDOS.has(rel)) continue;
        if (PATRON.test(readFileSync(p, 'utf8'))) hallazgos.push(rel);
      }
    }
  };
  recorrer(resolve(repoRoot, 'src'));
  assert.deepEqual(hallazgos, []);
  assert.equal(PATRON.test(src('index.html')), false, 'index.html no trae píxeles fijos');
});

test('Clarity: los formularios legales quedan fuera (rutas excluidas) y el chequeo de navegación los cubre', async () => {
  fakeDom();
  const outfile = resolve(CACHE_DIR, `rutas-${process.pid}.mjs`);
  await build({ entryPoints: [resolve(repoRoot, 'src/lib/clarity/rutas.ts')], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'silent' });
  const r = await import(pathToFileURL(outfile).href);
  for (const p of ['/arrepentimiento', '/privacidad/solicitud', '/solicitudes/verificar', '/solicitudes/estado', '/baja', '/checkout', '/Baja/']) {
    assert.equal(r.rutaExcluida(p), true, p);
  }
  for (const p of ['/', '/producto/x', '/legal/privacidad', '/bajada']) assert.equal(r.rutaExcluida(p), false, p);
  assert.match(src('scripts/check-clarity-rutas.mjs'), /arrepentimiento\|privacidad\|solicitudes\|baja/);
});

test('integración: sin Clarity en el build el gestor no espera su respuesta (aparece apenas pinta la tienda)', () => {
  const panel = src('src/components/consent/GestorConsentimientoPanel.tsx');
  assert.match(panel, /const CLARITY_EN_EL_BUILD = leerConfigClarity\(import\.meta\.env[^)]*\)\.habilitado;/);
  assert.match(panel, /useState\(\(\) => estadoLlaveClarity\(\) !== 'sin_respuesta' \|\| !CLARITY_EN_EL_BUILD\)/);
});

test('integración: el aviso entra transparente (no puede ser el elemento más grande de la página) y el corte no depende de él', () => {
  const panel = src('src/components/consent/GestorConsentimientoPanel.tsx');
  // Primer cuadro transparente, visible recién en el siguiente; con tope por si la pestaña no pinta.
  assert.match(panel, /\.pcg\[data-pc-entra="0"\]\{opacity:0\}/);
  assert.match(panel, /data-pc-entra=\{entro \? '1' : '0'\}/);
  assert.match(panel, /requestAnimationFrame\(\(\) => \{ b = requestAnimationFrame\(\(\) => setEntro\(true\)\); \}\)/);
  assert.match(panel, /window\.setTimeout\(\(\) => setEntro\(true\), 400\)/);
  assert.match(panel, /@media \(prefers-reduced-motion:reduce\)\{\.pcg\{transition:none\}\}/);
  // El corte de emisiones vive en lib/consent y no conoce la interfaz: ni importa componentes ni mira el DOM del aviso.
  for (const f of ['src/lib/consent/estado.ts', 'src/lib/consent/bandera.ts', 'src/lib/consent/limpieza.ts']) {
    const lib = src(f);
    assert.doesNotMatch(lib, /from ['"][^'"]*components\//, `${f} no importa componentes`);
    assert.doesNotMatch(lib, /data-pc-gestor-consentimiento|data-pc-entra|data-pc-aviso-privacidad/, `${f} no mira el aviso`);
  }
});
