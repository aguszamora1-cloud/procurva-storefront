/**
 * VIS-03.A · P3 · Privacidad y consentimiento en las plantillas (ESTRICTA).
 *
 * Regla: Clarity (grabación de comportamiento) sólo puede cargarse donde el
 * comprador ve el aviso de privacidad y puede volver a elegir desde el pie. En
 * cualquier montaje de la tienda, o están las tres piezas juntas o Clarity queda
 * apagado de forma demostrable.
 *
 *  1. Montajes (App.tsx, TemplateApp.tsx y todo host futuro en src/templates/):
 *     <ClarityLoader /> y <AvisoPrivacidad /> van juntos o no va ninguno.
 *  2. Si un montaje los tiene, su pie ofrece «Preferencias de privacidad»
 *     (abrirPreferenciasPrivacidad).
 *  3. La empresa que habilita la carga sólo la entrega ClarityLoader: nadie más
 *     llama intentarCargaClarity / aceptarClarity / rechazarClarity, y las
 *     plantillas sólo pueden usar de lib/clarity la navegación segura y la
 *     apertura de preferencias. Así, un montaje sin ClarityLoader deja Clarity
 *     apagado aunque iniciarClarity (global, main.tsx) esté corriendo.
 *  4. Elegibilidad (lógica pura): sin empresa, sin consentimiento, rechazado,
 *     vista previa, iframe o navegador automatizado → no carga.
 *
 * Estado al 03/12/2026: Classic cumple 1–3 con las tres piezas; TemplateApp (v1 y
 * Atelier 2) cumple con «ninguna»: Clarity apagado en plantillas. El host de
 * recetas (A.7) tendrá que montar las tres o ninguna.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { files, importsOf, read, report, repoRoot, stripComments, table } from './lib.mjs';

/** Montajes: los que renderizan rutas de la tienda. */
function hosts() {
  const list = ['src/App.tsx'];
  for (const f of files('src/templates', /\.tsx$/)) {
    const src = stripComments(read(f));
    if (/<(Routes|BrowserRouter)\b/.test(src)) list.push(f);
  }
  return list;
}

const has = (src, tag) => new RegExp(`<${tag}\\b`).test(src);

// LEG B0 (15/12/2026): la capa común de LEG (<CapaPrivacidad />) monta ClarityLoader y el aviso
// juntos (o el gestor de consentimiento de B2, que incluye a Clarity como categoría). Un montaje
// con la capa no puede tener además piezas sueltas.
const CAPA = 'src/components/legal/CapaPrivacidad.tsx';

test('P3.1 · en cada montaje, ClarityLoader y AvisoPrivacidad van juntos o no va ninguno', () => {
  const capaSrc = stripComments(read(CAPA));
  assert.ok(has(capaSrc, 'ClarityLoader') && has(capaSrc, 'AvisoPrivacidad'), 'la capa de LEG monta las dos piezas');
  const rows = [];
  for (const h of hosts()) {
    const src = stripComments(read(h));
    const capa = has(src, 'CapaPrivacidad');
    const sueltoLoader = has(src, 'ClarityLoader');
    const sueltoAviso = has(src, 'AvisoPrivacidad');
    const loader = capa || sueltoLoader;
    const aviso = capa || sueltoAviso;
    rows.push({ montaje: h, ClarityLoader: loader ? 'sí' : 'no', AvisoPrivacidad: aviso ? 'sí' : 'no', estado: capa && !sueltoLoader && !sueltoAviso ? 'Clarity con aviso (capa LEG)' : loader && aviso && !capa ? 'Clarity con aviso' : !loader && !aviso ? 'Clarity apagado' : 'INCOHERENTE' });
    if (capa) assert.ok(!sueltoLoader && !sueltoAviso, `${h}: con la capa de privacidad no van piezas sueltas`);
    else assert.equal(sueltoLoader, sueltoAviso, `${h}: ClarityLoader=${sueltoLoader} y AvisoPrivacidad=${sueltoAviso} tienen que ir juntos`);
  }
  report('P3 · privacidad por montaje', table(rows, ['montaje', 'ClarityLoader', 'AvisoPrivacidad', 'estado']));
  assert.ok(rows.some((r) => r.montaje === 'src/App.tsx' && r.estado.startsWith('Clarity con aviso')), 'Classic monta Clarity con su aviso');
});

test('P3.2 · donde hay aviso, el pie ofrece «Preferencias de privacidad»', () => {
  // Classic: App → Layout → Footer. Un host de recetas tendrá que nombrar su pie.
  const footer = read('src/components/Footer.tsx');
  assert.match(footer, /abrirPreferenciasPrivacidad/, 'el pie de Classic reabre el aviso');
  for (const h of hosts().filter((x) => x !== 'src/App.tsx')) {
    const src = stripComments(read(h));
    if (!has(src, 'AvisoPrivacidad') && !has(src, 'CapaPrivacidad')) continue;
    // El host de recetas: su pie (o el host) tiene que usar abrirPreferenciasPrivacidad.
    const scope = [h, ...files(h.replace(/\/[^/]+$/, ''), /\.tsx?$/)].map((f) => read(f)).join('\n');
    assert.match(scope, /abrirPreferenciasPrivacidad/, `${h}: monta el aviso pero su pie no ofrece reabrirlo`);
  }
});

test('P3.3 · sólo ClarityLoader entrega la empresa; las plantillas no cargan ni consienten Clarity', () => {
  const callers = [];
  for (const f of files('src', /\.tsx?$/)) {
    if (f.startsWith('src/lib/clarity/')) continue;
    const src = stripComments(read(f));
    for (const fn of ['intentarCargaClarity', 'aceptarClarity', 'rechazarClarity', 'iniciarClarity']) {
      if (new RegExp(`\\b${fn}\\s*\\(`).test(src)) callers.push(`${f}:${fn}`);
    }
  }
  assert.deepEqual(callers.sort(), [
    'src/components/AvisoPrivacidadGestor.tsx:aceptarClarity',
    'src/components/AvisoPrivacidadGestor.tsx:rechazarClarity',
    'src/components/ClarityLoader.tsx:intentarCargaClarity',
    // LEG B2 (15/12/2026): el gestor de consentimiento por categorías acepta o rechaza Clarity
    // como una categoría más (con el gestor apagado no se monta; lo cubren test:consent y e2e/leg-b2).
    'src/components/consent/GestorConsentimientoPanel.tsx:aceptarClarity',
    'src/components/consent/GestorConsentimientoPanel.tsx:rechazarClarity',
    'src/main.tsx:iniciarClarity',
  ]);
  const allowed = new Set(['@/lib/clarity/navegacionSegura', '@/lib/clarity/avisoPrivacidad']);
  for (const f of files('src/templates', /\.tsx?$/)) {
    for (const spec of importsOf(read(f))) {
      if (!spec.startsWith('@/lib/clarity')) continue;
      assert.ok(allowed.has(spec), `${f} importa ${spec}: las plantillas sólo pueden usar la navegación segura y abrir preferencias`);
    }
  }
});

const CACHE = resolve(repoRoot, 'node_modules/.cache/vis03a');
mkdirSync(CACHE, { recursive: true });
const out = resolve(CACHE, `eleg-${process.pid}.mjs`);
await build({
  entryPoints: [resolve(repoRoot, 'src/lib/clarity/elegibilidad.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: out,
  logLevel: 'silent',
});
const { evaluarElegibilidad } = await import(pathToFileURL(out).href);

test('P3.4 · elegibilidad: sin empresa, consentimiento, en vista previa, iframe o automatizado no carga', () => {
  const ok = { config: { habilitado: true, busquedaResuelta: true }, llaveAbierta: true, companyId: 'c', consentimiento: 'granted', vistaPrevia: false, enmarcada: false, automatizado: false };
  assert.deepEqual(evaluarElegibilidad(ok), { ok: true });
  const cases = [
    [{ companyId: null }, 'sin_empresa'],
    [{ consentimiento: 'unset' }, 'sin_consentimiento'],
    [{ consentimiento: 'denied' }, 'rechazado'],
    [{ vistaPrevia: true }, 'vista_previa'],
    [{ enmarcada: true }, 'enmarcada'],
    [{ automatizado: true }, 'automatizado'],
    [{ llaveAbierta: false }, 'llave_cerrada'],
    [{ config: { habilitado: false, busquedaResuelta: true } }, 'apagado'],
  ];
  for (const [patch, motivo] of cases) assert.deepEqual(evaluarElegibilidad({ ...ok, ...patch }), { ok: false, motivo }, JSON.stringify(patch));
});
