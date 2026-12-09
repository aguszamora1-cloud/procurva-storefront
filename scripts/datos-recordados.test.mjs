/**
 * LEG A1 · Datos del comprador en el navegador (src/lib/datosRecordados.ts).
 * Corre con `npm run test:datos-recordados`.
 *
 * Garantiza:
 *  1. Por defecto no queda nada persistente: sin «Recordar» sólo la copia de la pestaña.
 *  2. Con «Recordar»: se guarda con vencimiento, se autocompleta y vence.
 *  3. Desmarcar o «Borrar» elimina lo persistente; lo de la pestaña sólo con «Borrar».
 *  4. Formato anterior: sale SIEMPRE de localStorage. Sólo con una compra en curso
 *     comprobable en la pestaña pasa a su copia (sin pisar una existente); si no, se
 *     descarta sin usarse.
 *  2c. Leer o visitar nunca renueva el vencimiento; vencido no autocompleta y se borra.
 *  5. Nunca toca otras claves (carrito, cupón, compra pendiente del píxel, consentimiento).
 *  6. Datos rotos, extraños o almacenamiento bloqueado no rompen nada.
 *  7. Guardas estáticas: nadie más escribe la clave vieja y el checkout no la usa.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE_DIR = resolve(repoRoot, 'node_modules/.cache/datos-recordados-test');
mkdirSync(CACHE_DIR, { recursive: true });
const outfile = resolve(CACHE_DIR, `entry-${process.pid}.mjs`);
await build({
  entryPoints: [resolve(repoRoot, 'src/lib/datosRecordados.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  logLevel: 'silent',
});
const M = await import(pathToFileURL(outfile).href);

const DIA = 24 * 60 * 60 * 1000;
const CIA = 'cia-1';
const T0 = Date.UTC(2026, 11, 6, 15, 0, 0);

class Mem {
  constructor(init = {}) { this.m = new Map(Object.entries(init)); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  keys() { return [...this.m.keys()].sort(); }
}
const entorno = (local = new Mem(), session = new Mem(), ahora = T0) => ({ local, session, ahora: () => ahora });
const DATOS = { name: 'Ana Pérez', phone: '3415550000', email: 'ana@example.com', address: 'Calle 1 234', city: 'Rosario', province: 'Santa Fe', zip: '2000', floor: '3B' };
const OTRAS = {
  procurva_storefront_cart_v1: '[{"product_id":"p","qty":1}]',
  [`procurva_saved_coupon:${CIA}`]: '"VERANO"',
  pc_consent: '{"v":1}',
  pc_vid: 'vid',
};

test('1. sin «Recordar»: nada persistente, sí la copia de la pestaña', () => {
  const e = entorno();
  M.guardarAlComprar(CIA, DATOS, false, e);
  assert.deepEqual(e.local.keys(), []);
  assert.deepEqual(JSON.parse(e.session.getItem(M.PREFIJO_PESTANA + CIA)), DATOS);
  const l = M.leerDatos(CIA, e);
  assert.equal(l.recordado, false);
  assert.deepEqual(l.datos, DATOS);
  // Otra pestaña / navegador cerrado: sessionStorage vacío → formulario vacío.
  const nueva = entorno(e.local, new Mem());
  assert.deepEqual(M.leerDatos(CIA, nueva), { datos: null, recordado: false, venceEn: null });
});

test('2. con «Recordar»: guarda con vencimiento, autocompleta y vence', () => {
  const e = entorno();
  M.guardarAlComprar(CIA, DATOS, true, e);
  const rec = JSON.parse(e.local.getItem(M.PREFIJO_RECORDADO + CIA));
  assert.equal(rec.v, 1);
  assert.equal(rec.venceEn - rec.guardadoEn, M.VIGENCIA_DIAS * DIA);
  const otraPestana = entorno(e.local, new Mem(), T0 + 10 * DIA);
  const l = M.leerDatos(CIA, otraPestana);
  assert.equal(l.recordado, true);
  assert.deepEqual(l.datos, DATOS);
  // Vencido: se borra y no autocompleta.
  const tarde = entorno(e.local, new Mem(), T0 + M.VIGENCIA_DIAS * DIA + 1);
  assert.deepEqual(M.leerDatos(CIA, tarde), { datos: null, recordado: false, venceEn: null });
  assert.equal(e.local.getItem(M.PREFIJO_RECORDADO + CIA), null);
});

test('2b. comprar de nuevo con «Recordar» renueva el vencimiento', () => {
  const local = new Mem();
  M.guardarAlComprar(CIA, DATOS, true, entorno(local));
  M.guardarAlComprar(CIA, DATOS, true, entorno(local, new Mem(), T0 + 50 * DIA));
  const rec = JSON.parse(local.getItem(M.PREFIJO_RECORDADO + CIA));
  assert.equal(rec.venceEn, T0 + 50 * DIA + M.VIGENCIA_DIAS * DIA);
});

test('2c. leer o visitar nunca renueva; vencido no autocompleta y se borra al volver', () => {
  const local = new Mem();
  M.guardarAlComprar(CIA, DATOS, true, entorno(local));
  const crudo = local.getItem(M.PREFIJO_RECORDADO + CIA);
  for (const d of [1, 30, 89]) {
    M.leerDatos(CIA, entorno(local, new Mem(), T0 + d * DIA));
    M.limpiarAlIniciar(entorno(local, new Mem(), T0 + d * DIA));
  }
  assert.equal(local.getItem(M.PREFIJO_RECORDADO + CIA), crudo, 'el recuerdo no cambió');
  // Vencido: la limpieza al abrir la tienda lo borra sin pasar por el checkout.
  const despues = T0 + M.VIGENCIA_DIAS * DIA + 1;
  M.limpiarAlIniciar(entorno(local, new Mem(), despues));
  assert.equal(local.getItem(M.PREFIJO_RECORDADO + CIA), null);
  // Y si llegara al checkout antes de la limpieza, tampoco autocompleta.
  const local2 = new Mem({ [M.PREFIJO_RECORDADO + CIA]: crudo });
  assert.deepEqual(M.leerDatos(CIA, entorno(local2, new Mem(), despues)), { datos: null, recordado: false, venceEn: null });
  assert.equal(local2.getItem(M.PREFIJO_RECORDADO + CIA), null);
});

test('3. desmarcar al comprar borra el recuerdo; «Borrar» borra todo lo de la tienda', () => {
  const e = entorno();
  M.guardarAlComprar(CIA, DATOS, true, e);
  M.guardarAlComprar(CIA, DATOS, false, e);
  assert.equal(e.local.getItem(M.PREFIJO_RECORDADO + CIA), null);
  assert.ok(e.session.getItem(M.PREFIJO_PESTANA + CIA));
  M.guardarAlComprar(CIA, DATOS, true, e);
  M.borrarDatos(CIA, e);
  assert.deepEqual(e.local.keys(), []);
  assert.deepEqual(e.session.keys(), []);
});

test('4. formato anterior SIN compra en curso: se descarta sin usarse', () => {
  const local = new Mem({ ...OTRAS, [M.PREFIJO_ANTERIOR + CIA]: JSON.stringify(DATOS) });
  const session = new Mem({ [`procurva_saved_x`]: '1' });
  const e = entorno(local, session);
  assert.deepEqual(M.leerDatos(CIA, e), { datos: null, recordado: false, venceEn: null });
  assert.equal(local.getItem(M.PREFIJO_ANTERIOR + CIA), null);
  assert.equal(session.getItem(M.PREFIJO_PESTANA + CIA), null);
  assert.deepEqual(local.keys(), Object.keys(OTRAS).sort());
});

test('4a. qué cuenta como compra en curso comprobable', () => {
  for (const k of ['procurva_meta_pending_purchase', 'order_number_abc', 'wa_order_abc']) {
    assert.equal(M.compraEnCurso(entorno(new Mem(), new Mem({ [k]: 'x' }))), true, k);
  }
  for (const k of ['procurva_store_config_v24:x', 'pc_sid', 'procurva_products_v5:x']) {
    assert.equal(M.compraEnCurso(entorno(new Mem(), new Mem({ [k]: 'x' }))), false, k);
  }
  assert.equal(M.compraEnCurso({ local: null, session: null, ahora: () => T0 }), false);
});

test('4c. formato anterior CON compra en curso: autocompleta esa compra y sale de localStorage', () => {
  const local = new Mem({ ...OTRAS, [M.PREFIJO_ANTERIOR + CIA]: JSON.stringify(DATOS) });
  const e = entorno(local, new Mem({ 'order_number_abc': '57' }));
  const l = M.leerDatos(CIA, e);
  assert.equal(l.recordado, false);
  assert.deepEqual(l.datos, DATOS);
  assert.equal(local.getItem(M.PREFIJO_ANTERIOR + CIA), null);
  assert.deepEqual(local.keys(), Object.keys(OTRAS).sort());
  assert.deepEqual(JSON.parse(e.session.getItem(M.PREFIJO_PESTANA + CIA)), DATOS);
});

test('4b. al iniciar la tienda: migra todas las tiendas y borra vencidos; no pisa la pestaña', () => {
  const pestanaPrevia = { name: 'Escrito en esta pestaña' };
  const vencido = { v: 1, guardadoEn: T0 - 200 * DIA, venceEn: T0 - 110 * DIA, datos: DATOS };
  const vigente = { v: 1, guardadoEn: T0 - DIA, venceEn: T0 + 89 * DIA, datos: DATOS };
  const local = new Mem({
    ...OTRAS,
    [M.PREFIJO_ANTERIOR + CIA]: JSON.stringify(DATOS),
    [M.PREFIJO_ANTERIOR + 'cia-2']: JSON.stringify(DATOS),
    [M.PREFIJO_RECORDADO + 'cia-3']: JSON.stringify(vencido),
    [M.PREFIJO_RECORDADO + 'cia-4']: JSON.stringify(vigente),
    [M.PREFIJO_RECORDADO + 'cia-5']: '{roto',
  });
  const session = new Mem({ [M.PREFIJO_PESTANA + CIA]: JSON.stringify(pestanaPrevia), procurva_meta_pending_purchase: '{"x":1}' });
  const sinCompra = new Mem();
  M.limpiarAlIniciar(entorno(local, session));
  assert.deepEqual(local.keys(), [...Object.keys(OTRAS), M.PREFIJO_RECORDADO + 'cia-4'].sort());
  assert.deepEqual(JSON.parse(session.getItem(M.PREFIJO_PESTANA + CIA)), pestanaPrevia);
  // Con compra en curso (pending purchase): cia-2 pasa a la pestaña.
  assert.deepEqual(JSON.parse(session.getItem(M.PREFIJO_PESTANA + 'cia-2')), DATOS);
  assert.equal(session.getItem('procurva_meta_pending_purchase'), '{"x":1}');
  // Sin compra en curso: se descarta sin copia.
  const local2 = new Mem({ [M.PREFIJO_ANTERIOR + 'cia-2']: JSON.stringify(DATOS) });
  M.limpiarAlIniciar(entorno(local2, sinCompra));
  assert.deepEqual(local2.keys(), []);
  assert.deepEqual(sinCompra.keys(), []);
  // Idempotente.
  M.limpiarAlIniciar(entorno(local, session));
  assert.deepEqual(local.keys(), [...Object.keys(OTRAS), M.PREFIJO_RECORDADO + 'cia-4'].sort());
});

test('6. datos raros: sólo campos conocidos y como texto; recuerdos manipulados no valen', () => {
  assert.deepEqual(M.limpiarDatos({ name: 'A', extra: 'x', phone: 5, email: ' ' }), { name: 'A' });
  assert.equal(M.limpiarDatos([]), null);
  assert.equal(M.limpiarDatos('x'), null);
  assert.equal(M.limpiarDatos({}), null);
  assert.equal(M.limpiarDatos({ name: 'x'.repeat(1000) }).name.length, 300);
  const eterno = { v: 1, guardadoEn: T0, venceEn: T0 + 3650 * DIA, datos: DATOS };
  const local = new Mem({ [M.PREFIJO_RECORDADO + CIA]: JSON.stringify(eterno) });
  assert.equal(M.leerDatos(CIA, entorno(local)).recordado, false);
  assert.equal(local.getItem(M.PREFIJO_RECORDADO + CIA), null);
});

test('6b. almacenamiento bloqueado o lleno: no lanza', () => {
  const roto = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); }, get length() { throw new Error('x'); }, key() { throw new Error('x'); } };
  const e = entorno(roto, roto);
  assert.doesNotThrow(() => M.guardarAlComprar(CIA, DATOS, true, e));
  assert.deepEqual(M.leerDatos(CIA, e), { datos: null, recordado: false, venceEn: null });
  assert.doesNotThrow(() => M.borrarDatos(CIA, e));
  assert.doesNotThrow(() => M.limpiarAlIniciar(e));
  const sinAlmacen = { local: null, session: null, ahora: () => T0 };
  assert.doesNotThrow(() => M.guardarAlComprar(CIA, DATOS, true, sinAlmacen));
  assert.deepEqual(M.leerDatos(CIA, sinAlmacen).datos, null);
});

function archivos(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? archivos(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

test('7. guardas estáticas', () => {
  const src = resolve(repoRoot, 'src');
  for (const f of archivos(src)) {
    const t = readFileSync(f, 'utf8');
    if (f.endsWith('datosRecordados.ts')) continue;
    // CartContext sólo la DETECTA (startsWith) para decidir si descargar la limpieza.
    const sinDeteccion = t.replace(/k\.startsWith\('procurva_checkout_customer:'\)/g, '');
    assert.ok(!sinDeteccion.includes('procurva_checkout_customer'), `${f} usa la clave vieja`);
  }
  const ck = readFileSync(resolve(src, 'pages/Checkout.tsx'), 'utf8');
  assert.ok(!/localStorage\.setItem\(/.test(ck), 'Checkout no escribe localStorage directo');
  assert.ok(ck.includes('guardarAlComprar(') && ck.includes('recordar)'), 'Checkout guarda según la casilla');
  assert.ok(/useState\(datosIniciales\.recordado\)/.test(ck), 'la casilla nace con el recuerdo elegido (desmarcada si no hay)');
  // CartContext decide si descargar el módulo con los MISMOS prefijos, y lo importa
  // diferido (no entra en el chunk inicial).
  const cart = readFileSync(resolve(src, 'context/CartContext.tsx'), 'utf8');
  assert.ok(cart.includes(`'${M.PREFIJO_ANTERIOR}'`) && cart.includes(`'${M.PREFIJO_RECORDADO}'`), 'CartContext usa los prefijos del módulo');
  assert.ok(/import\('@\/lib\/datosRecordados'\)/.test(cart) && !/^import .*datosRecordados/m.test(cart), 'CartContext importa el módulo diferido');
  // Va después de crear el pedido: el guardado nunca precede a createCatalogOrder.
  const iPedido = ck.indexOf('await createCatalogOrder(');
  const iGuardar = ck.indexOf('guardarAlComprar(config.companyId');
  assert.ok(iPedido > 0 && iGuardar > iPedido, 'el guardado va después de crear el pedido');
});
