/**
 * LEG · Contrato entre la tienda y el ERP (funciones públicas `leg_*`).
 *
 * La tienda llama por nombre a funciones que viven en las migraciones del ERP
 * (otro repo). Esta prueba lee esas migraciones y comprueba, llamada por llamada:
 *
 *   1. que la función existe con ese nombre;
 *   2. que los parámetros que manda la tienda son los de la función (los que no
 *      manda tienen valor por defecto);
 *   3. que `anon` puede ejecutarla (último GRANT / REVOKE de esa firma);
 *   4. que las claves que la tienda lee de la respuesta aparecen en el cuerpo de
 *      la función;
 *   5. que la tienda no llama a ninguna función `leg_*` que no esté en este
 *      contrato (una llamada nueva obliga a declararla acá);
 *   6. que las funciones Edge `leg-*` que invoca la tienda existen;
 *   7. que los enlaces que arma el servidor usan el parámetro que la tienda lee.
 *
 * Uso (PowerShell: $env:LEG_ERP_DIR = '...'):
 *   LEG_ERP_DIR=<raíz de procurva2 con la rama integrada> npm run test:leg-contratos
 *
 * Sin LEG_ERP_DIR (o si esa carpeta no tiene las migraciones) la comparación con
 * el ERP SE SALTEA con aviso: no cuenta como aprobada. La parte que sólo mira la
 * tienda (punto 5) corre siempre.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Lo que la tienda manda y lo que lee, por función.
 *  - args: parámetros que manda la tienda.
 *  - lee: claves y valores de la respuesta que la tienda interpreta.
 */
const CONTRATO = {
  // A2
  leg_datos_tienda: { args: ['p_host'], lee: ['razon_social', 'cuit', 'condicion_iva', 'domicilio', 'email', 'telefono', 'data_fiscal_url'] },
  // A3
  leg_solicitudes_tienda: { args: ['p_host'], lee: ['habilitado', 'sin_pedido'] },
  leg_solicitud_crear: {
    args: ['p_host', 'p_datos'],
    lee: ['estado', 'codigo', 'repetida', 'campo', 'invalido', 'verificar_email', 'no_verificado', 'sin_pedido_no_disponible', 'demasiados_intentos'],
  },
  leg_solicitud_verificar: { args: ['p_host', 'p_token'], lee: ['estado', 'codigo', 'token_invalido', 'demasiados_intentos'] },
  leg_solicitud_estado: {
    args: ['p_host', 'p_codigo', 'p_contacto'],
    lee: ['estado', 'solicitud', 'codigo', 'tipo', 'creada_en', 'vence_en', 'resuelta_en', 'no_encontrada', 'demasiados_intentos'],
  },
  // C2
  leg_documentos_tienda: { args: ['p_host'], lee: ['tipo', 'titulo', 'version', 'vigente_desde'] },
  leg_documento_tienda: { args: ['p_host', 'p_tipo'], lee: ['tipo', 'titulo', 'contenido', 'version', 'vigente_desde', 'anteriores', 'hasta'] },
  // LEG-4
  leg_baja_estado: { args: ['p_host', 'p_token'], lee: ['estado', 'canal', 'contacto', 'preferencia', 'token_invalido', 'demasiados_intentos'] },
  leg_baja_aplicar: { args: ['p_host', 'p_token', 'p_accion'], lee: ['estado', 'preferencia', 'token_invalido', 'demasiados_intentos'] },
  // B2
  leg_consent_config: { args: ['p_host'], lee: ['gestor', 'modo', 'version', 'vigencia_dias', 'categorias', 'analitica_propia'] },
  leg_consent_registrar: { args: ['p_host', 'p_sujeto', 'p_version', 'p_categorias', 'p_origen'], lee: ['ok'] },
  leg_consent_vincular_pedido: { args: ['p_host', 'p_sujeto', 'p_pedido'], lee: ['ok'] },
  // LEG-6
  leg_comercial_tienda: {
    args: ['p_host'],
    lee: ['impuestos', 'alicuota_pct', 'leyenda', 'financiacion', 'sin_interes', 'cft_pct', 'tea_pct', 'marketing', 'texto', 'version'],
  },
  leg_preferencia_registrar: { args: ['p_host', 'p_canal', 'p_contacto', 'p_origen', 'p_version'], lee: ['estado'] },
};

/** Funciones Edge que invoca la tienda. */
const FUNCIONES_EDGE = ['leg-solicitudes-correo'];

// ── La tienda: qué llama y con qué ──────────────────────────────────────────

function archivos(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) archivos(p, out);
    else if (/\.(ts|tsx)$/.test(n)) out.push(p);
  }
  return out;
}

/** { nombre: Set<parámetros> } de cada llamada a una función `leg_*` en src/. */
function llamadasDeLaTienda() {
  const out = new Map();
  const edge = new Set();
  for (const f of archivos(join(repoRoot, 'src'))) {
    const s = readFileSync(f, 'utf8');
    // rpc('leg_x', { p_a: …, p_b }) y pedir('leg_x', { … }): el objeto puede anidar otros.
    for (const m of s.matchAll(/(?:rpc|pedir)\(\s*['"](leg_[a-z0-9_]+)['"]\s*,\s*\{/g)) {
      let i = m.index + m[0].length, nivel = 1;
      const inicio = i;
      for (; i < s.length && nivel > 0; i++) nivel += s[i] === '{' ? 1 : s[i] === '}' ? -1 : 0;
      const set = out.get(m[1]) ?? new Set();
      for (const a of s.slice(inicio, i).matchAll(/\b(p_[a-z0-9_]+)\b\s*[:,}]/g)) set.add(a[1]);
      out.set(m[1], set);
    }
    // leer('leg_x', host) de lib/legal/consulta: siempre { p_host }.
    for (const m of s.matchAll(/leer\(\s*['"](leg_[a-z0-9_]+)['"]\s*,/g)) {
      const set = out.get(m[1]) ?? new Set();
      set.add('p_host');
      out.set(m[1], set);
    }
    for (const m of s.matchAll(/functions\.invoke\(\s*['"](leg-[a-z0-9-]+)['"]/g)) edge.add(m[1]);
  }
  return { rpc: out, edge };
}

const tienda = llamadasDeLaTienda();

test('la tienda sólo llama a funciones leg_* declaradas en el contrato, con esos parámetros', () => {
  const llamadas = [...tienda.rpc.keys()].sort();
  assert.deepEqual(llamadas, Object.keys(CONTRATO).sort(), 'las funciones leg_* que llama la tienda no coinciden con el contrato');
  for (const [fn, args] of tienda.rpc) {
    assert.deepEqual([...args].sort(), [...CONTRATO[fn].args].sort(), `${fn}: parámetros que manda la tienda`);
  }
  assert.deepEqual([...tienda.edge].sort(), [...FUNCIONES_EDGE].sort(), 'funciones Edge leg-* que invoca la tienda');
});

test('todas las llamadas mandan el host con la misma función', () => {
  // Una sola definición del host (lib/hostTienda): nadie arma el suyo con hostname.
  for (const f of archivos(join(repoRoot, 'src'))) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/p_host:\s*([^,}\n]+)/g)) {
      assert.match(m[1].trim(), /^(hostDeLaTienda\(\)|host\(\)|host)$/, `${f}: p_host sale de «${m[1].trim()}»`);
    }
  }
  const estado = readFileSync(join(repoRoot, 'src/lib/consent/estado.ts'), 'utf8');
  assert.match(estado, /const host = hostDeLaTienda;/);
  assert.match(readFileSync(join(repoRoot, 'src/lib/legal/fuente.ts'), 'utf8'), /export \{ hostDeLaTienda \};/);
});

// ── El ERP: qué define ──────────────────────────────────────────────────────

const ERP = process.env.LEG_ERP_DIR ? resolve(process.env.LEG_ERP_DIR) : '';
const dirMigraciones = ERP ? join(ERP, 'supabase', 'migrations') : '';
const migraciones = dirMigraciones && existsSync(dirMigraciones)
  ? readdirSync(dirMigraciones).filter((n) => /^\d+_leg_.*\.sql$/.test(n)).sort()
  : [];
const salteo = !ERP
  ? 'SALTEADA: falta LEG_ERP_DIR (raíz de procurva2 con las migraciones LEG). El contrato con el ERP NO se comprobó.'
  : !migraciones.length
    ? `SALTEADA: ${dirMigraciones} no tiene migraciones *_leg_*.sql. El contrato con el ERP NO se comprobó.`
    : false;

/** Lee las funciones públicas y el último permiso de anon por firma, en el orden de las migraciones. */
function leerErp() {
  const funciones = new Map(); // nombre → { params: [{nombre, tipo, defecto}], cuerpo, archivo }
  const anon = new Map(); // "nombre(tipos)" → boolean
  const norm = (t) => t.replace(/\s+/g, ' ').trim().toLowerCase().replace(/\binteger\b/g, 'int').replace(/\bint4\b/g, 'int');
  for (const n of migraciones) {
    const sql = readFileSync(join(dirMigraciones, n), 'utf8').replace(/\r\n/g, '\n');
    // RI conserva la función profesional bajo otro nombre. Guardar su definición efectiva antes de reemplazarla.
    for (const [,original,alias] of sql.matchAll(/ALTER FUNCTION public\.(leg_documentos?_tienda)\([^)]+\) RENAME TO (leg_documentos?_tienda_c2);/gi)) {
      assert.ok(funciones.has(original));
      funciones.set(alias,funciones.get(original));
    }
    for (const m of sql.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.(leg_[a-z0-9_]+)\s*\(([^)]*)\)([\s\S]*?)\$\$([\s\S]*?)\$\$\s*;/gi)) {
      const params = m[2].split(',').map((p) => p.trim()).filter(Boolean).map((p) => {
        const [, nombre, resto] = /^(\w+)\s+(.*)$/s.exec(p) ?? [];
        const [tipo, defecto] = (resto ?? '').split(/\s+DEFAULT\s+/i);
        return { nombre, tipo: norm(tipo ?? ''), defecto: defecto !== undefined };
      });
      funciones.set(m[1], { params, cuerpo: m[4], archivo: n });
    }
    for (const m of sql.matchAll(/^\s*(GRANT\s+EXECUTE|REVOKE\s+(?:ALL|EXECUTE))\s+ON\s+FUNCTION\s+public\.(leg_[a-z0-9_]+)\s*\(([^)]*)\)\s+(TO|FROM)\s+([^;]+);/gim)) {
      const roles = m[5].split('--')[0].split(',').map((r) => r.trim().toLowerCase());
      const firma = `${m[2]}(${m[3].split(',').map(norm).join(',')})`;
      const esGrant = /^GRANT/i.test(m[1]);
      if (roles.includes('anon')) anon.set(firma, esGrant);
      else if (!esGrant && roles.includes('public') && !anon.has(firma)) anon.set(firma, false);
    }
  }
  return { funciones, anon };
}

test('cada función del contrato existe en el ERP con esos parámetros, respuesta y permiso para anon', { skip: salteo }, (t) => {
  const { funciones, anon } = leerErp();
  t.diagnostic(`migraciones leídas: ${migraciones.join(', ')}`);
  for (const [fn, c] of Object.entries(CONTRATO)) {
    const f = funciones.get(fn);
    assert.ok(f, `${fn}: no existe en las migraciones del ERP`);
    const nombres = f.params.map((p) => p.nombre);
    for (const a of c.args) assert.ok(nombres.includes(a), `${fn}: la tienda manda ${a} y la función (${f.archivo}) recibe (${nombres.join(', ')})`);
    for (const p of f.params) {
      if (!p.defecto) assert.ok(c.args.includes(p.nombre), `${fn}: la función exige ${p.nombre} y la tienda no lo manda`);
    }
    const firma = `${fn}(${f.params.map((p) => p.tipo).join(',')})`;
    assert.equal(anon.get(firma), true, `${fn}: anon no tiene EXECUTE sobre ${firma} (${f.archivo})`);
    let cuerpo = f.cuerpo;
    if (['leg_documento_tienda','leg_documentos_tienda'].includes(fn) && funciones.has(fn+'_c2')) {
      assert.ok(cuerpo.includes('public.'+fn+'_c2('));
      assert.ok(cuerpo.includes('public.leg_ri_visible('));
      const ri=funciones.get('leg_ri_visible');
      for(const k of c.lee.filter(k=>k!=='hasta')) assert.ok(ri.cuerpo.includes("'"+k+"'"),'RI sin '+k);
      if(fn==='leg_documento_tienda') assert.ok(ri.cuerpo.includes("'anteriores','[]'::jsonb"));
      else assert.ok(cuerpo.includes("x-'contenido'-'anteriores'"));
      cuerpo=funciones.get(fn+'_c2').cuerpo;
    }
    for (const k of c.lee) {
      assert.ok(cuerpo.includes(`'${k}'`), `${fn}: la tienda lee «${k}» y el cuerpo de la función (${f.archivo}) no lo nombra`);
    }
  }
});

test('las funciones Edge que invoca la tienda existen y los enlaces usan el parámetro que la tienda lee', { skip: salteo }, () => {
  const dir = join(ERP, 'supabase', 'functions');
  for (const fn of FUNCIONES_EDGE) assert.ok(existsSync(join(dir, fn, 'index.ts')), `falta la función Edge ${fn}`);
  // Verificación de solicitudes (A3) y baja (LEG-4): el servidor arma ?token=; la tienda lee token (y t, por compatibilidad).
  const plantillas = readFileSync(join(dir, 'leg-solicitudes-correo', 'plantillas.ts'), 'utf8');
  assert.match(plantillas, /\/solicitudes\/verificar\?token=/);
  const bajas = readFileSync(join(dir, '_shared', 'leg-bajas.ts'), 'utf8');
  assert.match(bajas, /\/baja\?token=/);
  const lector = readFileSync(join(repoRoot, 'src/lib/legal/tokenVerificacion.ts'), 'utf8');
  assert.match(lector, /q\.get\('token'\)/);
  // El id de consentimiento viaja como consent_id en los dos envíos al servidor.
  const consent = readFileSync(join(dir, '_shared', 'leg-consent.ts'), 'utf8');
  assert.match(consent, /consent_id/);
  for (const f of ['src/lib/serverEvents.ts', 'src/lib/tracking.ts']) assert.match(readFileSync(join(repoRoot, f), 'utf8'), /consent_id: consentId/);
});
