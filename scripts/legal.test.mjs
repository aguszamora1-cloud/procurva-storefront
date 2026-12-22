// LEG B0 + B1 · Privacidad común en todas las plantillas e información legal visible.
//
// Corre con `npm run test:legal`. Mismo patrón que template-app.test.mjs: se
// empaqueta con el esbuild de Vite y se importa.
//
// Lo que garantizan:
//   1. Techo de build: apagado por defecto; sólo "1" lo prende. Apagado, la
//      tienda no consulta ninguna RPC legal.
//   2. Lectura de las respuestas del servidor: falla cerrado ante cualquier
//      forma inesperada (datos del vendedor, documentos, solicitudes).
//   3. Contrato A3: cada estado de crear / verificar / consultar; lo desconocido
//      vale «no disponible». El cuerpo sólo lleva claves conocidas y texto.
//   4. El token del correo sale de la URL y se entrega una sola vez.
//   5. Guardas estáticas (B0): Classic y TODA plantilla montan la misma capa de
//      privacidad y la misma pieza legal del pie. Una plantilla nueva que no lo
//      haga rompe esta prueba.
//   6. Las vistas previas pueden leer la información legal y no pueden crear,
//      verificar ni consultar solicitudes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/legal-test');

async function load(name, contents, env = '{}') {
  mkdirSync(CACHE_DIR, { recursive: true });
  const outfile = resolve(CACHE_DIR, `${name}-${process.pid}.mjs`);
  await build({
    stdin: { contents, resolveDir: repoRoot, loader: 'ts', sourcefile: `${name}.entry.ts` },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    packages: 'external',
    alias: { '@': resolve(repoRoot, 'src') },
    define: { 'import.meta.env': env },
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

const src = (p) => readFileSync(resolve(repoRoot, p), 'utf8');
const code = (p) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

const d = await load('datos', `export * from './src/lib/legal/datos.ts';`);
const s = await load('solicitudes', `export * from './src/lib/legal/solicitudes.ts';`);
const t = await load('token', `export * from './src/lib/legal/tokenVerificacion.ts';`, '{"VITE_LEG_TIENDA":"1"}');
const tApagado = await load('token-off', `export * from './src/lib/legal/tokenVerificacion.ts';`);
const bajas = await load('bajas', `export * from './src/lib/legal/bajas.ts';`);
const pie = await load('pie', `export * from './src/lib/legal/registroPie.ts';`);
const apagado = await load('bandera-off', `export * from './src/lib/legal/bandera.ts'; export * from './src/lib/legal/fuente.ts'; export { _usarRpcLegal } from './src/lib/legal/consulta.ts';`);
const prendido = await load('bandera-on', `export * from './src/lib/legal/bandera.ts'; export * from './src/lib/legal/fuente.ts'; export { _usarRpcLegal } from './src/lib/legal/consulta.ts';`, '{"VITE_LEG_TIENDA":"1"}');
const raro = await load('bandera-rara', `export * from './src/lib/legal/bandera.ts';`, '{"VITE_LEG_TIENDA":"true"}');
const { blockedReason, READ_RPCS } = await load('guard', `export * from './src/lib/writeGuard.ts';`);

const VENDEDOR = {
  razon_social: 'Tienda de Prueba S.A.',
  cuit: '30712345671',
  condicion_iva: 'Responsable Inscripto',
  domicilio: 'Av. Siempre Viva 742, Rosario, Santa Fe',
  email: 'hola@tienda.test',
  telefono: '341 555 0000',
  data_fiscal_url: 'https://servicios1.afip.gob.ar/clavefiscal/qr/response.aspx?qr=abc',
  confirmado_en: '2026-12-07T22:10:00+00:00',
};

// ── 1. Techo de build ─────────────────────────────────────────────────────────
test('alcance exacto por dominio y retiro del botón sin afectar derechos de datos', () => {
  const incluye=prendido.incluyeTiendaLegal;
  assert.equal(incluye('a.test, b.test','A.TEST'),true);
  for(const lista of ['', 'sub.a.test','a.test,', 'a.test,*','*.test','https://a.test']) assert.equal(incluye(lista,'a.test'),false);
  const activo={habilitado:true,sin_pedido:true};
  assert.equal(d.leerSolicitudesTienda({...activo,arrepentimiento_sin_pedido:true}).arrepentimientoSinPedido,true);
  assert.equal(d.leerSolicitudesTienda({...activo,arrepentimiento_sin_pedido:'true'}).arrepentimientoSinPedido,undefined);
  assert.deepEqual(d.leerSolicitudesTienda({...activo,arrepentimiento:false}),{habilitado:true,sinPedido:true,arrepentimiento:false});
});

test('bandera: apagada por defecto; sólo "1" la prende', () => {
  assert.equal(apagado.LEGAL_TIENDA_ENABLED, false);
  assert.equal(prendido.LEGAL_TIENDA_ENABLED, true);
  assert.equal(raro.LEGAL_TIENDA_ENABLED, false);
});

function conNavegador(fn) {
  const antes = { window: globalThis.window, document: globalThis.document };
  globalThis.window = { location: { host: 'Prueba.procurva.app' }, addEventListener() {}, setTimeout };
  globalThis.document = { readyState: 'complete' };
  return Promise.resolve(fn()).finally(() => {
    globalThis.window = antes.window;
    globalThis.document = antes.document;
  });
}

test('apagada: no consulta ninguna RPC, ni siquiera pidiéndola «ahora»', () =>
  conNavegador(async () => {
    const llamadas = [];
    apagado._reiniciarInfoLegal();
    apagado._usarRpcLegal(async (fn, args) => (llamadas.push([fn, args]), { data: null, error: null }));
    apagado.pedirInfoLegal();
    apagado.pedirInfoLegal(true);
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(llamadas, []);
    assert.equal(apagado._estadoInfoLegal().lista, false);
  }));

test('prendida: tres lecturas con el host en minúsculas, una sola vez', () =>
  conNavegador(async () => {
    const llamadas = [];
    prendido._reiniciarInfoLegal();
    prendido._usarRpcLegal(async (fn, args) => {
      llamadas.push([fn, args.p_host]);
      if (fn === 'leg_datos_tienda') return { data: VENDEDOR, error: null };
      if (fn === 'leg_documentos_tienda') return { data: [{ tipo: 'terminos', titulo: 'Términos y condiciones', version: 1, vigente_desde: '2026-12-01T15:00:00+00:00' }], error: null };
      return { data: { habilitado: true, sin_pedido: false }, error: null };
    });
    prendido.pedirInfoLegal(true);
    prendido.pedirInfoLegal(true);
    prendido.pedirInfoLegal();
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(llamadas.sort(), [
      ['leg_datos_tienda', 'prueba.procurva.app'],
      ['leg_documentos_tienda', 'prueba.procurva.app'],
      ['leg_solicitudes_tienda', 'prueba.procurva.app'],
    ]);
    const e = prendido._estadoInfoLegal();
    assert.equal(e.lista, true);
    assert.equal(e.vendedor.cuit, '30-71234567-1');
    assert.deepEqual(e.documentos.map((x) => x.tipo), ['terminos']);
    assert.deepEqual(e.solicitudes, { habilitado: true, sinPedido: false });
  }));

test('cada lectura falla cerrada por separado (error, excepción, RPC que no existe)', () =>
  conNavegador(async () => {
    prendido._reiniciarInfoLegal();
    prendido._usarRpcLegal(async (fn) => {
      if (fn === 'leg_datos_tienda') throw new TypeError('sin red');
      if (fn === 'leg_documentos_tienda') return { data: [{ tipo: 'privacidad', titulo: 'Política de privacidad', version: 2, vigente_desde: '2026-12-07T22:10:00+00:00' }], error: null };
      return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    });
    await prendido._consultarInfoLegalAhora();
    const e = prendido._estadoInfoLegal();
    assert.equal(e.lista, true);
    assert.equal(e.vendedor, null);
    assert.equal(e.documentos.length, 1);
    assert.deepEqual(e.solicitudes, { habilitado: false, sinPedido: false });
  }));

// ── 2. Lectura segura ─────────────────────────────────────────────────────────
test('datos del vendedor: completos', () => {
  assert.deepEqual(d.leerDatosVendedor(VENDEDOR), {
    razonSocial: 'Tienda de Prueba S.A.',
    cuit: '30-71234567-1',
    condicionIva: 'Responsable Inscripto',
    domicilio: 'Av. Siempre Viva 742, Rosario, Santa Fe',
    email: 'hola@tienda.test',
    telefono: '341 555 0000',
    dataFiscalUrl: 'https://servicios1.afip.gob.ar/clavefiscal/qr/response.aspx?qr=abc',
  });
});

test('datos del vendedor: sin un dato obligatorio no hay franja', () => {
  for (const k of ['razon_social', 'cuit', 'condicion_iva', 'domicilio']) {
    for (const v of [null, '', '   ', 7, undefined]) {
      assert.equal(d.leerDatosVendedor({ ...VENDEDOR, [k]: v }), null, `${k}=${JSON.stringify(v)}`);
    }
  }
  assert.equal(d.leerDatosVendedor({ ...VENDEDOR, cuit: '2012345678' }), null, 'CUIT de 10 dígitos');
  for (const raw of [null, undefined, 'texto', 3, [], [VENDEDOR]]) assert.equal(d.leerDatosVendedor(raw), null);
});

test('datos del vendedor: lo opcional inválido se omite, no rompe', () => {
  const v = d.leerDatosVendedor({ ...VENDEDOR, email: 'no-es-un-mail', telefono: null, data_fiscal_url: 'http://afip.gob.ar/x' });
  assert.equal(v.email, null);
  assert.equal(v.telefono, null);
  assert.equal(v.dataFiscalUrl, null);
});

test('Data Fiscal: sólo https de ARCA', () => {
  for (const ok of ['https://servicios1.afip.gob.ar/clavefiscal/qr/response.aspx?qr=x', 'https://www.arca.gob.ar/x', 'https://qr.afip.gov.ar/?qr=1']) {
    assert.ok(d.urlDataFiscal(ok), ok);
  }
  for (const mal of [
    'http://servicios1.afip.gob.ar/x', 'https://afip.gob.ar.evil.com/x', 'https://evilafip.gob.ar/x', 'https://evil.com/afip.gob.ar',
    'javascript:alert(1)', 'https://user:pass@afip.gob.ar/x', '', null, 4, `https://afip.gob.ar/${'a'.repeat(600)}`,
  ]) {
    assert.equal(d.urlDataFiscal(mal), null, String(mal).slice(0, 40));
  }
});

test('documentos: orden fijo, sin repetidos, sin tipos ni formas raras', () => {
  const doc = (tipo, extra = {}) => ({ tipo, titulo: `T ${tipo}`, version: 1, vigente_desde: '2026-12-01T15:00:00+00:00', ...extra });
  const out = d.leerDocumentos([doc('cookies'), doc('terminos'), doc('privacidad'), doc('privacidad', { version: 9 }), doc('otro'), doc('envios', { version: 0 }), doc('cambios', { vigente_desde: 'ayer' }), null, 'x']);
  assert.deepEqual(out.map((x) => x.tipo), ['privacidad', 'terminos', 'cookies']);
  assert.equal(out[0].version, 1);
  for (const raw of [null, undefined, {}, 'x', 5]) assert.deepEqual(d.leerDocumentos(raw), []);
});

test('documento: contenido, vigencia e historial; otro tipo o sin contenido → null', () => {
  const raw = {
    tipo: 'privacidad', titulo: 'Política de privacidad', contenido: 'Uno.\r\n\r\n## Dos\n- a\n- b', version: 3, vigente_desde: '2026-12-07T22:10:00+00:00',
    anteriores: [{ version: 2, vigente_desde: '2026-11-20T12:00:00+00:00', hasta: '2026-12-07T22:10:00+00:00' }, { version: 'x' }, null],
  };
  const doc = d.leerDocumento(raw, 'privacidad');
  assert.equal(doc.version, 3);
  assert.equal(doc.anteriores.length, 1);
  assert.equal(doc.contenido.includes('\r'), false);
  assert.equal(d.leerDocumento(raw, 'terminos'), null);
  assert.equal(d.leerDocumento({ ...raw, contenido: '  ' }, 'privacidad'), null);
  assert.equal(d.leerDocumento(null, 'privacidad'), null);
});

test('texto del documento: párrafos, subtítulos y listas; el HTML queda como texto', () => {
  assert.deepEqual(d.bloquesDeTexto('Hola\nmundo\n\n## Título\nTexto\n- uno\n- dos\nCierre\n\n<script>alert(1)</script>'), [
    { tipo: 'parrafo', texto: 'Hola\nmundo' },
    { tipo: 'subtitulo', texto: 'Título' },
    { tipo: 'parrafo', texto: 'Texto' },
    { tipo: 'lista', items: ['uno', 'dos'] },
    { tipo: 'parrafo', texto: 'Cierre' },
    { tipo: 'parrafo', texto: '<script>alert(1)</script>' },
  ]);
  assert.deepEqual(d.bloquesDeTexto(''), []);
  // Ninguna página legal inyecta HTML.
  for (const f of ['src/pages/legal/DocumentoLegal.tsx', 'src/pages/legal/Solicitudes.tsx', 'src/pages/legal/comun.tsx', 'src/components/legal/PieLegal.tsx', 'src/components/legal/PieLegalContenido.tsx']) {
    assert.doesNotMatch(code(f), /dangerouslySetInnerHTML|innerHTML/, f);
  }
});

test('fechas en hora de Buenos Aires', () => {
  // 02:30 UTC del 8/12 todavía es 7/12 en Buenos Aires.
  assert.equal(d.fechaLarga('2026-12-08T02:30:00+00:00'), '7 de diciembre de 2026');
  assert.equal(d.fechaLarga('no es fecha'), '');
});

test('solicitudes de la tienda: sólo un «habilitado: true» exacto abre el botón', () => {
  assert.deepEqual(d.leerSolicitudesTienda({ habilitado: true, sin_pedido: true }), { habilitado: true, sinPedido: true });
  assert.deepEqual(d.leerSolicitudesTienda({ habilitado: true }), { habilitado: true, sinPedido: false });
  for (const raw of [null, undefined, {}, { habilitado: 'true' }, { habilitado: 1 }, { habilitado: false, sin_pedido: true }, [], 'ok']) {
    assert.deepEqual(d.leerSolicitudesTienda(raw), { habilitado: false, sinPedido: false }, JSON.stringify(raw));
  }
});

// ── 3. Contrato A3 ────────────────────────────────────────────────────────────
test('crear: cada estado del contrato; lo desconocido es «no disponible»', () => {
  assert.deepEqual(s.leerResultadoCrear({ estado: 'ok', codigo: 'A1B2C-3D4E5', repetida: false }), { estado: 'ok', codigo: 'A1B2C-3D4E5', repetida: false });
  assert.deepEqual(s.leerResultadoCrear({ estado: 'ok', codigo: 'A1B2C-3D4E5', repetida: true }).repetida, true);
  assert.deepEqual(s.leerResultadoCrear({ estado: 'ok', codigo: '<b>x</b>' }), { estado: 'no_disponible' });
  for (const e of ['verificar_email', 'no_verificado', 'sin_pedido_no_disponible', 'demasiados_intentos']) {
    assert.deepEqual(s.leerResultadoCrear({ estado: e }), { estado: e });
  }
  assert.deepEqual(s.leerResultadoCrear({ estado: 'invalido', campo: 'pedido' }), { estado: 'invalido', campo: 'pedido' });
  assert.deepEqual(s.leerResultadoCrear({ estado: 'invalido', campo: 'inventado' }), { estado: 'invalido', campo: 'datos' });
  for (const raw of [null, undefined, 'ok', {}, { estado: 'no_disponible' }, { estado: 'otra_cosa' }]) {
    assert.deepEqual(s.leerResultadoCrear(raw), { estado: 'no_disponible' });
  }
});

test('verificar y consultar: estados del contrato', () => {
  assert.deepEqual(s.leerResultadoVerificar({ estado: 'ok', codigo: 'A1B2C-3D4E5' }), { estado: 'ok', codigo: 'A1B2C-3D4E5' });
  assert.deepEqual(s.leerResultadoVerificar({ estado: 'token_invalido' }), { estado: 'token_invalido' });
  assert.deepEqual(s.leerResultadoVerificar({ estado: 'x' }), { estado: 'no_disponible' });
  const sol = { codigo: 'A1B2C-3D4E5', tipo: 'acceso', estado: 'en_curso', creada_en: '2026-12-07T22:10:00Z', vence_en: null, resuelta_en: null };
  assert.deepEqual(s.leerResultadoEstado({ estado: 'ok', solicitud: sol }), {
    estado: 'ok',
    solicitud: { codigo: 'A1B2C-3D4E5', tipo: 'acceso', estado: 'en_curso', creadaEn: '2026-12-07T22:10:00Z', venceEn: null, resueltaEn: null },
  });
  assert.deepEqual(s.leerResultadoEstado({ estado: 'ok', solicitud: { ...sol, estado: 'inventado' } }), { estado: 'no_disponible' });
  assert.deepEqual(s.leerResultadoEstado({ estado: 'no_encontrada' }), { estado: 'no_encontrada' });
  assert.deepEqual(s.leerResultadoEstado({ estado: 'demasiados_intentos' }), { estado: 'demasiados_intentos' });
  assert.deepEqual(s.leerResultadoEstado(null), { estado: 'no_disponible' });
});

test('cuerpo de la solicitud: sólo claves del contrato, todo texto, sin vacíos', () => {
  const cuerpo = s.cuerpoSolicitud({ tipo: 'arrepentimiento', nombre: '  Ana Prueba ', pedido: ' 1234 ', email: '', telefono: '   ', detalle: 'Me arrepentí' });
  assert.deepEqual(cuerpo, { tipo: 'arrepentimiento', nombre: 'Ana Prueba', pedido: '1234', detalle: 'Me arrepentí' });
  const conocidas = new Set(['tipo', 'pedido', 'nombre', 'email', 'telefono', 'detalle']);
  for (const [k, v] of Object.entries(cuerpo)) {
    assert.ok(conocidas.has(k), k);
    assert.equal(typeof v, 'string');
  }
});

// ── 4. Token del correo ───────────────────────────────────────────────────────
test('token: sólo en /solicitudes/verificar y con forma de token', () => {
  const T = 'a'.repeat(64);
  assert.equal(t.extraerToken('/solicitudes/verificar', `?t=${T}`), T);
  assert.equal(t.extraerToken('/Solicitudes/Verificar/', `?t=${T.toUpperCase()}`), T);
  assert.equal(t.extraerToken('/solicitudes/verificar', '?t=corto'), '');
  assert.equal(t.extraerToken('/solicitudes/verificar', ''), '');
  assert.equal(t.extraerToken('/', `?t=${T}`), null);
  assert.equal(t.extraerToken('/checkout', `?t=${T}`), null);
});

test('token: se saca de la URL y se entrega una sola vez', () => {
  const T = 'b'.repeat(64);
  const reemplazos = [];
  const antes = globalThis.window;
  globalThis.window = {
    location: { pathname: '/solicitudes/verificar', search: `?t=${T}`, hash: '' },
    history: { state: null, replaceState: (_s, _t, url) => reemplazos.push(url) },
  };
  try {
    t._reiniciarTokenVerificacion();
    t.capturarTokenVerificacion();
    assert.deepEqual(reemplazos, ['/solicitudes/verificar']);
    assert.equal(t.tomarTokenVerificacion(), T);
    assert.equal(t.tomarTokenVerificacion(), null);
    // Otra ruta: no toca nada.
    reemplazos.length = 0;
    globalThis.window.location = { pathname: '/productos', search: `?t=${T}`, hash: '' };
    t._reiniciarTokenVerificacion();
    t.capturarTokenVerificacion();
    assert.deepEqual(reemplazos, []);
    assert.equal(t.tomarTokenVerificacion(), null);
    // Build apagado: ni siquiera en la ruta toca la URL.
    globalThis.window.location = { pathname: '/solicitudes/verificar', search: `?t=${T}`, hash: '' };
    tApagado.capturarTokenVerificacion();
    assert.deepEqual(reemplazos, []);
    assert.equal(tApagado.tomarTokenVerificacion(), null);
  } finally {
    globalThis.window = antes;
  }
});

test('baja: el token del enlace (96 hex) sale de la URL, se entrega una vez y no se confunde con el de verificación', () => {
  const B = 'c'.repeat(96);
  assert.equal(t.extraerToken('/baja', `?t=${B}`, 'baja'), B);
  assert.equal(t.extraerToken('/Baja/', `?t=${B.toUpperCase()}`, 'baja'), B);
  assert.equal(t.extraerToken('/baja', `?t=${'c'.repeat(64)}`, 'baja'), '');
  assert.equal(t.extraerToken('/baja', `?t=${B}`), null);
  assert.equal(t.extraerToken('/solicitudes/verificar', `?t=${B}`), '');
  assert.equal(t.extraerToken('/bajas', `?t=${B}`, 'baja'), null);
  const reemplazos = [];
  const antes = globalThis.window;
  globalThis.window = {
    location: { pathname: '/baja', search: `?t=${B}&utm_source=correo`, hash: '' },
    history: { state: null, replaceState: (_s, _t, url) => reemplazos.push(url) },
  };
  try {
    t._reiniciarTokenVerificacion();
    t.capturarTokenVerificacion();
    assert.deepEqual(reemplazos, ['/baja']);
    assert.equal(t.tomarTokenVerificacion(), null);
    assert.equal(t.tomarTokenBaja(), B);
    assert.equal(t.tomarTokenBaja(), null);
    // Build apagado: no toca la URL.
    reemplazos.length = 0;
    tApagado.capturarTokenVerificacion();
    assert.deepEqual(reemplazos, []);
    assert.equal(tApagado.tomarTokenBaja(), null);
  } finally {
    globalThis.window = antes;
  }
});

test('baja: respuestas del servidor, falla cerrado y nunca muestra un contacto sin máscara', () => {
  const ok = { estado: 'ok', canal: 'email', contacto: 'm***@dominio.com', preferencia: 'alta' };
  assert.deepEqual(bajas.leerResultadoBaja(ok), ok);
  assert.deepEqual(bajas.leerResultadoBaja({ ...ok, canal: 'whatsapp', contacto: '***1234', preferencia: 'baja' }), { estado: 'ok', canal: 'whatsapp', contacto: '***1234', preferencia: 'baja' });
  for (const estado of ['token_invalido', 'demasiados_intentos']) {
    assert.deepEqual(bajas.leerResultadoBaja({ estado }), { estado });
    assert.deepEqual(bajas.leerResultadoAplicarBaja({ estado }), { estado });
  }
  const malos = [
    null, undefined, 'ok', [], {}, { estado: 'no_disponible' }, { estado: 'otra' },
    { ...ok, contacto: 'maria@dominio.com' }, { ...ok, contacto: '1134567890' }, { ...ok, contacto: '' },
    { ...ok, contacto: '***<b>' }, { ...ok, contacto: `***${'x'.repeat(200)}` },
    { ...ok, canal: 'sms' }, { ...ok, preferencia: 'quizas' }, { ...ok, preferencia: undefined },
  ];
  for (const m of malos) assert.deepEqual(bajas.leerResultadoBaja(m), { estado: 'no_disponible' }, JSON.stringify(m));
  assert.deepEqual(bajas.leerResultadoAplicarBaja({ estado: 'ok', preferencia: 'baja' }), { estado: 'ok', preferencia: 'baja' });
  for (const m of [null, {}, { estado: 'ok' }, { estado: 'ok', preferencia: 'x' }]) assert.deepEqual(bajas.leerResultadoAplicarBaja(m), { estado: 'no_disponible' });
});

test('baja: un token mal formado no llega al servidor y abrir el enlace no da de baja solo', async () => {
  assert.deepEqual(await bajas.consultarBaja('corto'), { estado: 'token_invalido' });
  assert.deepEqual(await bajas.aplicarBaja('d'.repeat(64), 'baja'), { estado: 'token_invalido' });
  const p = code('src/pages/legal/Baja.tsx');
  assert.doesNotMatch(p, /dangerouslySetInnerHTML|innerHTML|<input|checkbox/);
  // aplicarBaja sólo se llama desde `cambiar`, que corre con un clic; el efecto sólo consulta.
  assert.equal(p.match(/aplicarBaja\(/g).length, 1);
  const efecto = p.slice(p.indexOf('useEffect(() => {'), p.indexOf('const cambiar'));
  assert.match(efecto, /consultarBaja\(token\)/);
  assert.doesNotMatch(efecto, /aplicarBaja/);
  assert.match(code('src/components/legal/rutasLegales.tsx'), /<Route path=\{RUTA_BAJA\}/);
  assert.match(code('src/lib/legal/bajas.ts'), /p_token: token/);
});

test('main.tsx: el token se captura antes de la atribución, de Clarity y del render', () => {
  const m = code('src/main.tsx');
  const en = (x) => {
    const i = m.indexOf(x);
    assert.ok(i >= 0, x);
    return i;
  };
  const captura = en('capturarTokenVerificacion();');
  assert.ok(captura < en('captureAttribution();'));
  assert.ok(captura < en('iniciarClarity();'));
  assert.ok(captura < en('createRoot('));
});

test('las solicitudes viajan en el cuerpo, nunca en la URL', () => {
  for (const f of ['src/pages/legal/Solicitudes.tsx', 'src/pages/legal/comun.tsx']) {
    assert.doesNotMatch(code(f), /useNavigate|useSearchParams|location\.(search|hash|href)|history\.(push|replace)State/, f);
    assert.doesNotMatch(code(f), /localStorage|sessionStorage|document\.cookie/, f);
  }
  assert.match(src('src/pages/legal/comun.tsx'), /data-clarity-mask="true"/);
});

// ── 5. Guardas estáticas de B0 ────────────────────────────────────────────────
test('una sola capa de privacidad, montada por Classic y por las plantillas', () => {
  const capa = code('src/components/legal/CapaPrivacidad.tsx');
  assert.match(capa, /<ClarityLoader \/>/);
  assert.match(capa, /<AvisoPrivacidad \/>/);
  for (const f of ['src/App.tsx', 'src/templates/TemplateApp.tsx']) {
    const c = code(f);
    assert.match(c, /<CapaPrivacidad \/>/, `${f} monta la capa`);
    // Nadie más monta sus piezas por separado: si alguien las suma a mano, se desincronizan.
    assert.doesNotMatch(c, /<ClarityLoader\b|<AvisoPrivacidad\b/, `${f} no monta las piezas sueltas`);
    assert.match(c, /rutasLegales\(/, `${f} registra las rutas legales`);
  }
  // La capa va dentro del router y del carrito (ClarityLoader los necesita).
  const tpl = code('src/templates/TemplateApp.tsx');
  assert.ok(tpl.indexOf('<BrowserRouter>') < tpl.indexOf('<CapaPrivacidad />'));
  assert.ok(tpl.indexOf('<CapaPrivacidad />') < tpl.indexOf('</BrowserRouter>'));
  assert.ok(tpl.indexOf('<CartProvider>') < tpl.indexOf('<CapaPrivacidad />'));
  // La vista previa de desarrollo mira una tienda real: sin medición.
  // Integración LEG: en la vista previa de desarrollo la capa sólo se monta con el interruptor ?pc_dev_capa=1,
  // que depende de import.meta.env.DEV (en producción es false literal).
  assert.ok(tpl.includes('{(!devPreview || devCapaPrivacidad) && <CapaPrivacidad />}'));
  assert.match(code('src/templates/shared/devAtelier2.ts'), /devCapaPrivacidad: boolean =\s+import\.meta\.env\.DEV && /);
  // Y la red de seguridad del pie, siempre.
  assert.match(tpl, /<PieLegalRespaldo \/>/);
});

function archivos(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? archivos(p) : /\.tsx$/.test(n) ? [p] : [];
  });
}

test('toda plantilla tiene un pie y todo pie monta la pieza legal común', () => {
  const base = resolve(repoRoot, 'src/templates');
  // Plantilla = carpeta que monta TemplateApp o que tiene receta (host de recetas, VIS-03).
  // core, host y registry son infraestructura compartida, sin pie propio.
  const enTemplateApp = new Set([...code('src/templates/TemplateApp.tsx').matchAll(/import\('\.\/([a-z0-9]+)\//g)].map((m) => m[1]));
  const carpetas = readdirSync(base).filter(
    (n) => statSync(join(base, n)).isDirectory() && n !== 'shared' && (enTemplateApp.has(n) || existsSync(join(base, n, 'recipe.ts'))),
  );
  assert.ok(carpetas.length >= 4, carpetas.join(', '));
  for (const carpeta of carpetas) {
    const conPie = archivos(join(base, carpeta)).filter((f) => /<footer\b/.test(readFileSync(f, 'utf8')));
    assert.ok(conPie.length > 0, `la plantilla «${carpeta}» no tiene pie`);
    for (const f of conPie) {
      const c = readFileSync(f, 'utf8');
      const pies = c.split(/<footer\b/).slice(1).map((x) => x.split('</footer>')[0]);
      // `preferencias={!privacy}`: en el host de recetas el pie de la plantilla ya ofrece
      // «Preferencias de privacidad» (usePrivacyPreferences) y la pieza legal no lo repite.
      for (const cuerpo of pies) assert.match(cuerpo, /<PieLegal plantilla="[a-z0-9]+"(?: preferencias=\{!privacy\})? \/>/, `${f}: el pie no monta <PieLegal>`);
    }
  }
  // Toda plantilla completa registrada sale de una de esas carpetas.
  const kits = [...code('src/templates/TemplateApp.tsx').matchAll(/import\('\.\/([a-z0-9]+)\//g)].map((m) => m[1]);
  assert.ok(kits.length >= 3);
  for (const k of kits) assert.ok(carpetas.includes(k), k);
});

test('Classic: pieza legal en el pie y su enlace de preferencias, intacto', () => {
  const pieClassic = src('src/components/Footer.tsx');
  assert.match(pieClassic, /<PieLegal plantilla="classic" preferencias=\{false\} \/>/);
  assert.match(pieClassic, /onClick=\{abrirPreferenciasPrivacidad\}/);
  assert.match(pieClassic, /useClarityDisponible\(\)/);
});

test('cada plantilla viste la pieza con su variante', () => {
  const tipo = src('src/components/legal/PieLegal.tsx').match(/export type PlantillaPie = ([^;]+);/)[1];
  const variantes = [...tipo.matchAll(/'([a-z0-9]+)'/g)].map((m) => m[1]);
  const css = {
    classic: 'src/components/legal/legal.css', respaldo: 'src/components/legal/legal.css',
    atelier: 'src/templates/atelier/atelier.css', atelier2: 'src/templates/atelier2/atelier2.css',
    distrito: 'src/templates/distrito/distrito.css', momentum: 'src/templates/momentum/momentum.css',
    mostrador: 'src/templates/mostrador/mostrador.css',
  };
  for (const v of variantes) {
    assert.ok(css[v], `la variante «${v}» no tiene estilos declarados en esta prueba`);
    assert.match(src(css[v]), new RegExp(`\\.pc-legal--${v}\\b`), v);
  }
});

test('registro del pie: la red de seguridad sabe si algún pie ya la montó', () => {
  pie._reiniciarPieLegal();
  let avisos = 0;
  const baja = pie.suscribirPieLegal(() => avisos++);
  assert.equal(pie.hayPieLegal(), false);
  const desmontar = pie.registrarPieLegal();
  assert.equal(pie.hayPieLegal(), true);
  desmontar();
  assert.equal(pie.hayPieLegal(), false);
  assert.equal(avisos, 2);
  baja();
});

test('la pieza legal no muestra nada sin datos y no agrega casillas al checkout', () => {
  const p = code('src/components/legal/PieLegal.tsx');
  assert.match(p, /if \(!hayAlgo\) return null;/);
  // El contenido (con su CSS y su ícono) baja aparte y sólo si hay algo que mostrar;
  // las lecturas y sus validaciones, recién al consultar.
  assert.match(p, /lazy\(\(\) => import\('\.\/PieLegalContenido'\)\)/);
  assert.doesNotMatch(p, /legal\.css|lucide-react/);
  const fuente = code('src/lib/legal/fuente.ts');
  assert.match(fuente, /await import\('\.\/consulta'\)/);
  assert.doesNotMatch(fuente, /import \{[^}]*\} from '\.\/datos'|supabase/);
  const ch = code('src/components/legal/EnlacesLegalesCheckout.tsx');
  assert.match(ch, /if \(!terminos && !privacidad\) return null;/);
  assert.doesNotMatch(ch, /<input|checkbox/);
  assert.match(code('src/components/legal/rutasLegales.tsx'), /if \(!LEGAL_TIENDA_ENABLED \|\| [^)]+\) return null;/);
});

// ── 6. Vistas previas ─────────────────────────────────────────────────────────
test('vista previa: lee la información legal, no crea ni consulta solicitudes', () => {
  const SB = 'https://x.supabase.co';
  for (const rpc of ['leg_datos_tienda', 'leg_documentos_tienda', 'leg_documento_tienda', 'leg_solicitudes_tienda']) {
    assert.ok(READ_RPCS.has(rpc), rpc);
    assert.equal(blockedReason('POST', `${SB}/rest/v1/rpc/${rpc}`), null, rpc);
  }
  for (const rpc of ['leg_solicitud_crear', 'leg_solicitud_verificar', 'leg_solicitud_estado']) {
    assert.equal(blockedReason('POST', `${SB}/rest/v1/rpc/${rpc}`), `rpc ${rpc}`, rpc);
  }
  assert.equal(blockedReason('POST', `${SB}/functions/v1/leg-solicitudes-correo`), 'función');
});
