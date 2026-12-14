import { defineConfig, mergeConfig, type Plugin } from 'vite';
import path from 'node:path';
import base from './vite.config';

/**
 * Servidor de desarrollo del host de recetas (VIS-03.A.7b, D-A7-1).
 *
 *   npm run dev:recipe            http://localhost:3100
 *
 * Es la configuración de la tienda (vite.config.ts) con un solo cambio: cuando
 * `src/main.tsx` importa `./App`, recibe `dev/recipe/RecipeDevApp.tsx`. El
 * `index.html`, `main.tsx` y todo el arranque son los de siempre, sin copia.
 *
 * El build de producción usa vite.config.ts y no conoce este archivo: RecipeApp
 * y dev/recipe no entran a ningún bundle que se publique. `npm run build` no
 * cambia (contrato C8).
 */
const MAIN = path.resolve(__dirname, 'src/main.tsx');
const APP = path.resolve(__dirname, 'src/App.tsx');
const RECIPE_APP = path.resolve(__dirname, 'dev/recipe/RecipeDevApp.tsx');
const norm = (p: string) => path.normalize(p.split('?')[0]);

function recipeEntry(): Plugin {
  return {
    name: 'pc-recipe-entry',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || norm(importer) !== MAIN) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved && norm(resolved.id) === APP ? RECIPE_APP : null;
    },
  };
}

export default mergeConfig(
  base,
  defineConfig({
    plugins: [recipeEntry()],
    server: { port: 3100 },
  }),
);
