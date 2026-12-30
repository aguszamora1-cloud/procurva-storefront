// La rama ya incluye los dos contratos. Este verificador de solo lectura comprueba
// el aporte aprobado contra el diff original y no crea otra copia de la tienda.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', args, {cwd:root,encoding:'utf8'}).replace(/\r\n/g,'\n');
const baseline = '79b5b6053a01559021f5d69a635344e4f07fcfc9';
export function verifyDesign() {
  const patch = git('show', '71ce704:docs/piloto/contrato-fin0.patch');
  const files = [...patch.matchAll(/^--- a\/(src\/.*)$/gm)].map(m => m[1]);
  assert.equal(new Set(files).size, 15);
  for (const path of files) {
    const delta = git('diff', '--no-ext-diff', '--no-color', '--abbrev=7', baseline, '--', path);
    const original = patch.split(/(?=^diff --git )/m).find(p => p.startsWith('diff --git a/'+path+' '));
    if (path === 'src/lib/templatePreviewGuard.ts') {
      // Segunda capa de seguridad: si el piloto se compila sin plantillas, se protege Classic.
      assert.equal(git('diff', '--abbrev=7',baseline,'e1f6b5e','--',path),original);
      const expected = git('show','e1f6b5e:'+path)
        .replace('Sólo con el build de plantillas habilitado (TEMPLATE_APPS_ENABLED). Apagado,\n * la condición es `false` literal y este módulo no deja nada en el bundle.', 'El comparador enmarcado protege también Classic con el catálogo apagado.\n * Sin ambos flags se conserva el camino de arranque habitual.')
        .replace('    const req = parseTemplatePreview','    if (!TEMPLATE_APPS_ENABLED) return false;\n    const req = parseTemplatePreview')
        .replace("if (TEMPLATE_APPS_ENABLED && typeof window", "if ((TEMPLATE_APPS_ENABLED || import.meta.env.VITE_DESIGN_PILOT === '1') && typeof window");
      assert.equal(readFileSync(fileURLToPath(new URL('../'+path, import.meta.url)), 'utf8').replace(/\r\n/g,'\n'),expected);
    } else if (path === 'src/lib/writeGuard.ts') {
      assert.equal(git('diff', '--abbrev=7', baseline, 'e1f6b5e', '--', path), original);
      assert.equal(git('diff','--exit-code','780ae7dbba7e895a2bf37331bb8b7989c2f04fb6','--',path),'',path);
    } else assert.equal(delta, original, path);
  }
  const host = 'src/templates/host/RecipeApp.tsx';
  const hostDiff = git('show','71ce704:docs/piloto/registro-galeria.patch').split(/(?=^diff --git )/m)[0];
  assert.equal(git('diff', '--no-ext-diff', '--no-color', '--abbrev=7', baseline, '--', host), hostDiff);
  const combos = 'a6a67c34de8b018955bc8fdc7f99e3d52e223a1e';
  const picker = 'src/components/combo/ComboGroupPicker.tsx';
  const toque = '748d0314a4baa7def3329cc7c01df7a55e33e03a';
  // #79 sólo cambió el segundo toque. Exigir tanto el origen como el resultado exacto.
  assert.equal(git('diff','--exit-code',combos,toque+'^','--',picker),'');
  assert.equal(git('rev-parse',toque+':'+picker).trim(),'8c6e4379d63eadbdb909369b85b3fc983677eeb2');
  for (const path of [picker,'src/components/combo/ComboSheet.tsx','src/pages/ComboPage.tsx']) {
    assert.equal(git('diff','--exit-code',path===picker ? toque : combos,'--',path),'',path);
  }
  // FIN0. Conservar el contrato histórico y verificar cada registro revisado.
  const fin0 = 'scripts/template-fin0.test.mjs';
  const original = '9fe37c7638ebdfa3e268d86de8e57b7d771c91c8';
  const registro = '348c6899a811e67220ea96a806202025eff17923';
  assert.equal(git('diff','--exit-code',original,registro+'^','--',fin0),'');
  assert.equal(git('rev-parse',registro+':'+fin0).trim(),'0df1a3686d0f2dab875eaa9f26256ee8b59ea62d');
  const control = ref => git('show',ref+':'+fin0).split('\nconst contentHash = ')[1];
  assert.ok(control(original));
  assert.equal(control(registro),control(original));
  // #80 fijó dos registros posteriores. Conservar todas las referencias previas y
  // comprobar que el algoritmo a partir de contentHash nunca cambió.
  let anterior = registro;
  for (const [ref, blob] of [
    ['56d8e0d7a65cc34980b931a0ddcc63a8e5c1b6e2','8279a392691ad66b0856bcb1c6d7d60ff3f63397'],
    ['d6d6b598f9ff1f4a8b0b86ebebf839b06550ac7b','023ad6b3e257c02e751e4c9c36269525b329d51b'],
    // #83 actualizó CustomFeaturedProductSection e incorporó FeaturedRetailPanel.
    // Fijar el archivo completo del commit integrado, sin aceptar cambios posteriores.
    ['e890fa77a4a0c9e4230ccfe4417c11b868e7d7ce','c9fcf34d9afd0eb2c1e2c525107e76ffbc2785de'],
    // F: sólo PriceStack, cuotas sobre tarjeta promocional (a8306f0).
    ['751731dd4f7df6b3b4d30ca093f98fee6ea388d9','ede7f478d278fc15d1114910dbed68d8ca9e1877'],
    // Volanta del destacado y etiquetas arriba del nombre; huellas aprobadas por Agus el 30/12/2026.
    ['b914a829db9fc8f28da9b80ce1026b29bcf575aa','9456da4cc925287a196e68468aa9941288223319'],
    // Ocultar cantidades y combos en el producto; huellas aprobadas por Agus el 30/12/2026.
    ['81bd3a568931e41e5634b7d312b1e2a88946f6dc','82fd182599b3ff2ae67dc4480597b7f7b77dc42f'],
  ]) {
    git('merge-base','--is-ancestor',anterior,ref);
    assert.equal(git('diff','--exit-code',anterior,ref+'^','--',fin0),'');
    assert.equal(git('rev-parse',ref+':'+fin0).trim(),blob);
    assert.equal(control(ref),control(original));
    anterior = ref;
  }
  git('merge-base','--is-ancestor',anterior,'HEAD');
  assert.equal(git('diff','--exit-code',anterior,'HEAD','--',fin0),'');
  assert.equal(git('diff','--exit-code',anterior,'--',fin0),'');
  for (const path of [
    'src/templates/registry/catalog.ts','scripts/template-catalog.lock.json','src/templates/registry/gate.ts']) {
    assert.equal(git('diff',baseline,'--',path),'',path);
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  verifyDesign();
  console.log('OK: 15 archivos, montaje, combos, catálogo público y FIN0 contra referencias revisadas');
}
