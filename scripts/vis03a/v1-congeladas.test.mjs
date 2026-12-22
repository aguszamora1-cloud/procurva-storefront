/**
 * VIS-03.A · C9 · Las plantillas v1 y su montaje quedan congelados (ESTRICTA).
 *
 * Decisión de Agus (03/12/2026): Atelier 1, Distrito y Momentum v1 permanecen
 * congeladas y desactivadas hasta tener versiones v2 completas; las recetas
 * tendrán un montaje propio y TemplateApp no se modifica.
 *
 * Contra el commit BASE (lib.mjs, por defecto 3de43db = main integrado en H0.4; antes 55b24c4, 1e14c36, 2b0a02b, ceddf33 y 8ef09c1):
 *  - src/templates/{atelier,distrito,momentum}/ idénticos (contenido y lista de archivos);
 *  - src/templates/TemplateApp.tsx idéntico;
 *  - las entradas v1 del lock de versiones publicadas, idénticas;
 *  - las definiciones v1 del registro, idénticas (JSON canónico).
 * Sin git falla (no se saltea en silencio): la garantía depende de comparar.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, BASE_LEG, V1_KITS, files, git, gitShow, hasGit, read } from './lib.mjs';

const FROZEN_FILES = ['src/templates/TemplateApp.tsx'];

test('C9 · hay git y el commit base existe', () => {
  assert.ok(hasGit(), 'C9 necesita git: correr dentro del repo (no en una copia sin .git)');
  assert.doesNotThrow(() => git(['cat-file', '-e', `${BASE}^{commit}`]), `no existe el commit base ${BASE}`);
});

for (const kit of V1_KITS) {
  // LEG (15/12/2026): el pie de cada v1 monta la pieza legal; se congela la v1 con LEG (BASE_LEG, lib.mjs).
  test(`C9 · ${kit} v1 idéntica a ${BASE_LEG} con el filtro exacto de LEG en el pie`, () => {
    const before = git(['ls-tree', '-r', '--name-only', BASE_LEG, `src/templates/${kit}/`]).split('\n').filter(Boolean).sort();
    const now = files(`src/templates/${kit}`, /./);
    assert.deepEqual(now, before, `${kit}: cambió la lista de archivos`);
    for (const f of before) {
      let esperado = gitShow(BASE_LEG, f);
      // #80. El filtro del pie es obligatorio. No se admite en la ficha de producto.
      const nombre = kit[0].toUpperCase() + kit.slice(1);
      if (f === `src/templates/${kit}/${nombre}.tsx`) {
        const inicio = `function ${nombre}Footer() {`;
        const politica = '  const policies = usePolicies();';
        const pos = esperado.indexOf(inicio);
        assert.ok(pos > 0 && esperado.indexOf(politica, pos) < esperado.indexOf('\n}', pos));
        assert.ok(esperado.indexOf(politica, pos) > pos);
        esperado = (esperado.slice(0, pos) + esperado.slice(pos).replace(politica,
          '  const policies = usePoliticasDelPie(usePolicies());'))
          .replace('import { useCallback,', "import { usePoliticasDelPie } from '@/lib/legal/fuente';\nimport { useCallback,");
      }
      assert.equal(read(f).replace(/\r\n/g, '\n'), esperado, `${f} cambió`);
    }
  });
}

// LEG (15/12/2026): TemplateApp monta la capa de privacidad y las rutas legales (BASE_LEG).
test(`C9 · el montaje actual (TemplateApp) idéntico a ${BASE_LEG}`, () => {
  for (const f of FROZEN_FILES) assert.equal(read(f).replace(/\r\n/g, '\n'), gitShow(BASE_LEG, f), `${f} cambió`);
});

test(`C9 · lock: las versiones v1 publicadas no cambian`, () => {
  const now = JSON.parse(read('scripts/store-templates.lock.json')).versions;
  const before = JSON.parse(gitShow(BASE, 'scripts/store-templates.lock.json')).versions;
  for (const [k, v] of Object.entries(before)) assert.equal(now[k], v, `lock ${k} cambió o se borró`);
});

test('C9 · registro: las definiciones v1 siguen iguales (id, versión, patch, components)', () => {
  const pick = (src) => {
    const m = src.match(/export const STORE_TEMPLATES[^=]*=\s*\[([\s\S]*?)\];/);
    assert.ok(m, 'no encontré STORE_TEMPLATES');
    return m[1]
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => V1_KITS.some((k) => l.includes(`id: '${k}', version: 1,`)));
  };
  const now = pick(read('src/lib/storeTemplates.ts'));
  const before = pick(gitShow(BASE, 'src/lib/storeTemplates.ts'));
  assert.equal(before.length, 3, 'la base tiene las 3 v1');
  assert.deepEqual(now, before);
});
