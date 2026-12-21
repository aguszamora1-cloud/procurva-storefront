// Ejecutar desde la raíz de tienda. Build temporal con datos inventados y etiqueta simulada.
import { build } from 'vite';
import { mkdtempSync, copyFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
const dir = mkdtempSync(resolve('node_modules/rosario-local-'));
const dist = join(dir,'dist-C');
const lab = resolve('scripts/clarity-e2e');
for (const k of Object.keys(process.env)) if (/^(VITE_|CLARITY_|LAB_)/.test(k)) delete process.env[k];
Object.assign(process.env,{ VITE_SUPABASE_URL:'https://prueba-aislada.supabase.co', VITE_SUPABASE_ANON_KEY:'sin-credenciales',
  VITE_LEG_TIENDA:'1', VITE_LEG_CONSENT:'1', VITE_LEG_CONSENT_HOSTS:'rosariosportwear.com',
  VITE_CLARITY_ENABLED:'1', VITE_CLARITY_BUSQUEDA_RESUELTA:'1' });
await build({ envDir:dir,logLevel:'error',build:{outDir:dist,emptyOutDir:false} });
copyFileSync(join(dist,'index.html'),join(dist,'app.html'));
const run = (file,...args)=>execFileSync(process.execPath,[join(lab,file),...args],{stdio:'inherit'});
run('cert-laboratorio.mjs',dir);
console.log('Resultados locales',dir);
run('gestor.mjs',dir,join(lab,'sintetica'),dir,dir);
