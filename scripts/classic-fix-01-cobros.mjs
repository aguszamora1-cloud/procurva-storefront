// CLASSIC-FIX-01 · ayuda para las pruebas «cobros sin cambios» de los bloques C y D.
//
// Compara SÓLO lo que la rama introduce respecto de main, para que un cambio que
// llega desde main (p. ej. #34 en Checkout.tsx) no haga fallar la guarda ni la
// tape. En los archivos protegidos exige:
//   1) que ningún commit propio de la rama (sin contar merges) los toque, salvo
//      los aprobados del ciclo;
//   2) que el aporte neto de la rama sobre main (main → árbol de trabajo) sea
//      exactamente el de esos commits aprobados. Así tampoco pasa un cambio
//      escondido en un merge ni uno sin commitear.
// Cuando la rama ya está en main no queda aporte que comparar: se saltea.
import { execFileSync } from 'node:child_process';

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** Punto donde la rama se separa de main, o null si no se puede comparar. */
export function baseMain(cwd) {
  for (const ref of ['origin/main', 'main']) {
    try {
      return git(cwd, ['merge-base', 'HEAD', ref]);
    } catch { /* probar la siguiente */ }
  }
  return null;
}

/** Motivo para saltear la prueba, o false si se puede correr. */
export function motivoSalteo(cwd, commits) {
  try {
    for (const c of commits) git(cwd, ['rev-parse', '--verify', `${c}^{commit}`]);
  } catch {
    return 'sin git o sin los commits del ciclo';
  }
  const base = baseMain(cwd);
  if (!base) return 'sin main para comparar';
  if (base === git(cwd, ['rev-parse', 'HEAD'])) return 'la rama ya está integrada en main';
  return false;
}

/** Líneas agregadas y quitadas por archivo (sin contexto ni números de línea). */
export function cambiosPorArchivo(cwd, desde, hasta, archivos) {
  const args = ['diff', '-U0', '--no-color', desde, ...(hasta ? [hasta] : []), '--', ...archivos];
  const out = {};
  let actual = null;
  for (const l of git(cwd, args).split('\n')) {
    const m = /^diff --git a\/(\S+) b\//.exec(l);
    if (m) { actual = m[1]; out[actual] = []; continue; }
    if (!actual || l.startsWith('+++') || l.startsWith('---')) continue;
    if (l.startsWith('+') || l.startsWith('-')) out[actual].push(l.replace(/\r$/, ''));
  }
  return out;
}

/** Commits propios de la rama (sin merges) que tocan los archivos. Hash completo. */
export function commitsPropios(cwd, archivos) {
  const base = baseMain(cwd);
  const out = git(cwd, ['log', '--no-merges', '--format=%H', `${base}..HEAD`, '--', ...archivos]);
  return out ? out.split('\n') : [];
}

export const hashCompleto = (cwd, c) => git(cwd, ['rev-parse', c]);

/**
 * La rama NO toca los archivos protegidos. Exige las dos cosas a la vez:
 *   1) historial: ningún commit propio de la rama (sin contar merges) los toca;
 *   2) resultado: el aporte neto sobre main (main → árbol de trabajo) es vacío, sin ninguna línea, ni cambio de
 *      modo, ni archivo borrado. Esto cubre también lo que entra por un merge y lo que está sin commitear.
 * Un cambio agregado y después revertido deja el aporte vacío pero tiene commits propios: no pasa.
 * Sin main para comparar devuelve false y la prueba sigue con su exigencia completa.
 * Lo usan las pruebas «cobros sin cambios» de C y D para que una rama nueva desde main que no toca cobros no
 * falle por no traer el aporte de CLASSIC-FIX-01 (que ya está en main). No afloja nada para quien sí los toca.
 */
export function sinCambiosEnProtegidos(cwd, archivos) {
  const base = baseMain(cwd);
  if (!base) return false;
  if (commitsPropios(cwd, archivos).length) return false;
  return Object.keys(cambiosPorArchivo(cwd, base, null, archivos)).length === 0;
}

/**
 * Otros ciclos aprobados por Agus que tocan archivos de cobro, con su aporte EXACTO (líneas agregadas y quitadas por
 * archivo, como las devuelve cambiosPorArchivo). Una rama de esos ciclos pasa sólo si su aporte neto sobre main a los
 * archivos protegidos es literalmente éste: cualquier línea de más o de menos vuelve a fallar.
 */
export const CICLOS_APROBADOS = [
  {
    // Sólo lectura de imágenes: la miniatura del resumen pasa por FotoMiniatura (bandera apagada = el mismo <img>).
    // Montos, medios de pago, envío, validaciones, pedidos y estados sin cambios. Aprobado por Agus el 05/12/2026.
    nombre: 'VIS-02 F2.2 · miniatura del checkout',
    aporte: {
      'src/pages/Checkout.tsx': [
        "+import { FotoMiniatura } from '@/components/FotoMiniatura';",
        '-                        <img',
        '+                        <FotoMiniatura',
      ],
    },
  },
];

/** Nombre del ciclo aprobado cuyo aporte coincide exactamente con el de la rama en esos archivos, o null. */
export function cicloAprobado(cwd, archivos) {
  const base = baseMain(cwd);
  if (!base) return null;
  const actual = cambiosPorArchivo(cwd, base, null, archivos);
  if (!Object.keys(actual).length) return null;
  for (const c of CICLOS_APROBADOS) {
    const esperado = Object.fromEntries(Object.entries(c.aporte).filter(([f]) => archivos.includes(f)));
    if (JSON.stringify(actual) === JSON.stringify(esperado)) return c.nombre;
  }
  return null;
}
