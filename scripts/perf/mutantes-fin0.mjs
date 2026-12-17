/**
 * STOREFRONT-PERF-01 · Mutantes de template-fin0 («Classic no cambia»).
 *
 * Demuestra que, con las 4 huellas de PERF-01 registradas, la guarda sigue atrapando cualquier
 * cambio no autorizado: en esos 4 archivos y en el resto de Classic. Como en main la guarda ya
 * está en rojo por ComboGroupPicker.tsx (frente de combos), no alcanza con «falla»: compara la
 * LISTA EXACTA de archivos que marca contra la esperada en cada caso.
 *
 * Aplica cada cambio de forma temporal, corre la prueba y restaura el archivo siempre (también si
 * algo falla). Al final verifica con git que el árbol quedó como estaba.
 *
 *   node scripts/perf/mutantes-fin0.mjs
 */
import { spawnSync, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PREEXISTENTE = 'src/components/combo/ComboGroupPicker.tsx'; // ya en rojo en main 78bb179, no es de PERF-01
const comentario = (s) => `${s}\n// mutante perf01\n`;

/** [nombre, archivo, mutación, archivos que la guarda tiene que marcar] */
const CASOS = [
  ['control: sin cambios', null, null, [PREEXISTENTE]],
  ['App.tsx: un comentario', 'src/App.tsx', comentario, [PREEXISTENTE, 'src/App.tsx']],
  ['App.tsx: precarga también el carrito', 'src/App.tsx', (s) => s.replace("pathname === '/' ? cargarHome", "pathname === '/carrito' ? cargarHome\n    : pathname === '/' ? cargarHome"), [PREEXISTENTE, 'src/App.tsx']],
  ['StoreProvider: un comentario', 'src/context/StoreProvider.tsx', comentario, [PREEXISTENTE, 'src/context/StoreProvider.tsx']],
  ['StoreProvider: ignora el pedido temprano', 'src/context/StoreProvider.tsx', (s) => s.replace('tomarTiendaTemprana(', '(() => null)('), [PREEXISTENTE, 'src/context/StoreProvider.tsx']],
  ['FirstPaintContext: el fade arranca en 0,5', 'src/context/FirstPaintContext.tsx', (s) => s.replace('opacity-[0.01]', 'opacity-50'), [PREEXISTENTE, 'src/context/FirstPaintContext.tsx']],
  ['tiendaTemprana: un comentario', 'src/lib/tiendaTemprana.ts', comentario, [PREEXISTENTE, 'src/lib/tiendaTemprana.ts']],
  ['tiendaTemprana: acepta un 5xx', 'src/lib/tiendaTemprana.ts', (s) => s.replace(/>=\s*500/, '>= 600'), [PREEXISTENTE, 'src/lib/tiendaTemprana.ts']],
  ['otro archivo de Classic (Checkout): un comentario', 'src/pages/Checkout.tsx', comentario, [PREEXISTENTE, 'src/pages/Checkout.tsx']],
  ['otro archivo de Classic (CartContext): un comentario', 'src/context/CartContext.tsx', comentario, [PREEXISTENTE, 'src/context/CartContext.tsx']],
  ['ComboGroupPicker: sigue fuera de lo aprobado', PREEXISTENTE, comentario, [PREEXISTENTE]],
];

function marcados() {
  const r = spawnSync(process.execPath, ['--test', 'scripts/template-fin0.test.mjs'], { cwd: root, encoding: 'utf8' });
  const out = `${r.stdout}\n${r.stderr}`;
  const i = out.indexOf('archivos de Classic cambiados desde');
  if (i < 0) return r.status === 0 ? [] : null; // null: falló por otra cosa
  const lineas = out.slice(i).split('\n').slice(1);
  const lista = [];
  for (const l of lineas) {
    const t = l.trim();
    if (!t.startsWith('src/')) break;
    lista.push(t);
  }
  return lista.sort();
}

const estado = () => execFileSync('git', ['status', '--porcelain', '--', 'src'], { cwd: root, encoding: 'utf8' });
const antes = estado();
const filas = [];
for (const [nombre, archivo, mutar, esperado] of CASOS) {
  let obtenido;
  if (!archivo) obtenido = marcados();
  else {
    const abs = resolve(root, archivo);
    const original = readFileSync(abs);
    const mutado = mutar(original.toString('utf8'));
    if (mutado === original.toString('utf8')) {
      filas.push([nombre, false, 'MUTANTE NO APLICADO']);
      continue;
    }
    try {
      writeFileSync(abs, mutado);
      obtenido = marcados();
    } finally {
      writeFileSync(abs, original);
    }
  }
  const ok = obtenido !== null && JSON.stringify(obtenido) === JSON.stringify([...esperado].sort());
  filas.push([nombre, ok, obtenido === null ? 'la prueba falló por otro motivo' : `marca: ${obtenido.join(', ') || '(nada)'}`]);
}
const despues = estado();
for (const [n, ok, det] of filas) console.log(`${ok ? '✔' : '✖'} ${n} · ${det}`);
console.log(despues === antes ? 'Árbol restaurado: igual que antes de los mutantes.' : `ATENCIÓN: el árbol quedó distinto:\n${despues}`);
const malos = filas.filter(([, ok]) => !ok).length;
console.log(`${filas.length - malos}/${filas.length} casos con el resultado esperado`);
process.exit(malos || despues !== antes ? 1 : 0);
