// Escribe una COPIA de template-fin0.test.mjs con las huellas propuestas (no toca el repo).
// Uso: node fin0-propuesta.mjs <repo> <evidencia.json> <salida.mjs> [extra.json]
//   extra.json (opcional): [{file, why}] archivos adicionales (p. ej. H9 de la rama) con la huella del árbol <repo>.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const [root, evFile, out, extraFile] = process.argv.slice(2);
const h = (f) => createHash('sha256').update(readFileSync(resolve(root, f), 'utf8').replace(/\r\n/g, '\n')).digest('hex');
const ev = JSON.parse(readFileSync(evFile, 'utf8'));
let src = readFileSync(resolve(root, 'scripts/template-fin0.test.mjs'), 'utf8');
const eol = src.includes('\r\n') ? '\r\n' : '\n';
src = src.replace(/\r\n/g, '\n');

const nuevos = [];
const reemplazar = (file, why) => {
  const hash = h(file);
  const re = new RegExp(`^(\\s*'${file.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}':\\s*')[0-9a-f]{64}(')`, 'm');
  if (re.test(src)) src = src.replace(re, `$1${hash}$2`);
  else nuevos.push({ file, hash, why });
};
for (const r of ev.rows) reemplazar(r.file, `${r.prs.join(' ')}${r.kind === 'archivo nuevo' ? ', nuevo' : ''}`);
if (extraFile && existsSync(extraFile)) for (const x of JSON.parse(readFileSync(extraFile, 'utf8'))) reemplazar(x.file, x.why);

const bloque = [
  '  // Regularización de main 9d480f9 (PROPUESTA, pendiente de aprobación de Agus): archivos que',
  '  // cambiaron los PR #44–#62 sin actualizar su huella. Evidencia archivo por archivo (versión',
  '  // aprobada o base → 9d480f9, PR y pruebas) en VIS03-HUELLAS-HEREDADAS-PROPUESTA.md.',
  ...nuevos.map((n) => `  '${n.file}': '${n.hash}', // ${n.why}`),
].join('\n');
const fin = '\n};\nconst contentHash = (file) =>';
if (!src.includes(fin)) throw new Error('no encontré el cierre de CLASSIC_APPROVED');
if (nuevos.length) src = src.replace(fin, `\n${bloque}${fin}`);
writeFileSync(out, src.replace(/\n/g, eol));
console.log(`reemplazadas: ${ev.rows.length - nuevos.filter((n) => ev.rows.some((r) => r.file === n.file)).length} · nuevas: ${nuevos.length}`);
