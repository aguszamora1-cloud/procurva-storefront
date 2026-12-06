// Pruebas de sinCambiosEnProtegidos (classic-fix-01-cobros.mjs), la condición que deja pasar las guardias
// «cobros sin cambios» de CLASSIC-FIX-01 C (prueba 3) y D (prueba 4) en ramas que NO tocan archivos protegidos.
// Cada caso arma un repo de git descartable con un «main» y una rama, y comprueba que sólo la rama que no toca
// los protegidos ni en su historial ni en su resultado pasa. Todo lo demás tiene que seguir fallando.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sinCambiosEnProtegidos } from './classic-fix-01-cobros.mjs';

const PROTEGIDOS = ['src/lib/shipping.ts', 'src/pages/Checkout.tsx'];

function repo(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cobros-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba@example.invalid', '-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const escribir = (f, s) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), s); };
  const commit = (m) => { git('add', '-A'); git('commit', '-q', '-m', m); };
  git('init', '-q', '-b', 'main');
  escribir('src/lib/shipping.ts', 'export const envio = 1;\n');
  escribir('src/pages/Checkout.tsx', 'export const total = 2;\n');
  escribir('src/components/Otro.tsx', 'export const x = 3;\n');
  commit('main');
  git('checkout', '-q', '-b', 'rama');
  return { dir, git, escribir, commit, pasa: () => sinCambiosEnProtegidos(dir, PROTEGIDOS) };
}

test('positivo: rama que sólo toca otros archivos pasa', (t) => {
  const r = repo(t);
  r.escribir('src/components/Otro.tsx', 'export const x = 4;\n');
  r.commit('otro');
  assert.equal(r.pasa(), true);
});

test('positivo: main avanza en un protegido después de separarse; la rama no lo tocó y pasa', (t) => {
  const r = repo(t);
  r.git('checkout', '-q', 'main');
  r.escribir('src/lib/shipping.ts', 'export const envio = 9;\n');
  r.commit('main avanza');
  r.git('checkout', '-q', 'rama');
  r.escribir('src/components/Otro.tsx', 'export const x = 4;\n');
  r.commit('otro');
  assert.equal(r.pasa(), true);
});

test('positivo: rama que trae main (merge) sin tocar protegidos pasa', (t) => {
  const r = repo(t);
  r.escribir('src/components/Otro.tsx', 'export const x = 4;\n');
  r.commit('otro');
  r.git('checkout', '-q', 'main');
  r.escribir('src/lib/shipping.ts', 'export const envio = 9;\n');
  r.commit('main avanza');
  r.git('checkout', '-q', 'rama');
  r.git('merge', '-q', '--no-edit', 'main');
  assert.equal(r.pasa(), true);
});

test('negativo: commit que modifica un protegido falla', (t) => {
  const r = repo(t);
  r.escribir('src/lib/shipping.ts', 'export const envio = 0;\n');
  r.commit('cambia envío');
  assert.equal(r.pasa(), false);
});

test('negativo: cambio sin commitear en un protegido falla', (t) => {
  const r = repo(t);
  r.escribir('src/pages/Checkout.tsx', 'export const total = 0;\n');
  assert.equal(r.pasa(), false);
});

test('negativo: cambio agregado y después revertido (aporte vacío, historial no) falla', (t) => {
  const r = repo(t);
  r.escribir('src/lib/shipping.ts', 'export const envio = 0;\n');
  r.commit('cambia');
  r.escribir('src/lib/shipping.ts', 'export const envio = 1;\n');
  r.commit('revierte');
  assert.equal(r.pasa(), false);
});

test('negativo: cambio que entra por merge de otra rama (no main) falla', (t) => {
  const r = repo(t);
  r.git('checkout', '-q', '-b', 'escondida', 'main');
  r.escribir('src/lib/shipping.ts', 'export const envio = 0;\n');
  r.commit('escondido');
  r.git('checkout', '-q', 'rama');
  r.git('merge', '-q', '--no-ff', '--no-edit', 'escondida');
  assert.equal(r.pasa(), false);
});

test('negativo: cambio escondido en el propio commit de merge falla', (t) => {
  const r = repo(t);
  r.escribir('src/components/Otro.tsx', 'export const x = 4;\n');
  r.commit('otro');
  r.git('checkout', '-q', 'main');
  r.escribir('src/components/Otro2.tsx', 'export const y = 1;\n');
  r.commit('main avanza');
  r.git('checkout', '-q', 'rama');
  r.git('merge', '-q', '--no-commit', 'main');
  r.escribir('src/pages/Checkout.tsx', 'export const total = 0;\n');
  r.git('add', '-A');
  r.git('commit', '-q', '--no-edit');
  assert.equal(r.pasa(), false);
});

test('negativo: borrar un protegido falla', (t) => {
  const r = repo(t);
  r.git('rm', '-q', 'src/lib/shipping.ts');
  r.commit('borra');
  assert.equal(r.pasa(), false);
});

test('negativo: sin main para comparar no pasa (la prueba sigue con su exigencia completa)', (t) => {
  const r = repo(t);
  r.git('branch', '-q', '-m', 'main', 'otra');
  assert.equal(r.pasa(), false);
});

test('las guardias C y D usan la condición con TODOS sus archivos protegidos y antes de comparar con A–C', () => {
  const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const c = readFileSync(join(raiz, 'scripts/classic-fix-01-c.test.mjs'), 'utf8');
  const d = readFileSync(join(raiz, 'scripts/classic-fix-01-d.test.mjs'), 'utf8');
  assert.equal(c.match(/sinCambiosEnProtegidos\(/g).length, 1);
  assert.match(c, /if \(sinCambiosEnProtegidos\(repoRoot, COBRO_C\)\) return t\.diagnostic/);
  assert.equal(d.match(/sinCambiosEnProtegidos\(/g).length, 1);
  assert.match(d, /if \(sinCambiosEnProtegidos\(repoRoot, \[\.\.\.archivos, tier\]\)\) return t\.diagnostic/);
  // La exigencia original sigue completa después de la condición.
  assert.match(c, /sinCambiosEnProtegidos[\s\S]*'el aporte de la rama a los archivos de cobro no es el aprobado en A y B'/);
  assert.match(d, /sinCambiosEnProtegidos[\s\S]*'el aporte de la rama a los archivos protegidos no es el aprobado en A–C'[\s\S]*\[hashCompleto\(repoRoot, '75b23ce'\)\]/);
  // COBRO_C sigue con sus 8 archivos y D con sus 17.
  assert.equal(JSON.parse(c.match(/const COBRO_C = (\[[^\]]*\])/)[1].replace(/'/g, '"')).length, 8);
  assert.equal(JSON.parse(d.match(/const archivos = (\[[^\]]*\])/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']')).length, 17);
});
