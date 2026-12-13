// Guard anti-divergencia del motor de COMBOS.
//
// El motor, sus tipos, sus textos y sus pruebas viven duplicados en dos repos git
// independientes (no hay paquete compartido) y tienen que ser BYTE-IDÉNTICOS: si
// divergen, el mostrador y la tienda arman combos distintos con la misma regla.
//
// CANÓNICO = procurva2 (lib/…). El espejo es procurva-storefront (src/lib/…).
// Este mismo script es igual en los dos repos: detecta en cuál está parado.
//
// Busca el repo vecino en su ubicación habitual. Desde un worktree pasar
// STOREFRONT_DIR=<worktree de la tienda> (parado en el ERP) o
// PROCURVA2_DIR=<worktree del ERP> (parado en la tienda). Si el vecino no está
// (build de Vercel, que clona uno solo) o todavía no tiene los archivos (rama sin
// combos), el chequeo se saltea con un aviso y NO rompe el build.

import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const enErp = existsSync(resolve(repoRoot, 'lib/comboPromotions.mjs'));
const envVecino = enErp ? process.env.STOREFRONT_DIR : process.env.PROCURVA2_DIR;
const vecino = envVecino
  ? resolve(envVecino)
  : resolve(repoRoot, enErp ? '../../procurva-storefront' : '../ProCurva/procurva2');
const erpRoot = enErp ? repoRoot : vecino;
const tiendaRoot = enErp ? vecino : repoRoot;

// [ruta en el ERP, ruta en la tienda]
const PARES = [
  ['lib/comboPromotions.mjs', 'src/lib/comboPromotions.mjs'],
  ['lib/comboPromotions.d.mts', 'src/lib/comboPromotions.d.mts'],
  ['lib/comboTexts.mjs', 'src/lib/comboTexts.mjs'],
  ['lib/comboTexts.d.mts', 'src/lib/comboTexts.d.mts'],
  ['scripts/combo-engine.test.mjs', 'scripts/combo-engine.test.mjs'],
  ['scripts/combo-promotions.test.mjs', 'scripts/combo-promotions.test.mjs'],
  ['scripts/combo-texts.test.mjs', 'scripts/combo-texts.test.mjs'],
  ['scripts/check-combo-engine-mirror.mjs', 'scripts/check-combo-engine-mirror.mjs'],
];

// Finales de línea normalizados: CRLF en un repo y LF en el otro no es divergencia.
const sha = (p) => createHash('sha256').update(readFileSync(p, 'utf8').replace(/\r\n/g, '\n')).digest('hex');

if (!existsSync(vecino)) {
  if (envVecino) {
    console.error(`✖ check-combo-engine-mirror: la carpeta indicada no existe:\n    ${vecino}`);
    process.exit(1);
  }
  console.log('· check-combo-engine-mirror: repo vecino no encontrado, se saltea el chequeo.');
  process.exit(0);
}

const propia = (par) => resolve(repoRoot, enErp ? par[0] : par[1]);
const ajena = (par) => resolve(vecino, enErp ? par[1] : par[0]);

if (!PARES.some((par) => existsSync(ajena(par)))) {
  if (envVecino) {
    console.error(`✖ check-combo-engine-mirror: el repo vecino no tiene el motor de combos:\n    ${vecino}`);
    process.exit(1);
  }
  console.log('· check-combo-engine-mirror: el repo vecino todavía no tiene combos (otra rama), se saltea el chequeo.');
  process.exit(0);
}

const fallas = [];
for (const par of PARES) {
  const a = resolve(erpRoot, par[0]);
  const b = resolve(tiendaRoot, par[1]);
  if (!existsSync(propia(par))) {
    fallas.push(`falta en este repo: ${propia(par)}`);
    continue;
  }
  if (!existsSync(ajena(par))) {
    fallas.push(`falta en el repo vecino: ${ajena(par)}`);
    continue;
  }
  if (sha(a) !== sha(b)) fallas.push(`distintos:\n      CANÓNICO ${a}\n      ESPEJO   ${b}\n      cp "${a}" "${b}"`);
}

if (!fallas.length) {
  console.log(`· check-combo-engine-mirror: OK (${PARES.length} archivos idénticos en los dos repos).`);
  process.exit(0);
}

console.error(`
✖ El motor de combos divergió entre procurva2 y procurva-storefront.

  - ${fallas.join('\n  - ')}

  El canónico es procurva2: el cambio se hace ahí y se copia a la tienda.
  Nunca al revés.
`);
process.exit(1);
