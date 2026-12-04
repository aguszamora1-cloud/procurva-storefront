/**
 * VIS-03.A · C2 · Matriz de paridad (modo INFORME en A.1).
 *
 * scripts/vis03a/paridad.json lista las funciones comerciales de Classic con su
 * categoría (O obligatoria, C capacidad, L libre, X prohibida) y el estado ACTUAL
 * de Atelier 2. Esta prueba:
 *  - valida el manifiesto (ids únicos, categorías y estados válidos);
 *  - comprueba que la evidencia de Classic existe (si Classic cambia, el manifiesto se revisa);
 *  - corre cada detector estático sobre Atelier 2 y exige que coincida con el
 *    estado declarado: el informe no puede quedar desactualizado en silencio;
 *  - imprime el informe de paridad.
 * NO exige paridad completa todavía: eso será estricto para cada receta (C2
 * estricto, desde A.10), con VIS03A_PARIDAD_ESTRICTA=1.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REFERENCE_KIT, exists, kitScope, read, report, stripComments, table } from './lib.mjs';

const M = JSON.parse(read('scripts/vis03a/paridad.json'));
const CATS = new Set(['O', 'C', 'L', 'X']);
const ESTADOS = new Set(['cumple', 'parcial', 'falta', 'a-proposito', 'capacidad-no']);
const AMBITOS = new Set(['kit', 'kit+shared', 'host']);
const STRICT = process.env.VIS03A_PARIDAD_ESTRICTA === '1';

const scope = kitScope(REFERENCE_KIT);
const text = {
  kit: scope.own.map((f) => stripComments(read(f))).join('\n'),
  'kit+shared': scope.templates.map((f) => stripComments(read(f))).join('\n'),
  host: stripComments(read('src/templates/TemplateApp.tsx')),
};

test('C2 · manifiesto válido', () => {
  const ids = new Set();
  for (const it of M.items) {
    assert.ok(!ids.has(it.id), `id repetido ${it.id}`);
    ids.add(it.id);
    assert.ok(CATS.has(it.cat), `${it.id}: categoría ${it.cat}`);
    assert.ok(it.nombre && it.area, `${it.id}: nombre y área`);
    assert.ok(ESTADOS.has(it.atelier2?.estado), `${it.id}: estado ${it.atelier2?.estado}`);
    const d = it.atelier2.deteccion;
    if (d) {
      assert.ok(AMBITOS.has(d.ambito), `${it.id}: ámbito ${d.ambito}`);
      assert.equal(typeof d.espera, 'boolean', `${it.id}: espera`);
      assert.doesNotThrow(() => new RegExp(d.patron), `${it.id}: patrón inválido`);
    }
    if (it.atelier2.estado === 'capacidad-no') assert.equal(it.cat, 'C', `${it.id}: capacidad-no sólo vale para categoría C`);
  }
  assert.ok(M.items.length >= 50, `el manifiesto tiene que cubrir todo el inventario (${M.items.length})`);
});

test('C2 · la evidencia de Classic existe', () => {
  const missing = [];
  for (const it of M.items) {
    const { archivo, patron } = it.classic;
    if (!exists(archivo) || !new RegExp(patron).test(read(archivo))) missing.push(`${it.id}: ${archivo} /${patron}/`);
  }
  assert.deepEqual(missing, [], 'evidencia de Classic que ya no está (revisar el manifiesto)');
});

test('C2 · los detectores coinciden con el estado declarado de Atelier 2', () => {
  const wrong = [];
  for (const it of M.items) {
    const d = it.atelier2.deteccion;
    if (!d) continue;
    // `archivo` acota el detector a un archivo del kit (p. ej. la tarjeta o el catálogo).
    const haystack = d.archivo ? stripComments(read(d.archivo)) : text[d.ambito];
    const found = new RegExp(d.patron).test(haystack);
    if (found !== d.espera) wrong.push(`${it.id} (${it.atelier2.estado}): /${d.patron}/ en ${d.ambito} → ${found ? 'aparece' : 'no aparece'}, se esperaba ${d.espera ? 'que aparezca' : 'que no aparezca'}`);
  }
  assert.deepEqual(wrong, [], 'el manifiesto quedó desactualizado: corregir el estado declarado o el detector');
});

test('C2 · informe de paridad de Atelier 2', () => {
  const rows = M.items.map((it) => ({ id: it.id, cat: it.cat, estado: it.atelier2.estado, detector: it.atelier2.deteccion ? 'sí' : 'manual', funcion: it.nombre.slice(0, 70) }));
  const count = (cat, est) => M.items.filter((i) => i.cat === cat && i.atelier2.estado === est).length;
  const resumen = ['O', 'C', 'L', 'X'].map((c) => `${c}: ${[...ESTADOS].map((e) => `${e} ${count(c, e)}`).filter((s) => !s.endsWith(' 0')).join(', ')}`).join('\n');
  const faltan = M.items.filter((i) => i.cat === 'O' && ['falta', 'parcial'].includes(i.atelier2.estado));
  report('C2 · paridad de Atelier 2 (estado actual)', `${table(rows, ['id', 'cat', 'estado', 'detector', 'funcion'])}\n\n${resumen}\nObligatorias pendientes (${faltan.length}): ${faltan.map((i) => i.id).join(', ')}`);
  if (STRICT) assert.deepEqual(faltan.map((i) => i.id), [], 'paridad estricta: quedan obligatorias sin cubrir');
});
