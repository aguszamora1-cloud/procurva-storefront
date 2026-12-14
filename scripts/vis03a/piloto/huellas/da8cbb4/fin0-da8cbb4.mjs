// Prepara la propuesta de huellas de template-fin0 tras integrar main da8cbb4 (#64–#67).
// Escribe el test con las huellas nuevas EN EL ÁRBOL; después se guarda el diff como parche
// y se restaura el archivo. Uso (desde la raíz de la tienda): node <este archivo>
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const h = (f) => createHash('sha256').update(readFileSync(f, 'utf8').replace(/\r\n/g, '\n')).digest('hex');
const T = 'scripts/template-fin0.test.mjs';
// archivo → motivo (PR de main y pruebas que lo cubren; H9 = cambio de Mostrador)
const CAMBIOS = {
  'src/App.tsx': 'da8cbb4: #65 monta CatalogoFrescoEnCarrito (catalog-store)',
  'src/components/CatalogoFrescoEnCarrito.tsx': 'main da8cbb4, #65 (catalog-store), nuevo',
  'src/components/combo/ComboGroupPicker.tsx': 'da8cbb4: #64 (purchase-options)',
  'src/components/combo/ComboSheet.tsx': 'da8cbb4: #64 (purchase-options)',
  'src/components/purchase/PurchaseOptions.tsx': 'da8cbb4: #64 (purchase-options)',
  'src/context/StoreProvider.tsx': 'da8cbb4: #66 caché v25 (online-cash, template-app); H9 pasa a v26',
  'src/hooks/useProducts.ts': 'da8cbb4: #65 (catalog-store)',
  'src/lib/catalogStore.ts': 'main da8cbb4, #65 (catalog-store), nuevo',
  'src/lib/catalogoTienda.ts': 'main da8cbb4, #65 (catalog-store), nuevo',
  'src/lib/comboPurchase.ts': 'da8cbb4: #64 #66 (purchase-options, online-cash)',
  'src/lib/onlineCash.ts': 'main da8cbb4, #66 (online-cash), nuevo',
  'src/lib/storeConfig.ts': 'da8cbb4: #66 #67 (online-cash, pay-methods, installments, shipping-promise)',
  'src/lib/types.ts': 'da8cbb4: #66 #67 (online-cash, pay-methods)',
  'src/lib/utils.ts': 'da8cbb4: #66 (online-cash)',
  'src/pages/Cart.tsx': 'da8cbb4: #65 (catalog-store)',
  'src/pages/Checkout.tsx': 'da8cbb4: #66 #67 (online-cash, pay-methods)',
  'src/pages/ComboPage.tsx': 'da8cbb4: #64 (purchase-options)',
};

const raw = readFileSync(T, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n';
const lines = raw.replace(/\r\n/g, '\n').split('\n');
const nuevos = [];
for (const [f, why] of Object.entries(CAMBIOS)) {
  const pre = `  '${f}': '`;
  const i = lines.findIndex((l) => l.startsWith(pre));
  if (i < 0) {
    nuevos.push(`  '${f}': '${h(f)}', // ${why}`);
    continue;
  }
  const resto = lines[i].slice(pre.length + 64); // "'," y el comentario, si hay
  if (!resto.startsWith("',")) throw new Error(`formato inesperado en ${f}`);
  lines[i] = pre + h(f) + (resto.includes('//') ? `${resto} · ${why}` : `${resto} // ${why}`);
}
const ia = lines.findIndex((l) => l.startsWith("  'src/App.tsx': '"));
if (ia < 0) throw new Error('no encontré la entrada de App.tsx');
if (nuevos.length) {
  lines.splice(ia + 1, 0, '  // Integración de main da8cbb4 (#64–#67), aprobada por Agus: archivos nuevos de esos PR.', ...nuevos);
}
writeFileSync(T, lines.join(eol));
console.log(`reemplazadas ${Object.keys(CAMBIOS).length - nuevos.length}, nuevas ${nuevos.length}`);
