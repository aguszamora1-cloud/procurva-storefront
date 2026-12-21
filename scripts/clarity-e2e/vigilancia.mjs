// CLARITY-1C.3 · control diario de la versión y la configuración del script de Microsoft.
//
// No fija ni aloja una copia del script: sólo LEE lo que Microsoft sirve hoy y
// lo compara con lo verificado en el laboratorio.
//
//  1. Pide el tag del proyecto (https://www.clarity.ms/tag/<id>).
//  2. Extrae: versión de clarity.js, configuración ("track", "drop", "expire",
//     "cookies", "content", host de subida) y la plantilla del tag (el código del
//     tag sin la configuración: ahí vive, por ejemplo, la sincronización c.gif).
//  3. Descarga clarity.js de esa versión y calcula su sha256 (la misma versión
//     con contenido distinto también es un cambio).
//  4. Compara con versiones-verificadas.json. Si algo no está validado: aviso.
//
// Uso:
//   node scripts/clarity-e2e/vigilancia.mjs [--proyecto=zk05l0wzs0] [--salida=<dir>] [--avisar]
//   node scripts/clarity-e2e/vigilancia.mjs --verificar --dists=<dir> (--sintetica | --har=<dir>) --cert=<dir> [--salida=<dir>] [--rendimiento]
//   node scripts/clarity-e2e/vigilancia.mjs --registrar=<verificacion.json> --responsable="<nombre>"
//
// Control centralizado (GitHub Actions, .github/workflows/clarity-vigilancia.yml):
//   node scripts/clarity-e2e/vigilancia.mjs --todos --ci --salida=<dir>
//     [--verificar --dists=<dir> --sintetica --cert=<dir> --rendimiento]
//   --todos: controla cada proyecto del registro; la verificación corre sobre el
//            proyecto de pruebas (proyectoPorDefecto), nunca sobre el de producción.
//   --ci: sin notificación de Windows; deja resumen.md (para el aviso en GitHub).
//   --sintetica: P7 y P8 corren sobre la tienda SINTÉTICA (tienda-sintetica.mjs,
//            datos inventados), sin grabaciones de comercios. Es lo que usa GitHub.
//   --solo-sinteticas: sólo P1–P6. Una verificación así NO deja la versión validada.
//   Ninguna verificación registra nada: una versión queda «validada» sólo cuando
//   una persona revisa la evidencia y corre --registrar (por PR).
//
// Códigos de salida: 0 todo validado · 10 versión, contenido o plantilla no
// validados · 20 configuración distinta de la esperada · 30 tag inaccesible o
// sin configuración (proyecto borrado o ID equivocado) · 40 verificación fallida.
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { esSintetica } from './tienda-sintetica.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const REGISTRO = path.join(AQUI, 'versiones-verificadas.json');
const args = process.argv.slice(2);
const opt = (k, d = null) => { const a = args.find((x) => x === `--${k}` || x.startsWith(`--${k}=`)); return a ? (a.includes('=') ? a.slice(a.indexOf('=') + 1) : true) : d; };
const registro = JSON.parse(fs.readFileSync(REGISTRO, 'utf8'));
const PROYECTO = String(opt('proyecto', registro.proyectoPorDefecto));
const SALIDA = path.resolve(String(opt('salida', path.join(process.env.LOCALAPPDATA || '.', 'ProCurva', 'clarity-vigilancia'))));
fs.mkdirSync(SALIDA, { recursive: true });
const ahoraART = () => new Date(Date.now() - 3 * 3600e3).toISOString().replace('T', ' ').slice(0, 19) + ' ART';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function bajar(url) {
  return new Promise((ok) => {
    https.get(url, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/147.0 Safari/537.36' }, timeout: 20000 }, (r) => {
      const b = []; r.on('data', (c) => b.push(c)); r.on('end', () => ok({ status: r.statusCode, cuerpo: Buffer.concat(b) }));
    }).on('error', (e) => ok({ status: 0, error: String(e.message), cuerpo: Buffer.alloc(0) })).on('timeout', function () { this.destroy(new Error('tiempo agotado')); });
  });
}

/** Lee lo que Microsoft sirve hoy para el proyecto. */
export async function leerEstado(proyecto) {
  const tag = await bajar(`https://www.clarity.ms/tag/${proyecto}`);
  const texto = tag.cuerpo.toString('utf8');
  const mCfg = /\{"projectId".*\}(?=\);?\s*$)/s.exec(texto.trim());
  let config = null;
  try { config = mCfg ? JSON.parse(mCfg[0]) : null; } catch { config = null; }
  const src = /src="(https:\/\/scripts\.clarity\.ms\/([^/"]+)\/clarity\.js)"/.exec(texto);
  const estado = {
    fecha: ahoraART(), proyecto, tagStatus: tag.status, tagError: tag.error || null,
    version: src?.[2] || null, beta: /beta|alpha|rc/i.test(src?.[2] || ''),
    plantillaTag: mCfg ? sha(texto.replace(mCfg[0], '<config>').replace(/scripts\.clarity\.ms\/[^/"]+\//, 'scripts.clarity.ms/<v>/')) : null,
    sincronizacionEnTag: [...texto.matchAll(/https:\/\/[a-z0-9.-]+\/c\.gif/g)].map((m) => m[0]),
    sincronizacionCondicionada: /ad_Storage\)?\s*&&|"granted"==\(null==\w\?void 0:\w\.ad_Storage\)/.test(texto),
    config: config && { track: config.track, content: config.content, expire: config.expire, cookies: config.cookies, upload: config.upload, drop: config.drop },
    script: null,
  };
  // Versión forzada (tag-forzado.mjs): las pruebas corren con ESA versión, y es la que queda en la evidencia.
  const forzada = process.env.CLARITY_E2E_VERSION_FORZADA;
  if (src && forzada && proyecto === PROYECTO) {
    estado.versionDelTag = src[2]; estado.forzada = true; estado.version = forzada; estado.beta = /beta|alpha|rc/i.test(forzada);
    src[1] = `https://scripts.clarity.ms/${forzada}/clarity.js`;
  }
  if (src) {
    const s = await bajar(src[1]);
    estado.script = { url: src[1], status: s.status, bytes: s.cuerpo.length, sha256: s.status === 200 ? sha(s.cuerpo) : null };
  }
  return estado;
}

/** Diferencias contra lo esperado y lo validado. */
export function comparar(estado, reg) {
  const alertas = [];
  const esperado = reg.proyectos[estado.proyecto]?.configEsperada;
  if (estado.tagStatus !== 200 || !estado.config) {
    alertas.push({ codigo: 30, tipo: 'tag', detalle: `El tag respondió ${estado.tagStatus}${estado.tagError ? ` (${estado.tagError})` : ''} sin configuración: Clarity NO carga en este proyecto (borrado, ID equivocado o caída de Microsoft).` });
    return alertas;
  }
  if (!esperado) alertas.push({ codigo: 20, tipo: 'config', detalle: `Proyecto ${estado.proyecto} sin configuración esperada en el registro.` });
  else {
    const c = estado.config;
    for (const k of ['track', 'content', 'expire']) if (c[k] !== esperado[k]) alertas.push({ codigo: 20, tipo: 'config', detalle: `${k}: esperado ${JSON.stringify(esperado[k])}, servido ${JSON.stringify(c[k])}${k === 'track' && c.track ? ' (Cookies volvió a ON en el panel: reaparecen MUID y c.gif)' : ''}` });
    if (JSON.stringify([...(c.cookies || [])].sort()) !== JSON.stringify([...esperado.cookies].sort())) alertas.push({ codigo: 20, tipo: 'config', detalle: `cookies leídas: esperado ${esperado.cookies.join(',')}, servido ${(c.cookies || []).join(',')}` });
    if (!new RegExp(esperado.uploadHost).test(String(c.upload || ''))) alertas.push({ codigo: 20, tipo: 'config', detalle: `host de subida fuera de lo esperado: ${c.upload}` });
    const drop = new Set(c.drop || []);
    const faltan = esperado.drop.filter((p) => !drop.has(p));
    const sobran = [...drop].filter((p) => !esperado.drop.includes(p));
    if (faltan.length) alertas.push({ codigo: 20, tipo: 'config', detalle: `parámetros que dejaron de enmascararse en el panel: ${faltan.join(', ')} (el código igual los bloquea)` });
    if (sobran.length) alertas.push({ codigo: 20, tipo: 'config', detalle: `parámetros nuevos en el panel (no es un riesgo, actualizar el registro): ${sobran.join(', ')}` });
  }
  const plantilla = reg.plantillasTag.find((p) => p.sha256 === estado.plantillaTag);
  if (!plantilla || plantilla.estado !== 'validada') alertas.push({ codigo: 10, tipo: 'plantilla', detalle: `Código del tag ${plantilla ? `en estado "${plantilla.estado}"` : 'NUEVO (nunca verificado)'}: ${estado.plantillaTag?.slice(0, 12)}…; sincronización en el tag: ${estado.sincronizacionEnTag.join(', ') || 'ninguna'}${estado.sincronizacionEnTag.length ? (estado.sincronizacionCondicionada ? ' (condicionada a ad_Storage granted)' : ' (SIN condición de consentimiento)') : ''}` });
  const v = reg.versiones.find((x) => x.version === estado.version);
  if (!estado.script || estado.script.status !== 200) alertas.push({ codigo: 10, tipo: 'version', detalle: `No se pudo descargar clarity.js ${estado.version}` });
  else if (!v) alertas.push({ codigo: 10, tipo: 'version', detalle: `Versión NUEVA no validada: ${estado.version}${estado.beta ? ' (beta)' : ''}` });
  else if (v.sha256 !== estado.script.sha256) alertas.push({ codigo: 10, tipo: 'version', detalle: `Misma versión ${estado.version} con contenido DISTINTO (sha ${estado.script.sha256.slice(0, 12)}…, validado ${v.sha256.slice(0, 12)}…)` });
  else if (v.estado !== 'validada') alertas.push({ codigo: 10, tipo: 'version', detalle: `Versión ${estado.version} en estado "${v.estado}": ${v.nota || ''}` });
  return alertas;
}

function avisarWindows(titulo, texto) {
  if (process.platform !== 'win32') return;
  const ps = `Add-Type -AssemblyName System.Windows.Forms; $n = New-Object System.Windows.Forms.NotifyIcon; $n.Icon = [System.Drawing.SystemIcons]::Warning; $n.Visible = $true; $n.ShowBalloonTip(30000, '${titulo.replace(/'/g, "''")}', '${texto.replace(/'/g, "''").slice(0, 250)}', 'Warning'); Start-Sleep -Seconds 31; $n.Dispose()`;
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'ignore', windowsHide: true });
}

// ── Verificación: corre las pruebas de privacidad (y opcionalmente rendimiento) ──
function correr(nombre, script, argumentos, salida) {
  fs.mkdirSync(salida, { recursive: true });
  const r = spawnSync(process.execPath, [path.join(AQUI, script), ...argumentos], { encoding: 'utf8', maxBuffer: 64 << 20 });
  fs.writeFileSync(path.join(salida, `${nombre}.log`), (r.stdout || '') + (r.stderr || ''));
  return r.status;
}

function verificar(estado) {
  const dists = opt('dists'), cert = opt('cert');
  const har = opt('har') || (opt('sintetica') ? path.join(AQUI, 'sintetica') : null);
  const datos = esSintetica(har) ? 'tienda sintética' : har ? 'grabación local' : 'sin tienda';
  const soloSinteticas = !!opt('solo-sinteticas');
  if (!cert || (!soloSinteticas && (!dists || !har))) { console.error('--verificar necesita --cert y, salvo con --solo-sinteticas, --dists (con lab-real y lab-A) y --sintetica o --har'); process.exit(2); }
  const dir = path.join(SALIDA, `verificacion-${estado.version}-${Date.now()}`);
  const pruebas = [];
  const lee = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

  // 1. Cookies e identificadores (configuración B: cookies OFF, ads denied, analytics granted).
  correr('cookies', 'cookies.mjs', [PROYECTO, cert, path.join(dir, 'cookies'), '--config=B', '--analytics=granted'], dir);
  const ck = lee(path.join(dir, 'cookies', 'config-B', 'cookies.json')) || lee(path.join(dir, 'cookies', 'cookies.json'));
  const terceros = (ck?.cookiesFinal || []).filter((c) => c.tercero);
  const propias = (ck?.cookiesFinal || []).filter((c) => !c.tercero).map((c) => c.nombre).sort();
  const msSetCookie = (ck?.setCookieIntentados || []);
  pruebas.push({ id: 'P1', nombre: 'Sin sincronización c.gif', ok: !!ck && ck.sincronizacion.length === 0, detalle: ck ? `${ck.sincronizacion.length} pedidos` : 'sin resultado' });
  pruebas.push({ id: 'P2', nombre: 'Sin cookies de terceros ni Set-Cookie de Microsoft', ok: !!ck && terceros.length === 0 && msSetCookie.length === 0, detalle: ck ? `terceros: ${terceros.map((c) => c.nombre).join(',') || 'ninguna'}; Set-Cookie: ${msSetCookie.length}` : 'sin resultado' });
  pruebas.push({ id: 'P3', nombre: 'Sólo _clck y _clsk propias', ok: !!ck && propias.every((n) => ['_clck', '_clsk'].includes(n)), detalle: propias.join(',') || 'ninguna' });
  pruebas.push({ id: 'P4', nombre: 'Señal de consentimiento [5,0,1] (ads denied)', ok: !!ck && ck.senalesDeConsentimientoTransmitidas.length > 0 && ck.senalesDeConsentimientoTransmitidas.every((s) => s === '[5,0,1]'), detalle: ck?.senalesDeConsentimientoTransmitidas.join(' ') || 'sin resultado' });
  pruebas.push({ id: 'P5', nombre: 'Continuidad de sesión y usuario', ok: !!ck && Object.keys(ck.continuidad ?? {}).length === 4 && Object.values(ck.continuidad).every(x => x === true), detalle: ck ? JSON.stringify(ck.continuidad) : 'sin resultado' });

  // 2. Parámetros enmascarados antes de transmitir.
  correr('parametros', 'parametros.mjs', [PROYECTO, cert, path.join(dir, 'parametros')], dir);
  const pm = lee(path.join(dir, 'parametros', 'parametros.json'));
  pruebas.push({ id: 'P6', nombre: 'Parámetros del panel enmascarados antes de transmitir', ok: !!pm && pm.dictamen.startsWith('ENMASCARADO'), detalle: pm?.dictamen || 'sin resultado' });

  // 3. La tienda con el script real: aislamiento, checkout, rechazo, revocación, Strict.
  //    Con --sintetica corre sobre datos inventados; con --solo-sinteticas queda pendiente.
  if (soloSinteticas) {
    const resultado = { fecha: ahoraART(), proyecto: PROYECTO, estado, alcance: 'sinteticas', datos: 'página sintética', pendientes: ['P7', 'P8'], pruebas, ok: pruebas.every((p) => p.ok), carpeta: dir };
    fs.writeFileSync(path.join(dir, 'verificacion.json'), JSON.stringify(resultado, null, 2));
    console.table(pruebas.map(({ id, nombre, ok, detalle }) => ({ id, nombre, ok: ok ? 'BIEN' : 'FALLA', detalle: String(detalle).slice(0, 90) })));
    console.log(`${resultado.ok ? 'P1–P6 BIEN (faltan P7 y P8 en el laboratorio local)' : 'VERIFICACIÓN FALLIDA'} · ${path.join(dir, 'verificacion.json')}`);
    return resultado;
  }
  const st = correr('real', 'real.mjs', [path.join(dists, 'lab-real'), har, cert, path.join(dir, 'real'), '--solo=R1,R2,R3,R4,R5,R6,R9,R10,R11,R13'], dir);
  const rl = lee(path.join(dir, 'real', 'resultado-real.json'));
  pruebas.push({ id: 'P7', nombre: `Tienda con script real (R1–R6, R9–R11, R13), ${datos}`, ok: st === 0 && rl?.total === 10 && rl.ok === 10, detalle: rl ? `${rl.ok}/${rl.total}` : 'sin resultado' });

  // 4. Rendimiento (opcional: ~25 min). Umbrales de CLARITY-0.1 §7.
  if (opt('rendimiento')) {
    correr('perf', 'perf-real.mjs', [dists, har, cert, path.join(dir, 'perf'), String(opt('corridas', '8'))], dir);
    const pf = lee(path.join(dir, 'perf', 'perf-real.json'));
    // Presupuesto de Clarity (C contra A). INP móvil +35 ms: excepción aprobada por Agus
    // el 29/11; escritorio sigue en +20 ms. p75 ≤ 1,5 × límite y CLS 0, como antes.
    const LIM = { escritorio: { lcp: 100, inp: 20, tbt: 50, cls: 0 }, movil: { lcp: 100, inp: 35, tbt: 50, cls: 0 } };
    // INP absoluto de la tienda con Clarity: p75 dentro de «bueno» de Google (≤ 200 ms).
    const INP_ABSOLUTO = 200;
    const filas = (pf?.tabla || []).filter((f) => f.metrica in LIM.escritorio);
    const excede = (f, n, lim) => f[`${n} med`] > lim || (lim > 0 && f[`${n} p75`] > 1.5 * lim) || (f.metrica === 'cls' && f[`${n} p75`] > 0);
    const malas = filas.filter((f) => excede(f, 'C-A', LIM[f.disp][f.metrica]))
      .map((f) => `${f.disp}/${f.visita}/${f.metrica} med ${f['C-A med']} p75 ${f['C-A p75']} (límite ${LIM[f.disp][f.metrica]})`);
    const absolutas = filas.filter((f) => f.metrica === 'inp' && f['C p75'] > INP_ABSOLUTO).map((f) => `${f.disp}/${f.visita}/inp absoluto p75 ${f['C p75']} > ${INP_ABSOLUTO}`);
    // Tienda sin Clarity habilitado (O contra AO): sin costo, con los límites de escritorio en las medianas.
    const otra = pf?.conOtra ? filas.filter((f) => f['O-AO med'] > LIM.escritorio[f.metrica] || (f.metrica === 'cls' && f['O-AO p75'] > 0))
      .map((f) => `sin Clarity ${f.disp}/${f.visita}/${f.metrica} med ${f['O-AO med']}`) : ['sin la tienda sin Clarity (falta vr-producto.txt)'];
    if (pf?.clarityEnOtra) otra.push('la tienda sin Clarity habilitado pidió el script');
    // Una tabla truncada puede tener cero excesos aun faltando mediciones.
    const sinMedir = [...(pf?.coberturaInsuficiente ?? ['sin informe de cobertura'])];
    for (const disp of Object.keys(LIM)) for (const visita of ['primera', 'repetida']) {
      for (const metrica of Object.keys(LIM[disp])) {
        const celdas = filas.filter(f => f.disp === disp && f.visita === visita && f.metrica === metrica);
        if (celdas.length !== 1 || !Number.isFinite(celdas[0]['C-A p75']) ||
            (metrica === 'inp' && !Number.isFinite(celdas[0]['C p75']))) sinMedir.push([disp, visita, metrica].join('/'));
      }
    }
    const filasNaN = filas.filter((f) => !Number.isFinite(f['C-A med']) || (pf?.conOtra && !Number.isFinite(f['O-AO med']))).map((f) => `${f.disp}/${f.visita}/${f.metrica}`);
    const invalida = !pf || !pf.clarityCargo || sinMedir.length > 0 || filasNaN.length > 0;
    const problemas = [...malas, ...absolutas, ...otra];
    pruebas.push({ id: 'P8', nombre: 'Rendimiento dentro de los umbrales', ok: !invalida && problemas.length === 0,
      detalle: !pf ? 'sin resultado' : !pf.clarityCargo ? 'medición inválida (Clarity no cargó en C)' : invalida ? `medición inválida (faltan muestras: ${[...sinMedir, ...filasNaN].join('; ')})` : (problemas.join('; ') || `todas cumplen (reintentos: ${pf.reintentos || 0})`) });
  }

  const pendientes = opt('rendimiento') ? [] : ['P8'];
  const resultado = { fecha: ahoraART(), proyecto: PROYECTO, estado, alcance: 'completa', datos, pendientes, pruebas, ok: pruebas.every((p) => p.ok), carpeta: dir };
  fs.writeFileSync(path.join(dir, 'verificacion.json'), JSON.stringify(resultado, null, 2));
  console.table(pruebas.map(({ id, nombre, ok, detalle }) => ({ id, nombre, ok: ok ? 'BIEN' : 'FALLA', detalle: String(detalle).slice(0, 90) })));
  console.log(`${resultado.ok ? 'VERIFICACIÓN BIEN' : 'VERIFICACIÓN FALLIDA'} · ${path.join(dir, 'verificacion.json')}`);
  return resultado;
}

// ── Registrar una versión verificada (lo hace una persona, después de revisar) ──
function registrar(archivo) {
  const v = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  const responsable = opt('responsable');
  // No confiar en un ok agregado si faltan casos o hay resultados contradictorios.
  const ids = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'];
  const n = Array.isArray(v.pruebas) ? v.pruebas.length : 0;
  const estado = v.estado;
  if (v.ok !== true || n < 6 || n > 8 ||
      !v.pruebas.every((p, i) => p?.id === ids[i] && p.ok === true && p.detalle && p.detalle !== 'sin resultado') ||
      (n >= 7 && v.pruebas[6].detalle !== '10/10') ||
      JSON.stringify(v.pendientes) !== JSON.stringify(ids.slice(n)) ||
      v.alcance !== (n === 6 ? 'sinteticas' : 'completa') ||
      !estado?.version || v.proyecto !== estado.proyecto || estado.script?.status !== 200 ||
      !/^[a-f0-9]{64}$/.test(estado.script.sha256) || !/^[a-f0-9]{64}$/.test(estado.plantillaTag) ||
      !(estado.script.bytes > 0) || !v.fecha || !v.carpeta ||
      (estado.sincronizacionEnTag?.length && !estado.sincronizacionCondicionada) ||
      comparar(estado, registro).some(a => a.codigo !== 10)) {
    console.error('Evidencia fallida, incompleta o incompatible con el panel: no se registra.');
    process.exit(40);
  }
  if (typeof responsable !== 'string' || !responsable.trim() || /^<.*>$/.test(responsable.trim())) { console.error('Falta --responsable="<nombre>"'); process.exit(2); }
  const e = v.estado;
  // comparar() busca por número. Nunca agregar otro archivo con el mismo
  // número sin una revisión específica del reemplazo en el PR.
  if (registro.versiones.some(x => x.version === e.version && x.sha256 !== e.script.sha256)) {
    console.error('El contenido cambió bajo la misma versión. Revisar y sustituir el registro anterior por PR.');
    process.exit(40);
  }
  const pruebas = v.pruebas.map((p) => `${p.id} ${p.ok ? 'BIEN' : 'FALLA'}`).join(', ');
  const conPerf = v.pruebas.some((p) => p.id === 'P8');
  const conTienda = v.pruebas.some((p) => p.id === 'P7');
  const ver = registro.versiones.find((x) => x.version === e.version && x.sha256 === e.script.sha256);
  // Sólo P1–P8 completas dejan la versión "validada": cualquier otro estado sigue avisando [10].
  const estadoVersion = !conTienda ? 'privacidad sintética validada, faltan P7 y rendimiento' : conPerf ? 'validada' : 'privacidad validada, falta rendimiento';
  if (ver?.estado === 'validada' && estadoVersion !== 'validada') {
    console.error('Un ensayo parcial no reemplaza la evidencia completa.');
    process.exit(40);
  }
  const entrada = { version: e.version, sha256: e.script.sha256, bytes: e.script.bytes, estado: estadoVersion, verificada: v.fecha, responsable, pruebas, evidencia: v.carpeta, ...(v.digestZip ? { digestZip: v.digestZip } : {}) };
  if (ver) Object.assign(ver, entrada); else registro.versiones.push(entrada);
  const pl = registro.plantillasTag.find((p) => p.sha256 === e.plantillaTag);
  const plEntrada = { sha256: e.plantillaTag, estado: conTienda ? 'validada' : 'privacidad sintética validada, falta P7', verificada: v.fecha, responsable, sincronizacion: e.sincronizacionEnTag, condicionada: e.sincronizacionCondicionada };
  if (!pl) registro.plantillasTag.push(plEntrada);
  else if (conTienda || pl.estado !== 'validada') Object.assign(pl, plEntrada);
  fs.writeFileSync(REGISTRO, JSON.stringify(registro, null, 2) + '\n');
  console.log(`Registrado ${e.version} (${entrada.estado}) y plantilla ${e.plantillaTag.slice(0, 12)}… en ${REGISTRO}`);
}

// ── Resumen para el aviso de GitHub (issue) ──────────────────────────────────
const SIGNIFICADO = { 0: 'todo validado', 10: 'versión, contenido o plantilla no validados', 20: 'configuración del panel distinta de la esperada', 30: 'tag sin configuración: Clarity no carga', 40: 'VERIFICACIÓN FALLIDA: regresión de privacidad' };
function resumenMarkdown(controles, verificacion, final) {
  const l = [`## Control de Clarity · ${ahoraART()}`, '', `**Resultado: [${final}] ${SIGNIFICADO[final] || ''}**`, ''];
  l.push('| Proyecto | Rol | clarity.js | sha256 | Cookies (track) | Parámetros | Código |', '|---|---|---|---|---|---|---|');
  for (const { estado: e, codigo } of controles) l.push(`| \`${e.proyecto}\` | ${registro.proyectos[e.proyecto]?.rol || 'sin registrar'} | ${e.version ?? '-'} | \`${e.script?.sha256?.slice(0, 12) ?? '-'}…\` | ${e.config?.track} | ${e.config?.drop?.length ?? '-'} | ${codigo} |`);
  const alertas = controles.flatMap((c) => c.alertas.map((a) => `- \`${c.estado.proyecto}\` [${a.codigo}] ${a.detalle}`));
  if (alertas.length) l.push('', '### Alertas', ...alertas);
  if (verificacion) {
    l.push('', `### Pruebas obligatorias (${verificacion.alcance === 'sinteticas' ? 'P1–P6, página sintética' : `P1–P${verificacion.pendientes?.includes('P8') ? '7' : '8'}, ${verificacion.datos}`})`, '', '| Prueba | Resultado | Detalle |', '|---|---|---|');
    for (const p of verificacion.pruebas) l.push(`| ${p.id} ${p.nombre} | ${p.ok ? 'BIEN' : '**FALLA**'} | ${String(p.detalle).replace(/\|/g, '/').slice(0, 160)} |`);
    if (verificacion.pendientes?.length) l.push('', `Pendientes: ${verificacion.pendientes.join(', ')}. Hasta correrlas, la versión **no** queda validada.`);
    l.push('', 'Que las pruebas den BIEN **no** valida la versión: una persona revisa la evidencia y la registra con `--registrar`, por PR. Mientras tanto el aviso se repite cada día.');
  }
  l.push('', '### Qué hacer', final === 40
    ? '**Apagado de emergencia hoy** (llave de la tienda, `PROCEDIMIENTO.md` §2), guardar la evidencia (artefacto de esta corrida) y avisar a Microsoft. No reactivar hasta que una verificación dé BIEN.'
    : final === 20 ? 'Revisar el panel de Microsoft (`PROCEDIMIENTO.md` §1). Si volvió Cookies ON o cambió el host de subida: apagado de emergencia.'
      : final === 30 ? 'Clarity no carga y la tienda funciona igual. Revisar el panel: proyecto borrado o ID equivocado.'
        : final === 10 ? (verificacion && !verificacion.ok
          ? 'Sólo falló el rendimiento (P8), no la privacidad. Repetir P8 en el laboratorio local (los runners de GitHub son ruidosos). Si se confirma, decidir si se apaga. No registrar.'
          : verificacion?.ok ? 'Revisar la evidencia (artefacto) y registrar la versión con `--registrar`, por PR. Lo hace una persona.'
            : 'Correr las pruebas obligatorias y registrar la versión con `--registrar` (lo hace una persona, por PR).')
          : 'Nada.');
  l.push('', 'Evidencia completa: artefacto `clarity-vigilancia` de esta corrida (90 días).');
  return l.join('\n') + '\n';
}

// ── Principal ────────────────────────────────────────────────────────────────
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (opt('registrar')) { registrar(String(opt('registrar'))); process.exit(0); }
  const CI = !!opt('ci');
  const proyectos = opt('todos') ? Object.keys(registro.proyectos) : [PROYECTO];
  const controles = [];
  for (const p of proyectos) {
    const estado = await leerEstado(p);
    const alertas = comparar(estado, registro);
    const codigo = alertas.length ? Math.max(...alertas.map((a) => a.codigo)) : 0;
    controles.push({ estado, alertas, codigo });
    fs.appendFileSync(path.join(SALIDA, 'historial.jsonl'), JSON.stringify({ ...estado, alertas, codigo }) + '\n');
    console.log(`${estado.fecha} · proyecto ${p} (${registro.proyectos[p]?.rol || 'sin registrar'}) · clarity.js ${estado.version ?? '-'} · track ${estado.config?.track} · drop ${estado.config?.drop?.length ?? '-'}`);
    if (!alertas.length) console.log('  Todo validado.');
    for (const a of alertas) console.log(`  [${a.codigo}] ${a.tipo}: ${a.detalle}`);
  }
  fs.writeFileSync(path.join(SALIDA, 'ultimo.json'), JSON.stringify(controles.length === 1 ? { ...controles[0].estado, alertas: controles[0].alertas, codigo: controles[0].codigo } : controles, null, 2));
  const todas = controles.flatMap((c) => c.alertas.map((a) => ({ ...a, proyecto: c.estado.proyecto })));
  const codigo = todas.length ? Math.max(...todas.map((a) => a.codigo)) : 0;
  if (todas.length) {
    fs.writeFileSync(path.join(SALIDA, 'AVISO.txt'), `${ahoraART()}\nClarity: cambio no validado.\n\n${todas.map((a) => `- [${a.proyecto}] ${a.detalle}`).join('\n')}\n\nQué hacer: scripts/clarity-e2e/PROCEDIMIENTO.md (procedimiento ante cambios).\n`);
    if (opt('avisar') && !CI) avisarWindows('Clarity: versión o configuración no validada', todas.map((a) => a.detalle).join(' · '));
  }
  let final = codigo;
  let verificacion = null;
  // Las pruebas corren sobre el proyecto de pruebas, con lo que Microsoft le sirve
  // hoy; nunca sobre el de producción (no se ensucian sus grabaciones).
  const deLaboratorio = controles.find((c) => c.estado.proyecto === PROYECTO);
  const hayCambio = todas.some((a) => a.codigo === 10);
  if (opt('verificar') && deLaboratorio && (hayCambio || opt('forzar')) && deLaboratorio.codigo !== 30) {
    verificacion = verificar(deLaboratorio.estado);
    const fallaPrivacidad = verificacion.pruebas.some((p) => !p.ok && p.id !== 'P8');
    if (fallaPrivacidad) final = 40;
    else if (!verificacion.ok) final = Math.max(final, 10); // sólo rendimiento: no validada, no es emergencia
  }
  if (CI) fs.writeFileSync(path.join(SALIDA, 'resumen.md'), resumenMarkdown(controles, verificacion, final));
  process.exit(final);
}
