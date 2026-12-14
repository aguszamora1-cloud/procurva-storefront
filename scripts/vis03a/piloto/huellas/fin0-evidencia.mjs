// Evidencia para regularizar template-fin0 en main (solo lectura sobre el repo).
// Uso: node fin0-evidencia.mjs <repo main> <lista de archivos> <salida dir>
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const [root, listFile, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };
const h = (s) => createHash('sha256').update(s.replace(/\r\n/g, '\n')).digest('hex');
const BASE = '6feaeac';
const HEAD = git('rev-parse', '--short', 'HEAD').trim();

const testSrc = readFileSync(resolve(root, 'scripts/template-fin0.test.mjs'), 'utf8');
const approved = {};
for (const m of testSrc.matchAll(/^\s*'(src\/[^']+)':\s*'([0-9a-f]{64})'/gm)) approved[m[1]] = m[2];

const files = readFileSync(listFile, 'utf8').split(/\r?\n/).filter(Boolean);
const rows = [];
let diffs = '';
for (const f of files) {
  const cur = h(readFileSync(resolve(root, f), 'utf8'));
  const ap = approved[f] ?? null;
  let anchor = null;
  let anchorKind;
  if (ap) {
    for (const c of git('rev-list', 'HEAD', '--', f).trim().split('\n')) {
      const s = tryGit('show', `${c}:${f}`);
      if (s !== null && h(s) === ap) { anchor = c.slice(0, 7); break; }
    }
    anchorKind = anchor ? 'versión aprobada' : 'aprobada NO encontrada en la historia';
  }
  if (!anchor) {
    const atBase = tryGit('show', `${BASE}:${f}`);
    anchor = atBase === null ? null : BASE;
    anchorKind = anchorKind ?? (atBase === null ? 'archivo nuevo' : 'base 6feaeac (nunca aprobado)');
  }
  const range = anchor ? `${anchor}..HEAD` : 'HEAD';
  const prs = [...new Set((git('log', '--first-parent', '--merges', '--format=%s', ...(anchor ? [`${anchor}..HEAD`] : ['HEAD']), '--', f).match(/#\d+/g) ?? []))].sort();
  const numstat = anchor ? git('diff', '--numstat', anchor, 'HEAD', '--', f).trim().split(/\s+/) : [String(git('show', `HEAD:${f}`).split('\n').length), '0'];
  rows.push({ file: f, kind: anchorKind, anchor, prs, add: +numstat[0], del: +numstat[1], approved: ap, current: cur });
  diffs += anchor ? git('diff', '--no-color', anchor, 'HEAD', '--', f) : `--- /dev/null (archivo nuevo, ${f}: ${numstat[0]} líneas, ver git show ${HEAD}:${f})\n`;
}

// Pruebas que trae cada PR.
const prTests = {};
for (const pr of [...new Set(rows.flatMap((r) => r.prs))]) {
  const merge = git('log', '--first-parent', '--merges', '--format=%h', `--grep=${pr} `, '--grep', `${pr}$`, 'HEAD').trim().split('\n')[0];
  if (!merge) continue;
  const t = git('diff', '--name-only', `${merge}^1`, merge, '--', 'scripts', 'e2e').trim().split('\n').filter((x) => /test|spec|\.mjs$/.test(x));
  prTests[pr] = { merge, title: git('log', '-1', '--format=%b', merge).trim().split('\n')[0], tests: t };
}

writeFileSync(resolve(outDir, 'fin0-evidencia.json'), JSON.stringify({ head: HEAD, base: BASE, rows, prTests }, null, 2));
writeFileSync(resolve(outDir, 'fin0-diffs.patch'), diffs);
for (const r of rows) console.log(`${r.file}\t${r.kind}\t${r.anchor ?? '-'}\t+${r.add}/-${r.del}\t${r.prs.join(',')}`);
console.log('\nPR → pruebas');
for (const [pr, v] of Object.entries(prTests)) console.log(`${pr} ${v.merge} ${v.title} :: ${v.tests.length} archivos de prueba`);
