// Copia efímera y explícita sólo para ensayar el contrato propuesto.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../', import.meta.url));
const target = resolve(source, 'node_modules/.cache/pilot-rehearsal');
mkdirSync(target, { recursive: true });
for (const file of [
  'package.json',
  'src',
  'public',
  'index.html',
  'tsconfig.json',
  'vite.config.ts',
  'tailwind.config.js',
  'postcss.config.js',
]) {
  cpSync(resolve(source, file), resolve(target, file), { recursive: true });
}
for (const patch of ['contrato-fin0.patch', 'registro-galeria.patch'].map((name) =>
  resolve(source, 'docs/piloto', name),
)) {
  const files = Array.from(readFileSync(patch, 'utf8').matchAll(/^--- a\/(src\/[a-zA-Z0-9/.]+)$/gm), (m) => m[1]);
  for (const file of files) {
    const path = resolve(target, file);
    writeFileSync(path, readFileSync(path, 'utf8').replace(/\r\n/g, '\n'));
  }
  execFileSync('git', ['apply', '--check', patch], {
    cwd: target,
    env: { ...process.env, GIT_CEILING_DIRECTORIES: resolve(source, 'node_modules') },
  });
  execFileSync('git', ['apply', patch], {
    cwd: target,
    env: { ...process.env, GIT_CEILING_DIRECTORIES: resolve(source, 'node_modules') },
  });
}
if (!readFileSync(resolve(target, 'src/lib/previewChannel.ts'), 'utf8').includes('acceptsDesign'))
  throw Error('Diff sin aplicar');
console.log(target);
