// CLARITY (L2): ninguna navegación por código puede entrar por SPA a una ruta
// excluida de Clarity (/checkout, /resena, …). Se usa navegarSeguro(navigate, …),
// que en documentos con Clarity hace una carga completa.
//
// Falla el build si encuentra `navigate('/checkout…')` (o /resena, /cuenta,
// /mi-cuenta, /login, /registro) fuera de las páginas que ya son documentos
// excluidos. Uso: node scripts/check-clarity-rutas.mjs [carpeta src]
import fs from 'node:fs';
import path from 'node:path';

const raiz = path.resolve(process.argv[2] || 'src');
// Páginas que ya corren en un documento excluido: navegar entre ellas es seguro.
const PERMITIDOS = new Set(['pages/Checkout.tsx', 'pages/CheckoutResult.tsx', 'pages/Resena.tsx']);
const PATRON = /\bnavigate\s*\(\s*[`'"]\s*\/(?:checkout|resena|cuenta|mi-cuenta|login|registro|arrepentimiento|privacidad|solicitudes|baja)\b/i;

const hallazgos = [];
function recorrer(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) recorrer(p);
    else if (/\.(tsx?|jsx?)$/.test(e.name)) {
      const rel = path.relative(raiz, p).split(path.sep).join('/');
      if (PERMITIDOS.has(rel) || rel.startsWith('lib/clarity/')) continue;
      fs.readFileSync(p, 'utf8').split(/\r?\n/).forEach((linea, i) => {
        if (PATRON.test(linea)) hallazgos.push(`${rel}:${i + 1}: ${linea.trim()}`);
      });
    }
  }
}
recorrer(raiz);

if (hallazgos.length) {
  console.error('check-clarity-rutas: navegación por SPA a una ruta excluida de Clarity.');
  console.error('Usá navegarSeguro(navigate, ruta) de src/lib/clarity/navegacionSegura.ts:');
  for (const h of hallazgos) console.error('  ' + h);
  process.exit(1);
}
console.log('check-clarity-rutas: OK');
