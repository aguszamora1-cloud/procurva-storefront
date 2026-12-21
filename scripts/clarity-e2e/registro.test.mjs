// Ensayo offline con una copia del registro, sin tocar el original ni consultar Microsoft.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const raiz = fileURLToPath(new URL('.', import.meta.url));
const evidencia = v => JSON.parse(readFileSync(join(raiz, 'evidencia', v === '0.8.81-beta' ? '2026-12-21' : '2026-12-20', v + '.json'), 'utf8'));
const dir = mkdtempSync(join(tmpdir(), 'pc-ensayo-registro-'));
const registro = 'versiones-verificadas.json';
for (const f of [registro,'tienda-sintetica.mjs','vigilancia.mjs']) copyFileSync(join(raiz, f), join(dir, f));
const leer = () => JSON.parse(readFileSync(join(dir, registro), 'utf8'));
function ensayar(v, responsable = 'ENSAYO SIN VALIDEZ') {
  writeFileSync(join(dir, 'caso.json'), JSON.stringify(v));
  return spawnSync(process.execPath, ['vigilancia.mjs', '--salida=.', '--registrar=caso.json', '--responsable=' + responsable],
    { cwd: dir, encoding: 'utf8' });
}
test('registro aislado · rechaza omisiones, fallos, panel inseguro y falta de revisor', () => {
  const original = leer();
  for (const alterar of [
    v => v.pruebas.splice(4, 1), v => v.pruebas[4].ok = false, v => v.pendientes.push('P8'),
    v => v.pruebas[6].detalle = '9/10', v => v.pruebas[7].detalle = 'sin resultado',
    v => v.estado.config.track = true, v => v.estado.script.sha256 = '', v => v.estado.sincronizacionCondicionada = false,
  ]) {
    const v = evidencia('0.8.78');
    alterar(v);
    assert.equal(ensayar(v).status, 40);
  }
  assert.equal(ensayar(evidencia('0.8.78'), ' ').status, 2);
  assert.equal(ensayar(evidencia('0.8.78'), '<nombre>').status, 2);
  assert.deepEqual(leer(), original);
});
for (const version of ['0.8.78', '0.8.82-beta', '0.8.81-beta']) {
  test('registro aislado · una sola entrada para ' + version, () => {
    const v = evidencia(version);
    assert.equal(v.estado.version, version);
    if (version === '0.8.81-beta') {
      assert.equal(v.estado.forzada, true);
      assert.equal(v.estado.script.sha256, '0a995efc7009ee8828da624da3e3dd238a02b8455d722db5b321bf33f0399c73');
      assert.equal(v.estado.script.bytes, 73438);
    }
    for (let i = 0; i < 2; i++) {
      const r = ensayar(v);
      assert.equal(r.status, 0, r.stderr);
    }
    const filas = leer().versiones.filter(x => x.version === version && x.sha256 === v.estado.script.sha256);
    assert.equal(filas.length, 1);
    assert.equal(filas[0].estado, 'validada');
    assert.equal(filas[0].digestZip, v.digestZip);
    const cambiado = structuredClone(v);
    cambiado.estado.script.sha256 = 'f'.repeat(64);
    assert.equal(ensayar(cambiado).status, 40);
    v.pruebas.pop();
    v.pendientes = ['P8'];
    assert.equal(ensayar(v).status, 40);
  });
}
