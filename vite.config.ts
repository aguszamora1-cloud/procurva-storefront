import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { build as esbuild } from 'esbuild';
import path from 'node:path';

/**
 * STOREFRONT-PERF-01 · Pedido temprano de la tienda (ver src/lib/tiendaTemprana.ts).
 * Empaqueta src/arranque.ts con esbuild (iife, ~1 KB) y lo pega EN LÍNEA en el <head>, antes
 * del CSS y de los módulos: así la RPC de la tienda sale apenas llega el HTML, en paralelo con
 * la descarga del JavaScript, en vez de esperar a que termine. La URL y la llave pública son
 * las mismas VITE_* que ya viajan dentro del bundle.
 */
function arranqueEnLinea(env: Record<string, string>): Plugin {
  return {
    name: 'procurva-arranque-en-linea',
    transformIndexHtml: {
      order: 'pre',
      async handler(html) {
        const r = await esbuild({
          entryPoints: [path.resolve(__dirname, 'src/arranque.ts')],
          bundle: true,
          write: false,
          format: 'iife',
          minify: true,
          target: 'es2018',
          define: Object.fromEntries(
            ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_DEV_SLUG', 'VITE_DEV_DOMAIN'].map((k) => [
              `import.meta.env.${k}`,
              JSON.stringify(env[k] ?? ''),
            ]),
          ),
        });
        const codigo = r.outputFiles[0].text.trim().replace(/<\/script/gi, '<\\/script');
        const marca = '<!-- arranque -->';
        if (!html.includes(marca)) throw new Error('index.html: falta el marcador <!-- arranque -->');
        return html.replace(marca, `<script>${codigo}</script>`);
      },
    },
  };
}

// SPA del storefront white-label. Sólo lectura del Supabase de ProCurva.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [arranqueEnLinea(env), react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: 3000,
      host: true,
    },
    build: {
      // Code-splitting: separa las dependencias pesadas en chunks cacheables aparte
      // del código de la app, así un deploy no invalida el cache de los vendors.
      // STOREFRONT-PERF-01: con la forma de objeto, `react-dom/client` (~55 KB comprimidos)
      // quedaba DENTRO del chunk de la app y se volvía a bajar en cada deploy. La forma de
      // función manda todo el paquete (y scheduler) al chunk de vendors.
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (/node_modules[\\/](react|react-dom|react-router|react-router-dom|@remix-run[\\/]router|scheduler)[\\/]/.test(id)) return 'react-vendor';
            if (/node_modules[\\/]@supabase[\\/]/.test(id)) return 'supabase';
            if (/node_modules[\\/]lucide-react[\\/]/.test(id)) return 'icons';
            return undefined;
          },
        },
      },
      chunkSizeWarningLimit: 600,
    },
  };
});
