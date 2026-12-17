// STOREFRONT-PERF-01 · Script en línea del <head> (lo arma el plugin `arranqueEnLinea` de
// vite.config.ts con esbuild y lo pega en el HTML; no es un módulo de la app).
// Dispara la RPC de la tienda apenas llega el HTML, en paralelo con la descarga del JavaScript.
import { iniciarTiendaTemprana } from './lib/tiendaTemprana';

iniciarTiendaTemprana(import.meta.env.VITE_SUPABASE_URL || '', import.meta.env.VITE_SUPABASE_ANON_KEY || '');
