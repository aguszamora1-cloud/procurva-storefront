/**
 * LEG-6 · Cumplimiento comercial en la tienda (src/lib/legComercial.ts).
 * Corre con `npm run test:leg-comercial`.
 *
 * Garantiza:
 *  1. La respuesta del servidor se valida campo por campo y falla cerrado.
 *  2. La leyenda sólo existe con alícuota y texto; la cuenta es de presentación.
 *  3. CFT/TEA sólo con lo que cargó el comercio; nada si declaró «sin interés».
 *  4. «Sin interés» se quita sólo cuando el comercio declaró que sus cuotas tienen costo.
 *  5. Sin la bandera de compilación no se registra ni se pide nada.
 *  6. Guardas estáticas: la tienda no trae textos legales propios, no toca el pedido
 *     y la casilla nace desmarcada.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/leg-comercial-test');
mkdirSync(CACHE_DIR, { recursive: true });
const outfile = resolve(CACHE_DIR, `entry-${process.pid}.mjs`);
await build({
  entryPoints: [resolve(repoRoot, 'src/lib/legComercial.ts')],
  bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'silent',
  external: ['./supabase', './previewGuard'],
});
const M = await import(pathToFileURL(outfile).href);
const leer = (p) => readFileSync(resolve(repoRoot, p), 'utf8');
const sinComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const LEYENDA = 'Texto de prueba con importe {importe} (no es texto legal)';
const COMPLETO = {
  impuestos: { alicuota_pct: 21, leyenda: LEYENDA },
  financiacion: { cft_pct: 85.5, tea_pct: 62, sin_interes: false },
  marketing: { texto: 'Texto de prueba de la casilla (no es texto legal)', version: 'v-0123456789ab' },
};
const nbsp = (s) => s.replace(/ /g, ' ');

test('1 · sin respuesta, respuesta vacía o rara = sin datos', () => {
  for (const raw of [null, undefined, '', 0, [], {}, 'x', { impuestos: null, financiacion: null, marketing: null }, { otra: 1 }]) {
    assert.equal(M.normalizarLegComercial(raw), null);
  }
});

test('1 · respuesta completa: los tres bloques', () => {
  assert.deepEqual(M.normalizarLegComercial(COMPLETO), {
    impuestos: { alicuotaPct: 21, leyenda: LEYENDA },
    financiacion: { sinInteres: false, cftPct: 85.5, teaPct: 62 },
    marketing: { texto: COMPLETO.marketing.texto, version: 'v-0123456789ab' },
  });
});

test('1 · cada bloque es independiente', () => {
  const v = M.normalizarLegComercial({ marketing: COMPLETO.marketing });
  assert.equal(v.impuestos, null);
  assert.equal(v.financiacion, null);
  assert.ok(v.marketing);
});

test('1 · impuestos: se descarta sin {importe}, con alícuota inválida o texto fuera de largo', () => {
  const casos = [
    { alicuota_pct: 21, leyenda: 'Texto sin el marcador de importe' },
    { alicuota_pct: 0, leyenda: LEYENDA },
    { alicuota_pct: -5, leyenda: LEYENDA },
    { alicuota_pct: 101, leyenda: LEYENDA },
    { alicuota_pct: '21', leyenda: LEYENDA },
    { alicuota_pct: NaN, leyenda: LEYENDA },
    { alicuota_pct: 21, leyenda: '{importe}' },
    { alicuota_pct: 21, leyenda: `{importe} ${'x'.repeat(200)}` },
    { alicuota_pct: 21 },
  ];
  for (const impuestos of casos) assert.equal(M.normalizarLegComercial({ impuestos }), null, JSON.stringify(impuestos));
});

test('1 · financiación: «sin interés» con tasa mayor que cero es contradictorio y se descarta', () => {
  assert.equal(M.normalizarLegComercial({ financiacion: { sin_interes: true, cft_pct: 10, tea_pct: null } }), null);
  assert.equal(M.normalizarLegComercial({ financiacion: { sin_interes: true, cft_pct: null, tea_pct: 3 } }), null);
  assert.deepEqual(M.normalizarLegComercial({ financiacion: { sin_interes: true, cft_pct: 0, tea_pct: null } }).financiacion, { sinInteres: true, cftPct: 0, teaPct: null });
  assert.equal(M.normalizarLegComercial({ financiacion: { cft_pct: 10 } }), null);
  assert.equal(M.normalizarLegComercial({ financiacion: { sin_interes: false, cft_pct: '10' } }), null);
  assert.equal(M.normalizarLegComercial({ financiacion: { sin_interes: false, cft_pct: -1 } }), null);
  assert.equal(M.normalizarLegComercial({ financiacion: { sin_interes: false, cft_pct: 10000 } }), null);
});

test('1 · marketing: sin versión válida o sin texto no hay casilla', () => {
  for (const marketing of [
    { texto: COMPLETO.marketing.texto },
    { texto: COMPLETO.marketing.texto, version: 'v1' },
    { texto: COMPLETO.marketing.texto, version: 'v-0123456789AB' },
    { texto: 'corto', version: 'v-0123456789ab' },
    { texto: ' '.repeat(40), version: 'v-0123456789ab' },
    { texto: 'x'.repeat(401), version: 'v-0123456789ab' },
  ]) assert.equal(M.normalizarLegComercial({ marketing }), null, JSON.stringify(marketing));
});

test('2 · precio sin impuestos: cuenta de presentación redondeada al peso', () => {
  assert.equal(M.precioSinImpuestos(12100, 21), 10000);
  assert.equal(M.precioSinImpuestos(1000, 21), 826);
  assert.equal(M.precioSinImpuestos(1000, 10.5), 905);
  for (const [p, a] of [[0, 21], [-1, 21], [NaN, 21], [1000, 0], [1000, -1], [1000, 101], [Infinity, 21]]) {
    assert.equal(M.precioSinImpuestos(p, a), null, `${p} / ${a}`);
  }
});

test('2 · leyenda: sólo con bloque de impuestos y precio válido', () => {
  const leg = M.normalizarLegComercial(COMPLETO);
  assert.equal(nbsp(M.leyendaImpuestos(leg, 12100)), 'Texto de prueba con importe $10.000 (no es texto legal)');
  assert.equal(M.leyendaImpuestos(leg, null), '');
  assert.equal(M.leyendaImpuestos(leg, 0), '');
  assert.equal(M.leyendaImpuestos(null, 12100), '');
  assert.equal(M.leyendaImpuestos(M.normalizarLegComercial({ marketing: COMPLETO.marketing }), 12100), '');
});

test('3 · CFT y TEA: sólo lo cargado, con coma decimal', () => {
  const con = (f) => M.normalizarLegComercial({ financiacion: f });
  assert.equal(M.tasasFinanciacion(con({ sin_interes: false, cft_pct: 85.5, tea_pct: 62 })), 'CFT 85,5 % · TEA 62 %');
  assert.equal(M.tasasFinanciacion(con({ sin_interes: false, cft_pct: 85.5, tea_pct: null })), 'CFT 85,5 %');
  assert.equal(M.tasasFinanciacion(con({ sin_interes: false, cft_pct: null, tea_pct: 62 })), 'TEA 62 %');
  assert.equal(M.tasasFinanciacion(con({ sin_interes: false, cft_pct: null, tea_pct: null })), '');
  assert.equal(M.tasasFinanciacion(con({ sin_interes: true, cft_pct: 0, tea_pct: 0 })), '');
  assert.equal(M.tasasFinanciacion(null), '');
});

test('4 · «sin interés» queda igual sin declaración o si el comercio lo declara', () => {
  const texto = '3 cuotas sin interés de $ 1.000';
  assert.equal(M.cuotasDeclaradas(texto, null), texto);
  assert.equal(M.cuotasDeclaradas(texto, M.normalizarLegComercial({ marketing: COMPLETO.marketing })), texto);
  assert.equal(M.cuotasDeclaradas(texto, M.normalizarLegComercial({ financiacion: { sin_interes: true, cft_pct: null, tea_pct: null } })), texto);
  assert.equal(M.cuotasDeclaradas('', M.normalizarLegComercial(COMPLETO)), '');
});

test('4 · «sin interés» se quita cuando el comercio declaró que sus cuotas tienen costo', () => {
  const leg = M.normalizarLegComercial(COMPLETO);
  assert.equal(M.cuotasDeclaradas('3 cuotas sin interés de $ 1.000', leg), '3 cuotas de $ 1.000');
  assert.equal(M.cuotasDeclaradas('Hasta 6 cuotas sin interés', leg), 'Hasta 6 cuotas');
  assert.equal(M.cuotasDeclaradas('6 CUOTAS SIN INTERES', leg), '6 CUOTAS');
  assert.equal(M.cuotasDeclaradas('12 cuotas fijas', leg), '12 cuotas fijas');
});

test('5 · sin la bandera de compilación: apagado, sin estado y sin registrar', async () => {
  assert.equal(M.LEG_COMERCIAL_ENABLED, false);
  assert.equal(M.leerLegComercial(), null);
  let avisos = 0;
  const baja = M.suscribirLegComercial(() => { avisos += 1; });
  assert.equal(avisos, 0);
  // Aun con estado fijado a mano (vista previa/pruebas), sin bandera no se llama al servidor:
  // si lo intentara, importaría ./supabase (externo, inexistente acá) y fallaría el proceso.
  M.fijarLegComercial(M.normalizarLegComercial(COMPLETO));
  assert.equal(avisos, 1);
  await M.registrarAceptacion('email', 'a@b.com', 'checkout');
  baja();
  M.fijarLegComercial(null);
  assert.equal(avisos, 1);
});

test('6 · la tienda no trae textos legales propios: todo sale del servidor', () => {
  for (const p of ['src/lib/legComercial.ts', 'src/components/LegComercial.tsx', 'src/hooks/useLegComercial.ts']) {
    const s = sinComentarios(leer(p));
    assert.doesNotMatch(s, /impuestos nacionales|Ley\s+\d|Resoluci[oó]n|IVA/i, p);
    assert.doesNotMatch(s, /novedades y promociones|Acepto recibir|Quiero recibir/i, p);
  }
});

test('6 · la casilla nace desmarcada y el registro va aparte del pedido', () => {
  const checkout = leer('src/pages/Checkout.tsx');
  assert.match(checkout, /const \[aceptaNovedades, setAceptaNovedades\] = useState\(false\)/);
  const cuerpo = sinComentarios(checkout);
  const iPedido = cuerpo.indexOf('guardarAlComprar(');
  const iRegistro = cuerpo.indexOf("registrarAceptacion('email'");
  assert.ok(iPedido > 0 && iRegistro > iPedido, 'el registro corre después de confirmar el pedido');
  assert.match(cuerpo, /if \(aceptaNovedades\) \{\s*void registrarAceptacion\('email'/);
  // El pedido no lleva nada de LEG-6: ni la casilla ni la versión del texto viajan en la RPC del pedido.
  assert.doesNotMatch(cuerpo, /create_catalog_order_dedup[\s\S]{0,1500}aceptaNovedades/);
  for (const p of ['src/components/NewsletterPopup.tsx', 'src/components/home/NewsletterSection.tsx']) {
    assert.match(leer(p), /const \[aceptaNovedades, setAceptaNovedades\] = useState\(false\)/, p);
    assert.match(leer(p), /if \(aceptaNovedades\) void registrarAceptacion\('email', email, 'newsletter'\)/, p);
  }
});

test('6 · la lectura es diferida y de una sola vez; no entra en el arranque', () => {
  const s = sinComentarios(leer('src/lib/legComercial.ts'));
  assert.match(s, /LEG_COMERCIAL_ENABLED && !pedido/);
  assert.match(s, /await import\('\.\/supabase'\)/);
  assert.doesNotMatch(s, /^import .*supabase/m);
  assert.match(s, /requestIdleCallback/);
});

test('integración · copia por sesión: la leyenda sale en el primer cuadro desde la segunda página, sin tocar la lectura diferida', () => {
  const s = sinComentarios(leer('src/lib/legComercial.ts'));
  // Sólo sessionStorage, por host, y sólo con la llave prendida.
  assert.match(s, /const CLAVE_COPIA = 'pc_leg_comercial'/);
  assert.match(s, /`\$\{CLAVE_COPIA\}:\$\{hostDeLaTienda\(\)\}`/);
  assert.match(s, /if \(!LEG_COMERCIAL_ENABLED \|\| typeof window === 'undefined'\) return null;/);
  assert.doesNotMatch(s, /localStorage/);
  // La copia pasa por la misma validación que la respuesta del servidor (falla cerrado).
  assert.match(s, /return crudo \? normalizarLegComercial\(JSON\.parse\(crudo\)\) : null;/);
  // El estado arranca de la copia; la lectura al servidor sigue siendo diferida y la pisa o la borra.
  assert.match(s, /let estado: LegComercial \| null = leerCopia\(\);/);
  assert.match(s, /guardarCopia\(data, v !== null\);/);
  assert.match(s, /requestIdleCallback/);
});
