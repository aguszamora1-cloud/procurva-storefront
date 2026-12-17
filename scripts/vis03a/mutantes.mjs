/**
 * VIS-03.A · Mutantes: demuestra que cada contrato ESTRICTO detecta lo que dice
 * detectar. Aplica un cambio chico y temporal a un archivo, corre la prueba que
 * lo tiene que atrapar y restaura el archivo (siempre, aunque algo falle). Al
 * final verifica con git que el árbol quedó como estaba.
 *
 *   node scripts/vis03a/mutantes.mjs            pruebas rápidas (node --test)
 *   node scripts/vis03a/mutantes.mjs --build    además los mutantes de C8 (vite build, ~1 min)
 *
 * No correr con un servidor de desarrollo sirviendo este árbol: vería los cambios.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { git, repoRoot } from './lib.mjs';

const withBuild = process.argv.includes('--build');
const T = (f) => `scripts/vis03a/${f}`;
/** Cambia la ÚLTIMA aparición (la del JSX, no la de un comentario de cabecera). */
const jsx = (s, tag, to) => {
  const i = s.lastIndexOf(tag);
  return i < 0 ? s : s.slice(0, i) + to + s.slice(i + tag.length);
};

// A.8 · C16 · archivos del registro de plantillas.
const C16 = T('c16-registro.test.mjs');
// H6/H7 · C17 · núcleo de catálogo de Classic y guardas de Mostrador.
const C17 = T('c17-mostrador.test.mjs');
const CORE_CAT = 'src/templates/core/catalog/classic.ts';
const C17_MUTANTS = [
  ['C17 · H6 · el orden «precio_asc» se lee como otro', CORE_CAT, (s) => s.replace("  precio_asc: 'menor',", "  precio_asc: 'mayor',"), C17, 'falla'],
  ['C17 · H6 · el orden se escribe con otro nombre', CORE_CAT, (s) => s.replace("  menor: 'precio_asc',", "  menor: 'precio-asc',"), C17, 'falla'],
  ['C17 · H6 · el talle exige el color de la tarjeta (sin hermanos)', CORE_CAT, (s) => s.replace('!availableSizes(p).some((s) => sel.sizes.has(s))', '!availableSizes(p).every((s) => sel.sizes.has(s))'), C17, 'falla'],
  ['C17 · Mostrador lee la bolsa por su cuenta', 'src/templates/mostrador/Cart.tsx', (s) => `import { useCart } from '@/contexts/CartContext';\n${s}\nexport const vis03aBolsa = () => useCart();\n`, C17, 'falla'],
  ['C17 · Mostrador calcula un precio', 'src/templates/mostrador/Card.tsx', (s) => `${s}\nexport const vis03aPrecio = (f: (x: unknown) => unknown) => getPriceInfo(f);\ndeclare function getPriceInfo(x: unknown): unknown;\n`, C17, 'falla'],
  ['C17 · Mostrador inventa un texto comercial', 'src/templates/mostrador/Home.tsx', (s) => `${s}\nexport const vis03aTexto = '6 cuotas sin interés';\n`, C17, 'falla'],
  ['C17 · Mostrador deja de usar la ficha común', 'src/templates/mostrador/Product.tsx', (s) => s.replace("from '../shared/usePdpView'", "from '../shared/usePdpVista'"), C17, 'falla'],
  ['C17 · CSS de Mostrador con un selector suelto', 'src/templates/mostrador/mostrador.css', (s) => `${s}\n.btn { color: red; }\n`, C17, 'falla'],
  ['C17 · otra plantilla usa clases de Mostrador', 'src/templates/atelier2/atelier2.css', (s) => `${s}\n.a2 .ms-card { color: red; }\n`, C17, 'falla'],
  ['C17 · cierre · la portada muestra el respaldo mientras cargan los banners', 'src/templates/shared/useHeroSlides.ts', (s) => s.replace('const slides: HeroSlide[] = isLoading ? [] :', 'const slides: HeroSlide[] ='), C17, 'falla'],
  ['C17 · cierre · la pila del banner no reserva alto', 'src/templates/mostrador/Home.tsx', (s) => s.replace('data-wait={!shown || undefined}', ''), C17, 'falla'],
  ['C17 · cierre · sin alto reservado en celular', 'src/templates/mostrador/mostrador.css', (s) => s.replace('.ms-hero__stack--cover, .ms-hero__stack[data-wait] { aspect-ratio: 1; }', '.ms-hero__stack--cover { aspect-ratio: 1; }'), C17, 'falla'],
  ['C17 · cierre · flechas de testimonios a 40 px', 'src/templates/mostrador/mostrador.css', (s) => s.replace('.ms .tpl-tst__nav button { width: 44px; height: 44px; }', '.ms .tpl-tst__nav button { width: 40px; height: 40px; }'), C17, 'falla'],
  ['C17 · cierre · chips de filtros sin ancho mínimo', 'src/templates/mostrador/mostrador.css', (s) => s.replace('  .ms-chips .ms-chip { min-width: 44px; justify-content: center; }\n', '').replace('  .ms-chips .ms-chip { min-width: 44px; justify-content: center; }\r\n', ''), C17, 'falla'],
  ['C17 · cierre · controles compartidos sin 44 px', 'src/templates/mostrador/mostrador.css', (s) => s.replace('.ms button.underline-offset-4 { display: inline-flex; align-items: center; min-height: 44px; }', '.ms button.underline-offset-4 { display: inline-flex; align-items: center; }'), C17, 'falla'],
  ['C17 · piloto · el popup fuera de .ms-nlpop', 'src/templates/mostrador/Chrome.tsx', (s) => s.replace('<div className="ms-nlpop">', '<div>'), C17, 'falla'],
  ['C17 · piloto · el popup no se oculta con el aviso', 'src/templates/mostrador/mostrador.css', (s) => s.replace('html:has(section[data-pc-aviso-privacidad]) .ms-nlpop { display: none; }', ''), C17, 'falla'],
  ['C17 · piloto · FAQ en una columna en escritorio', 'src/templates/mostrador/mostrador.css', (s) => s.replace('grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);', 'grid-template-columns: minmax(0, 1fr);'), C17, 'falla'],
  ['C17 · piloto · FAQ con el título de Classic', 'src/templates/mostrador/mostrador.css', (s) => s.replace('letter-spacing: -0.02em; text-transform: none; text-align: left;', 'letter-spacing: -0.02em;'), C17, 'falla'],
  ['C17 · piloto · política larga en columna angosta', 'src/templates/mostrador/mostrador.css', (s) => s.replace('.ms-ft__c[data-long] { grid-column: 1 / -1; }', ''), C17, 'falla'],
  ['C17 · piloto · el pie no marca las políticas largas', 'src/templates/mostrador/Chrome.tsx', (s) => s.replace(' data-long={p.text.length > LONG_POLICY || undefined}', ''), C17, 'falla'],
  ['C17 · control: un comentario en Mostrador', 'src/templates/mostrador/Mostrador.tsx', (s) => `${s}\n// vis03a control\n`, C17, 'pasa'],
];
const CATALOG = 'src/templates/registry/catalog.ts';
const RECIPES = 'src/templates/registry/recipes.ts';
const GATE = 'src/templates/registry/gate.ts';
const DEV_CATALOG = 'dev/recipe/devCatalog.ts';

/** [nombre, archivo, (texto) => texto mutado, prueba, se espera: 'falla' | 'pasa'] */
const MUTANTS = [
  ['C9 · un comentario en TemplateApp', 'src/templates/TemplateApp.tsx', (s) => `// vis03a\n${s}`, T('v1-congeladas.test.mjs'), 'falla'],
  ['C9 · un cambio en Distrito v1', 'src/templates/distrito/distrito.css', (s) => `${s}\n.di-x { color: red; }\n`, T('v1-congeladas.test.mjs'), 'falla'],
  ['C9 · una versión v1 del lock', 'scripts/store-templates.lock.json', (s) => s.replace(/"atelier@1": "21/, '"atelier@1": "22'), T('v1-congeladas.test.mjs'), 'falla'],
  ['P3.1 · Clarity sin aviso en el montaje', 'src/templates/TemplateApp.tsx', (s) => s.replace('<ScrollToTop />', '<ScrollToTop /><ClarityLoader />'), T('privacidad.test.mjs'), 'falla'],
  ['P3.3 · una plantilla carga Clarity', 'src/templates/atelier2/Home.tsx', (s) => `import { intentarCargaClarity } from '@/lib/clarity';\n${s}`, T('privacidad.test.mjs'), 'falla'],
  ['C4.1 · una plantilla agrega al carrito por su cuenta', 'src/templates/atelier2/Card.tsx', (s) => `${s}\nexport const x = (c: { addItem: (i: unknown) => void }) => c.addItem({});\n`, T('c4-precio.test.mjs'), 'falla'],
  ['C4.2 · la plantilla ignora el color en la promo', 'src/templates/shared/commerce.ts', (s) => s.replace('priceFor(mainPrice, product, color).finalPrice', 'priceFor(mainPrice, product, null).finalPrice'), T('c4-precio.test.mjs'), 'falla'],
  ['C4.5 · una plantilla calcula un precio', 'src/templates/atelier2/Card.tsx', (s) => `${s}\nexport const y = (f: (a: number) => number) => getPriceInfo(1);\ndeclare function getPriceInfo(a: number): number;\n`, T('c4-precio.test.mjs'), 'falla'],
  ['C3.2 · useCart() en una plantilla', 'src/templates/atelier2/Home.tsx', (s) => `${s}\nexport function Z() { return useCart(); }\ndeclare function useCart(): unknown;\n`, T('c3-aislamiento.test.mjs'), 'falla'],
  ['C3.3 · una plantilla importa Supabase', 'src/templates/atelier2/Home.tsx', (s) => `import { supabase } from '@/lib/supabase';\n${s}`, T('c3-aislamiento.test.mjs'), 'falla'],
  ['C3.6 · CSS de un kit que alcanza a Classic', 'src/templates/atelier2/atelier2.css', (s) => `${s}\nbutton { outline: 0; }\n`, T('c3-aislamiento.test.mjs'), 'falla'],
  ['C5.1 · una plantilla dispara un evento', 'src/templates/atelier2/Product.tsx', (s) => `${s}\nexport const w = () => fbq('track', 'Lead');\ndeclare function fbq(...a: unknown[]): void;\n`, T('c5-eventos.test.mjs'), 'falla'],
  // A.9: las filas pendientes que quedan son capacidades (P18 outfits, P19 mayorista) y una decisión (P9.trust-badges).
  ['C2 · aparece una función y el manifiesto no se actualiza', 'src/templates/atelier2/Home.tsx', (s) => `${s}\nexport const v = 'OutfitsSection';\n`, T('c2-paridad.test.mjs'), 'falla'],
  ['C6.2 · las secciones extra dejan de ser seleccionables', 'src/templates/shared/StoreContent.tsx', (s) => s.replaceAll('<PreviewSection', '<Section'), T('c6-editor.test.mjs'), 'falla'],
  ['C11 · el núcleo cambia un resultado de la paleta', 'src/templates/core/palette/colors.ts', (s) => s.replace('export const SOFT_MIN = 1.08;', 'export const SOFT_MIN = 1.09;'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C11 · el núcleo cambia el orden de las variables', 'src/templates/core/palette/colors.ts', (s) => s.replace(/(\n\s+)bg,(\r?\n\s+)text,/, '$1text,$2bg,'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C3.7 · el núcleo usa un prefijo de plantilla', 'src/templates/core/palette/colors.ts', (s) => `${s}\nexport const z = 'a2-x';\n`, T('c3-aislamiento.test.mjs'), 'falla'],
  ['C3.7 · el núcleo importa CSS', 'src/templates/core/palette/colors.ts', (s) => `import './x.css';\n${s}`, T('c3-aislamiento.test.mjs'), 'falla'],
  ['C3.7 · el núcleo importa un kit', 'src/templates/core/palette/colors.ts', (s) => `import '../../atelier2/facts';\n${s}`, T('c3-aislamiento.test.mjs'), 'falla'],
  ['Aislamiento A2 · el núcleo usa el carrito directo', 'src/templates/core/palette/colors.ts', (s) => `${s}\nexport function q() { return useCart(); }\ndeclare function useCart(): unknown;\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  // A.3 (D1): en core/ la guarda mira dependencias reales, no nombres de parámetros.
  ['Aislamiento A2 · el núcleo importa useCart de CartContext', 'src/templates/core/palette/colors.ts', (s) => `import { useCart } from '@/context/CartContext';\n${s}`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Aislamiento A2 · el núcleo usa estado de React', 'src/templates/core/palette/colors.ts', (s) => `import { useState } from 'react';\n${s}\nexport const st = () => useState(0);\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Aislamiento A2 · el núcleo llama a un hook sin importarlo', 'src/templates/core/palette/colors.ts', (s) => `${s}\nexport const hv = () => useCartView();\ndeclare function useCartView(): unknown;\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Aislamiento A2 · el núcleo importa un hook de la tienda', 'src/templates/core/palette/colors.ts', (s) => `import { useCartCoupon } from '@/hooks/useCartCoupon';\n${s}`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Aislamiento A2 · el núcleo importa un context por ruta relativa', 'src/templates/core/palette/colors.ts', (s) => `import { usePromotions } from '../../../context/PromotionsContext';\n${s}`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Aislamiento A2 · el núcleo arma JSX', 'src/templates/core/palette/colors.ts', (s) => `import { jsx } from 'react/jsx-runtime';\n${s}`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Aislamiento A2 · el núcleo usa el navegador', 'src/templates/core/palette/colors.ts', (s) => `${s}\nexport const nv = () => window.localStorage;\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Aislamiento A2 · el núcleo importa CSS', 'src/templates/core/palette/colors.ts', (s) => `import './x.css';\n${s}`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Aislamiento A2 · el kit sigue sin poder llamar a updateQty', 'src/templates/atelier2/Card.tsx', (s) => `${s}\nexport const uq = (c: { updateQty: (k: string, q: number) => void }) => c.updateQty('a', 1);\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Aislamiento A2 · control: acciones inyectadas con nombres del carrito en el núcleo', 'src/templates/core/palette/colors.ts', (s) => `${s}\nexport interface Acc { updateQty: (k: string, q: number) => void; removeItem: (k: string) => void }\nexport const acc = ({ updateQty, removeItem }: Acc) => { updateQty('a', 1); removeItem('a'); };\n`, 'scripts/atelier2-guards.test.mjs', 'pasa'],
  // core/facts (A.2): cuotas y promesa de envío. Cada uno contra la protección que lo vigila.
  ['Cuotas · el núcleo anuncia cuotas con 0', 'src/templates/core/facts/facts.ts', (s) => s.replace('c.installmentsCount <= 0', 'c.installmentsCount < 0'), 'scripts/installments-explicit.test.mjs', 'falla'],
  ['Cuotas · el núcleo anuncia el 3 de fábrica', 'src/templates/core/facts/facts.ts', (s) => s.replace('return c.installmentsExplicit === true || Boolean(c.cardPaymentText);', 'return true;'), 'scripts/installments-explicit.test.mjs', 'falla'],
  ['Cuotas · C11 ve el cambio de resultado', 'src/templates/core/facts/facts.ts', (s) => s.replace('c.installmentsCount <= 0', 'c.installmentsCount < 0'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Cuotas 3b · otra plantilla usa installmentsCount', 'src/templates/atelier2/Card.tsx', (s) => `${s}\nexport const n = (c: { installmentsCount: number }) => c.installmentsCount;\n`, 'node --test --test-name-pattern=3b scripts/classic-fix-01-d.test.mjs', 'falla'],
  ['Cuotas 3b · Atelier 2 deja la regla del núcleo por una copia', 'src/templates/atelier2/facts.ts', (s) => s.replace('export { installmentsBacked, shippingPromiseLines }', 'export function installmentsBacked(c: { installmentsExplicit?: boolean }) { return c.installmentsExplicit === true; }\nexport { shippingPromiseLines }'), 'node --test --test-name-pattern=3b scripts/classic-fix-01-d.test.mjs', 'falla'],
  ['Cuotas 3b · control: un comentario en el núcleo no la rompe', 'src/templates/core/facts/facts.ts', (s) => `${s}\n// vis03a control\n`, 'node --test --test-name-pattern=3b scripts/classic-fix-01-d.test.mjs', 'pasa'],
  ['Envío · el núcleo muestra el título de fábrica', 'src/templates/core/facts/facts.ts', (s) => s.replace('c.shippingPromiseTitleExplicit === true ?', 'true ?'), 'scripts/shipping-promise-explicit.test.mjs', 'falla'],
  ['Envío · el núcleo compara con el texto de fábrica', 'src/templates/core/facts/facts.ts', (s) => `${s}\nexport const w = (t: string) => t === 'Envío rápido';\n`, 'scripts/shipping-promise-explicit.test.mjs', 'falla'],
  ['Envío · Atelier 2 deja la del núcleo por una copia', 'src/templates/atelier2/facts.ts', (s) => s.replace('export { installmentsBacked, shippingPromiseLines }', 'export { installmentsBacked }\nexport function shippingPromiseLines() { return null; }'), 'scripts/shipping-promise-explicit.test.mjs', 'falla'],
  ['Envío · C11 ve el cambio de resultado', 'src/templates/core/facts/facts.ts', (s) => s.replace('c.shippingPromiseTitleExplicit === true ?', 'true ?'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C3.7 · el núcleo de datos usa un prefijo de plantilla', 'src/templates/core/facts/facts.ts', (s) => `${s}\nexport const z = 'a2-x';\n`, T('c3-aislamiento.test.mjs'), 'falla'],
  ['C2 · P6: Atelier 2 deja de alcanzar las reglas explícitas del núcleo', 'src/templates/atelier2/facts.ts', (s) => s.replace("export { installmentsBacked, shippingPromiseLines } from '../core/facts/facts';", 'export const installmentsBacked = (_: unknown) => false;\nexport const shippingPromiseLines = (_: unknown) => null;'), T('c2-paridad.test.mjs'), 'falla'],
  // core/cart (A.3): precios, cantidades y promos del carrito. «Grupo editable» no se incluye: es equivalente (lib/cart sólo marca editables los sueltos).
  ['Carrito · precio por unidad con otro redondeo', 'src/templates/core/cart/rows.ts', (s) => s.replace('Math.round(price.big / row.units)', 'Math.ceil(price.big / row.units)'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Carrito · «+» suma 2 unidades', 'src/templates/core/cart/rows.ts', (s) => s.replace('updateQty(key, row.units + 1)', 'updateQty(key, row.units + 2)'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Carrito · «+» suma 2 unidades', 'src/templates/core/cart/rows.ts', (s) => s.replace('updateQty(key, row.units + 1)', 'updateQty(key, row.units + 2)'), 'scripts/template-cart.test.mjs', 'falla'],
  ['Carrito · «−» no baja la cantidad', 'src/templates/core/cart/rows.ts', (s) => s.replace('updateQty(key, row.units - 1)', 'updateQty(key, row.units)'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Carrito · «−» no baja la cantidad', 'src/templates/core/cart/rows.ts', (s) => s.replace('updateQty(key, row.units - 1)', 'updateQty(key, row.units)'), 'scripts/template-cart.test.mjs', 'falla'],
  ['Carrito · quitar un grupo deja líneas', 'src/templates/core/cart/rows.ts', (s) => s.replace('row.removeKeys.forEach(removeItem)', 'removeItem(row.removeKeys[0])'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Carrito · quitar un grupo deja líneas', 'src/templates/core/cart/rows.ts', (s) => s.replace('row.removeKeys.forEach(removeItem)', 'removeItem(row.removeKeys[0])'), 'scripts/template-cart.test.mjs', 'falla'],
  ['Carrito · tachado de promo aun con promo por cantidad', 'src/templates/core/cart/rows.ts', (s) => s.replace('if (row.source === \'suelto\' && !qtyPromo && !combo && price.strike == null)', 'if (row.source === \'suelto\' && !combo && price.strike == null)'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Carrito · tachado con el precio de otro medio de pago', 'src/templates/core/cart/rows.ts', (s) => s.replace('} else if (price.big === card) {', '} else {'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Carrito · cupón visible aunque no aplique', 'src/templates/core/cart/rows.ts', (s) => s.replace('couponCode: couponActive ? couponCode : null', 'couponCode'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Carrito · cupón visible aunque no aplique', 'src/templates/core/cart/rows.ts', (s) => s.replace('couponCode: couponActive ? couponCode : null', 'couponCode'), 'scripts/cart-amounts.test.mjs', 'falla'],
  ['Carrito · envío gratis con la base corrida', 'src/templates/core/cart/rows.ts', (s) => s.replace('Math.max(0, from - base)', 'Math.max(0, from - base - 1)'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Carrito · envío gratis con la base corrida', 'src/templates/core/cart/rows.ts', (s) => s.replace('Math.max(0, from - base)', 'Math.max(0, from - base - 1)'), 'scripts/cart-amounts.test.mjs', 'falla'],
  ['Carrito · «1 unidad» con 0', 'src/templates/core/cart/rows.ts', (s) => s.replace('n === 1 ? \'unidad\' : \'unidades\'', 'n <= 1 ? \'unidad\' : \'unidades\''), T('c11-extracciones.test.mjs'), 'falla'],
  // A.4: compra desde la ficha (core/pdp/buy.ts + shared/useBuy.ts), contra C11 y la guarda del núcleo.
  ['Compra · el núcleo agrega aunque falte elegir', 'src/templates/core/pdp/buy.ts', (s) => s.replace("return state.canAdd ? 'add' : 'choose';", "return 'add';"), T('c11-extracciones.test.mjs'), 'falla'],
  ['Compra · el núcleo agrega el escalón incompleto', 'src/templates/core/pdp/buy.ts', (s) => s.replace("if (state.tierValid) return { kind: 'add' };", "if (state.tierValid || state.tierIssue) return { kind: 'add' };"), T('c11-extracciones.test.mjs'), 'falla'],
  ['Compra · el núcleo lleva a otra unidad', 'src/templates/core/pdp/buy.ts', (s) => s.replace("{ kind: 'unit', unit: issue.unit }", "{ kind: 'unit', unit: issue.unit + 1 }"), T('c11-extracciones.test.mjs'), 'falla'],
  ['Compra · el núcleo trata la falta de stock como una unidad', 'src/templates/core/pdp/buy.ts', (s) => s.replace("issue?.kind === 'unit' ?", 'issue ?'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Compra · el adaptador no enfoca el selector', 'src/templates/shared/useBuy.ts', (s) => s.replace("target.querySelector<HTMLElement>('button:not([disabled])')?.focus({ preventScroll: true });", ''), T('c11-extracciones.test.mjs'), 'falla'],
  ['Compra · el adaptador no cae al primer selector', 'src/templates/shared/useBuy.ts', (s) => s.replace(" ?? root?.querySelector<HTMLElement>('fieldset')", ''), T('c11-extracciones.test.mjs'), 'falla'],
  ['Compra · el adaptador busca en todo el documento', 'src/templates/shared/useBuy.ts', (s) => s.replace("goTo(getRoot()?.querySelector<HTMLElement>('fieldset'));", "goTo(document.querySelector<HTMLElement>('.a2-pdp fieldset'));"), T('c11-extracciones.test.mjs'), 'falla'],
  ['Compra · Atelier 2 pierde la raíz de la ficha', 'src/templates/atelier2/Product.tsx', (s) => s.replace('<div ref={rootRef} className="a2-wrap a2-pdp">', '<div className="a2-wrap a2-pdp">'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Compra · el núcleo usa el DOM', 'src/templates/core/pdp/buy.ts', (s) => `${s}\nexport const d = () => document.title;\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Compra · el núcleo usa un hook de React', 'src/templates/core/pdp/buy.ts', (s) => `import { useRef } from 'react';\n${s}\nexport const r = () => useRef(0);\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Compra · control: un comentario en el núcleo no rompe C11', 'src/templates/core/pdp/buy.ts', (s) => `${s}\n// vis03a control\n`, T('c11-extracciones.test.mjs'), 'pasa'],
  // A.5a: catálogo (core/catalog/view.ts + paged.ts, shared/useCatalogView.ts + usePaged.ts), contra C11, C4.5 y la guarda del núcleo.
  ['Catálogo · filtro de talle con 11 talles en vez de 12', 'src/templates/core/catalog/view.ts', (s) => s.replace('export const CATALOG_MAX_SIZES = 12;', 'export const CATALOG_MAX_SIZES = 11;'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · la búsqueda no mira la marca', 'src/templates/core/catalog/view.ts', (s) => s.replace("(p as { sku?: string }).sku, p.brand, (p as", "(p as { sku?: string }).sku, (p as"), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · «Más nuevos» al revés', 'src/templates/core/catalog/view.ts', (s) => s.replace("(b.created_at ?? '').localeCompare(a.created_at ?? '')", "(a.created_at ?? '').localeCompare(b.created_at ?? '')"), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · «Menor precio» ordena de mayor a menor', 'src/templates/core/catalog/view.ts', (s) => s.replace("if (sort === 'menor') list = [...list].sort((a, b) => price(a) - price(b));", "if (sort === 'menor') list = [...list].sort((a, b) => price(b) - price(a));"), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · se ignora ?cat', 'src/templates/core/catalog/view.ts', (s) => s.replace(": get('cat');", ': null;'), T('c11-extracciones.test.mjs'), 'falla'],
  // A.9 · P11.param-categoria: ?categoria= como Classic (lib/listFilters).
  ['C12 · A.9 · se ignora ?categoria', 'src/templates/core/catalog/view.ts', (s) => s.replace(": getAll('categoria');", ': [];').replace("const category = single ?? get('categoria');", 'const category = single;'), T('c12-filtros.test.mjs'), 'falla'],
  ['C2 · A.10 · P11: ?categoria= vuelve a una sola y el manifiesto no se entera', 'src/templates/core/catalog/view.ts', (s) => s.replace(": getAll('categoria');", ": [get('categoria')].filter((x): x is string => x != null);"), T('c2-paridad.test.mjs'), 'falla'],
  ['C12 · A.9 · ?categoria= deja de resolver sin tildes ni mayúsculas', 'src/templates/core/catalog/view.ts', (s) => s.replace('return Array.from(resolveFilterValues(asked, names, true));', 'return Array.from(new Set(asked));'), T('c12-filtros.test.mjs'), 'falla'],
  ['C11 · A.9 · las agotadas dejan de ir al fondo al ordenar (como en Classic)', 'src/templates/core/catalog/view.ts', (s) => s.replace('return [...list].sort((a, b) => Number(hasStock(b)) - Number(hasStock(a)));', 'return list;'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C12 · A.9 · A-Z vuelve a ordenar por el nombre con el color', 'src/templates/core/catalog/view.ts', (s) => s.replace('catalogBaseName(a).localeCompare(catalogBaseName(b), \'es\')', 'a.name.localeCompare(b.name, \'es\')'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.9 · las agotadas dejan de ir al fondo después de ordenar', 'src/templates/core/catalog/view.ts', (s) => s.replace('return [...list].sort((a, b) => Number(hasStock(b)) - Number(hasStock(a)));', 'return list;'), T('c12-filtros.test.mjs'), 'falla'],
  // A.10 · paridad comercial: varias categorías, precio de Classic, búsqueda y órdenes con fijados.
  ['C12 · A.10 · ?categoria= filtra con Y en lugar de O', 'src/templates/core/catalog/view.ts', (s) => s.replace('productCategories(p).some((c) => set.has(c))', 'cats.every((c) => productCategories(p).includes(c))'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · la búsqueda distingue tildes', 'src/templates/core/catalog/view.ts', (s) => s.replace('const q = norm(query);', "const q = query.toLocaleLowerCase('es');").replace(".filter(Boolean).join(' ')).includes(q)", ".filter(Boolean).join(' ').toLocaleLowerCase('es').includes(q))"), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · la búsqueda no mira la descripción', 'src/templates/core/catalog/view.ts', (s) => s.replace(", (p as { description?: string }).description].filter(Boolean)", '].filter(Boolean)'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · el listado ignora los fijados del comercio', 'src/templates/core/catalog/view.ts', (s) => s.replace("if (pins && sort === 'relevancia' && listing)", 'if (false)'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · /categoria/X también usa los fijados', 'src/templates/core/catalog/view.ts', (s) => s.replace("sort === 'relevancia' && listing)", "sort === 'relevancia')"), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · «nuevos» ignora los fijados de nuevos ingresos', 'src/templates/core/catalog/view.ts', (s) => s.replace('list = pins ? pinnedSort(list, pins.newArrivals', 'list = false ? pinnedSort(list, pins!.newArrivals'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · el listado ignora la marca de destacado', 'src/templates/core/catalog/view.ts', (s) => s.replace('(p) => !!p.is_featured', '() => false'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · la vista no espera los fijados', 'src/templates/shared/useCatalogView.ts', (s) => s.replace('isLoading: isLoading || (needsPins && fs.loading),', 'isLoading,'), T('c12-filtros.test.mjs'), 'falla'],
  ['C11 · A.10 · /categoria/X ordena como el listado', 'src/templates/shared/useCatalogView.ts', (s) => s.replace('catalogSortPrice, pins, !name)', 'catalogSortPrice, pins, true)'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C12 · A.10 · los filtros vuelven a una sola categoría', 'src/templates/shared/useCatalogFilters.ts', (s) => s.replace('catalogBase(view.all, view.selectedCategories, view.query)', 'catalogBase(view.all, view.selectedCategories.slice(0, 1), view.query)'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · los filtros ordenan sin los fijados', 'src/templates/shared/useCatalogFilters.ts', (s) => s.replace('view.pins ?? null, view.listing ?? false)', 'null, false)'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · el precio deja de leer ?precio= (enlaces viejos)', 'src/templates/core/catalog/filters.ts', (s) => s.replace('return parsePriceRange(getAll(FILTER_PARAMS.price)[0] ?? null);', 'return null;'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · el precio de la URL sin validar como Classic', 'src/templates/core/catalog/filters.ts', (s) => s.replace('const lo = priceParam(getAll(PRICE_PARAMS.min)[0] ?? null);', "const lo = (getAll(PRICE_PARAMS.min)[0] ?? '').trim();"), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · el precio se escribe en el formato viejo', 'src/templates/core/catalog/filters.ts', (s) => s.replace('if (sel.price?.min != null) next.set(PRICE_PARAMS.min, String(sel.price.min));', "if (sel.price) next.set(FILTER_PARAMS.price, `${sel.price.min ?? ''}-${sel.price.max ?? ''}`);").replace('if (sel.price?.max != null) next.set(PRICE_PARAMS.max, String(sel.price.max));', ''), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · A.10 · el precio se ignora si la vista no ofrece el filtro', 'src/templates/core/catalog/filters.ts', (s) => s.replace('    price: sel.price,', '    price: facets.price ? sel.price : null,'), T('c12-filtros.test.mjs'), 'falla'],
  // A.9 · cada función que Atelier 2 pasó a pintar: si el kit la pierde, C2 lo ve.
  ['C2 · A.9 · P1: /categorias vuelve al listado', 'src/templates/atelier2/Catalog.tsx', (s) => s.replace("pathname === '/categorias' ? <Atelier2Categories />", "false ? <Atelier2Categories />"), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · A.9 · P2: el catálogo pierde «Reintentar»', 'src/templates/atelier2/Catalog.tsx', (s) => s.replaceAll('Reintentar', 'Volver'), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · A.9 · P9: la portada ignora la cantidad del comercio', 'src/templates/atelier2/Home.tsx', (s) => s.replace('const max = config.sectionMaxItems;', 'const max = 8;'), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · A.9 · P9: la portada ignora grilla o carrusel', 'src/templates/atelier2/Home.tsx', (s) => s.replace('homeDisplay(config.sectionDisplayModes, key)', "homeDisplay({}, key)"), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · A.9 · P13: la tarjeta pierde las etiquetas del comercio', 'src/templates/atelier2/Card.tsx', (s) => s.replace('useProductBadges(product, { includeQuantityPromo: false })', '({ badges: [], position: \'top-left\', showIcons: false })'), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · A.9 · P14: la tarjeta pierde los colores hermanos', 'src/templates/atelier2/Card.tsx', (s) => s.replace('product.sibling_colors ?? []', '[] as string[]'), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · A.9 · P16: la galería pierde el visor', 'src/templates/atelier2/Product.tsx', (s) => s.replace('<ImageLightbox', '<LightboxOff').replace("import { ImageLightbox } from '@/components/ImageLightbox';", "const LightboxOff = (_p: Record<string, unknown>) => null;"), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · A.9 · P20: la bolsa pierde «Vaciar»', 'src/templates/atelier2/Cart.tsx', (s) => s.replace('Vaciar bolsa\n', 'Limpiar\n').replace('Vaciar bolsa\r\n', 'Limpiar\r\n'), T('c2-paridad.test.mjs'), 'falla'],
  ['Catálogo · cambiar el talle deja el valor viejo en la URL', 'src/templates/core/catalog/view.ts', (s) => s.replace('  else next.delete(key);\n', '').replace('  else next.delete(key);\r\n', ''), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · se ordena por otro precio', 'src/templates/shared/Price.tsx', (s) => s.replace('return listPriceInfo(p).mainPrice;', 'return listPriceInfo(p).cashPrice ?? 0;'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · tandas de 23', 'src/templates/core/catalog/paged.ts', (s) => s.replace('export const CATALOG_PAGE = 24;', 'export const CATALOG_PAGE = 23;'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · recupera también al navegar hacia adelante', 'src/templates/core/catalog/paged.ts', (s) => s.replace("return navType === 'POP';", "return navType !== 'REPLACE';"), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · otra vista no vuelve a la primera tanda', 'src/templates/core/catalog/paged.ts', (s) => s.replace('return paging.key === viewKey ? paging.shown : page;', 'return paging.shown;'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · al volver puede mostrar menos de una tanda', 'src/templates/core/catalog/paged.ts', (s) => s.replace('saved ? Math.max(page, saved.shown) : page', 'saved ? saved.shown : page'), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · acepta un guardado con texto', 'src/templates/core/catalog/paged.ts', (s) => s.replace("typeof v.shown === 'number' && typeof v.y === 'number'", "v.shown != null && v.y != null"), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · Atelier 2 vuelve a useCatalog', 'src/templates/atelier2/Catalog.tsx', (s) => s.replace('const view = useCatalogView(section);', 'const view = useCatalog();').replace("import { SORT_LABELS, categoryHref } from '../shared/commerce';", "import { SORT_LABELS, categoryHref, useCatalog } from '../shared/commerce';"), T('c11-extracciones.test.mjs'), 'falla'],
  ['Catálogo · el núcleo calcula el precio', 'src/templates/core/catalog/view.ts', (s) => `${s}\nexport const lp = (p: Product) => listPriceInfo(p);\ndeclare function listPriceInfo(p: Product): number;\n`, T('c4-precio.test.mjs'), 'falla'],
  ['Catálogo · el núcleo usa la sessionStorage', 'src/templates/core/catalog/paged.ts', (s) => `${s}\nexport const ss = () => sessionStorage.getItem('x');\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Catálogo · el núcleo usa estado de React', 'src/templates/core/catalog/paged.ts', (s) => `import { useState } from 'react';\n${s}\nexport const us = () => useState(0);\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['Catálogo · control: un comentario en el núcleo no rompe C11', 'src/templates/core/catalog/view.ts', (s) => `${s}\n// vis03a control\n`, T('c11-extracciones.test.mjs'), 'pasa'],
  // A.5a, cierre D1: C2 P11.paginacion mira el kit y shared/ (ámbito kit+shared); la restauración vive en shared/usePaged.ts.
  ['C2 · P11.paginacion: usePaged deja de guardar y recuperar (sin sessionStorage)', 'src/templates/shared/usePaged.ts', (s) => s.replace('return parsePagedSaved(sessionStorage.getItem(prefix + key));', 'return parsePagedSaved(null);').replace('if (v) sessionStorage.setItem(prefix + key, JSON.stringify(v));', 'void v;').replace('else sessionStorage.removeItem(prefix + key);', 'void key;'), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · P11.paginacion: Atelier 2 deja de usar usePaged', 'src/templates/atelier2/Catalog.tsx', (s) => s.replace("import { usePaged } from '../shared/usePaged';", 'const usePaged = <T,>(items: T[], _o: unknown) => ({ visible: items, shown: items.length, total: items.length, more: () => {}, remember: (_e: unknown) => {} });'), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · control: un comentario en usePaged no rompe C2', 'src/templates/shared/usePaged.ts', (s) => `${s}\n// vis03a control\n`, T('c2-paridad.test.mjs'), 'pasa'],
  // A.5b.1 · núcleo de filtros (C12).
  ['C12 · color y talle evaluados por separado', 'src/templates/core/catalog/filters.ts', (s) => s.replace('const keys = productColors(p, size).map(filterKey);', 'const keys = productColors(p).map(filterKey);'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · color sin agrupar (grafía cruda)', 'src/templates/core/catalog/filters.ts', (s) => s.replace('const keys = productColors(p, size).map(filterKey);', 'const keys = productColors(p, size);'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · color ignora el color de la tarjeta', 'src/templates/core/catalog/filters.ts', (s) => s.replace("(v.stock ?? 0) > 0 && (!p.variant_color || v.color === p.variant_color) && (!size", "(v.stock ?? 0) > 0 && (!size"), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · marca tomada del proveedor', 'src/templates/core/catalog/filters.ts', (s) => s.replace('!sel.brands.includes(filterKey(p.brand))', '!sel.brands.includes(filterKey((p as { supplier_name?: string }).supplier_name ?? p.brand))'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · el rango deja pasar un precio por debajo del mínimo', 'src/templates/core/catalog/filters.ts', (s) => s.replace('x < sel.price.min) return false;', 'x < sel.price.min - 1) return false;'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · se acepta mínimo mayor que el máximo', 'src/templates/core/catalog/filters.ts', (s) => s.replace('if (min !== null && max !== null && min > max) return null;', ''), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · un filtro con una sola opción se ofrece', 'src/templates/core/catalog/filters.ts', (s) => s.replace('export const FILTER_MIN_OPTIONS = 2;', 'export const FILTER_MIN_OPTIONS = 1;'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · tope de colores en 23', 'src/templates/core/catalog/filters.ts', (s) => s.replace('export const FILTER_TOP_COLORS = 24;', 'export const FILTER_TOP_COLORS = 23;'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · conteo sin cruzar con los demás filtros', 'src/templates/core/catalog/filters.ts', (s) => s.replace('inSize(p) && matchesFilters(p, sel, size, price, facet)', 'inSize(p)'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · un parámetro que no es opción de la vista filtra igual', 'src/templates/core/catalog/filters.ts', (s) => s.replace('colors: keep(sel.colors, facets.colors),', 'colors: sel.colors,'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · sin filtros se arma otra lista', 'src/templates/core/catalog/filters.ts', (s) => s.replace('return activeFilterCount(sel) ? base.filter((p) => matchesFilters(p, sel, size, price)) : base;', 'return base.filter((p) => matchesFilters(p, sel, size, price));'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · el núcleo de filtros usa la sessionStorage', 'src/templates/core/catalog/filters.ts', (s) => `${s}
export const z = () => sessionStorage.length;
`, T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · control: un comentario en el núcleo de filtros', 'src/templates/core/catalog/filters.ts', (s) => `${s}
// vis03a control
`, T('c12-filtros.test.mjs'), 'pasa'],
  // A.5b.2 · adaptador de URL y opción del kit (C12).
  ['C12 · el adaptador escribe la URL con push', 'src/templates/shared/useCatalogFilters.ts', (s) => s.replace('setParams(out, { replace: true });', 'setParams(out);'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · «Quitar filtros» deja el talle', 'src/templates/shared/useCatalogFilters.ts', (s) => s.replace("if (dropSize) out.delete('talle');", 'void dropSize;'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · el adaptador ignora el interruptor (siempre prendido)', 'src/templates/shared/useCatalogFilters.ts', (s) => s.replace('(enabled ? catalogBase(', '(true ? catalogBase('), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · los conteos se calculan con la hoja cerrada', 'src/templates/shared/useCatalogFilters.ts', (s) => s.replace('base && facets && sheetOpen ?', 'base && facets ?'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · la opción del kit queda prendida por defecto', 'src/templates/atelier2/options.ts', (s) => s.replace('? readDevFilters() : false,', '? readDevFilters() : true,'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · el catálogo ignora los filtros', 'src/templates/atelier2/Catalog.tsx', (s) => s.replace('usePaged(flt ? flt.products : view.products,', 'usePaged(view.products,'), T('c12-filtros.test.mjs'), 'falla'],
  // A.5b.3 · hoja de filtros (C2 y C12).
  ['C2 · P11.filtro-color: la hoja pierde el color', 'src/templates/atelier2/Filters.tsx', (s) => s.replaceAll("toggle('colors', k)", "toggle('brands', k)"), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · P11.filtro-precio: la hoja pierde el precio', 'src/templates/atelier2/Filters.tsx', (s) => s.replace('<PriceForm flt={flt} />', 'null'), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · P12: la hoja pierde marca y segmento', 'src/templates/atelier2/Filters.tsx', (s) => s.replaceAll('facets.brands', 'facets.colors').replaceAll('facets.segments', 'facets.colors'), T('c2-paridad.test.mjs'), 'falla'],
  ['C12 · el precio se aplica al tipear', 'src/templates/atelier2/Filters.tsx', (s) => s.replace('<input name="min" type="number"', '<input onChange={(e) => flt.setPrice({ min: Number(e.target.value), max: null })} name="min" type="number"'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · muestra de color con gris de relleno', 'src/templates/atelier2/Filters.tsx', (s) => s.replace("import { resolveColorHex } from '@/lib/colorHelper';", "import { colorToHex as resolveColorHex } from '@/lib/colorHelper';"), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · opciones en 0 habilitadas', 'src/templates/atelier2/Filters.tsx', (s) => s.replace('disabled={!on && n === 0}', 'disabled={false}'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · «Ver todos» oculto con más de 24 colores', 'src/templates/atelier2/Filters.tsx', (s) => s.replace('(allColors || top.length < facets.colors.length)', 'allColors'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · el CSS de A.5b pisa el precio de la tarjeta (.a2-price)', 'src/templates/atelier2/atelier2.css', (s) => s.replace('.a2-pf { display: grid;', '.a2-price { display: grid;'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · el CSS de A.5b pisa el selector de color de la ficha (.a2-sw)', 'src/templates/atelier2/atelier2.css', (s) => s.replace('.a2-opt__sw { width: 14px;', '.a2-sw { width: 14px;'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · la opción se lee también fuera de DEV', 'src/templates/atelier2/options.ts', (s) => s.replace('filters: import.meta.env.DEV ? readDevFilters() : false,', 'filters: readDevFilters(),'), T('c12-filtros.test.mjs'), 'falla'],
  ['C12 · control: un comentario en la hoja', 'src/templates/atelier2/Filters.tsx', (s) => `${s}
// vis03a control
`, T('c12-filtros.test.mjs'), 'pasa'],
  ['C7 · se reduce la cobertura de paletas de Atelier 2', 'scripts/template-atelier2.test.mjs', (s) => s.replace('i < 600; i++) PALETTES', 'i < 60; i++) PALETTES'), T('c1-c7-informe.test.mjs'), 'falla'],
  // VIS-03.A.6a · portada: orden y cortes en core/home/plan (C11 contra la base en línea).
  ['C11 · A.6a · destacados: el corte de catálogo chico pasa a 24 inclusive', 'src/templates/core/home/plan.ts', (s) => s.replace('catalogSize < 24 ? 4 : 8', 'catalogSize <= 24 ? 4 : 8'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C11 · A.6a · destacados: 9 en vez de 8', 'src/templates/core/home/plan.ts', (s) => s.replace('catalogSize < 24 ? 4 : 8', 'catalogSize < 24 ? 4 : 9'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C11 · A.6a · recién llegados: evita repetir sólo con 4 o más', 'src/templates/core/home/plan.ts', (s) => s.replace('distinct.length >= 3 ? distinct : ok', 'distinct.length >= 4 ? distinct : ok'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C11 · A.6a · recién llegados: repite destacados', 'src/templates/core/home/plan.ts', (s) => s.replace('const list = distinct.length >= 3 ? distinct : ok;', 'const list = ok;'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C11 · A.6a · recién llegados: ignora la condición del kit (sin foto o agotados)', 'src/templates/core/home/plan.ts', (s) => s.replace('newArrivals.filter((p) => usable(p))', 'newArrivals.filter(() => true)'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C11 · A.6a · recién llegados: 4 en vez de 5', 'src/templates/core/home/plan.ts', (s) => s.replace('list.length >= 5 ? 5 :', 'list.length >= 5 ? 4 :'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C11 · A.6a · ofertas: 3 en vez de 4', 'src/templates/core/home/plan.ts', (s) => s.replace('return offers.slice(0, 4);', 'return offers.slice(0, 3);'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C11 · A.6a · se pierde un bloque propio (ofertas)', 'src/templates/core/home/plan.ts', (s) => s.replace("'new_arrivals', 'offers'];", "'new_arrivals'];"), T('c11-extracciones.test.mjs'), 'falla'],
  ['C11 · A.6a · los bloques salen en otro orden', 'src/templates/core/home/plan.ts', (s) => s.replace('HOME_NATIVE_KEYS.includes(k as FixedHomeKey));', 'HOME_NATIVE_KEYS.includes(k as FixedHomeKey)).reverse();'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C11 · A.6a · el kit deja de excluir agotados en recién llegados', 'src/templates/atelier2/Home.tsx', (s) => s.replace('mainImage(p) && !isSoldOut(p);', 'mainImage(p);'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C11 · A.6a · el kit vuelve a cortar ofertas por su cuenta', 'src/templates/atelier2/Home.tsx', (s) => s.replace('homeSectionCards(sections.offers, max).cards', 'sections.offers.slice(0, 4)'), T('c11-extracciones.test.mjs'), 'falla'],
  ['C3.7 · el núcleo de portada usa estado de React', 'src/templates/core/home/plan.ts', (s) => `import { useMemo } from 'react';\n${s}\nexport const u = () => useMemo(() => 1, []);\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  // Ajustes de Mostrador V2: la opción ownSection de StoreContent y la copia de la selección de productos de Classic.
  ['ownSection · sin la opción, una sección del comercio deja de pintarse', 'src/templates/shared/StoreContent.tsx', (s) => s.replace('own !== undefined ? own :', 'own !== undefined || !opts.ownSection ? own :'), T('c11-extracciones.test.mjs'), 'falla'],
  ['ownSection · StoreContent cambia en otra parte', 'src/templates/shared/StoreContent.tsx', (s) => s.replace('if (customSectionSkipsReveal(cs)) noReveal.add(key);', ''), T('c11-extracciones.test.mjs'), 'falla'],
  ['ownSection · un comentario de más en StoreContent también se ve', 'src/templates/shared/StoreContent.tsx', (s) => `${s}\n// vis03a\n`, T('c11-extracciones.test.mjs'), 'falla'],
  ['ownSection · otra plantilla empieza a usarla', 'src/templates/atelier2/Home.tsx', (s) => s.replace('useStoreHomeExtras(natives, ink, { newsletterInk,', 'useStoreHomeExtras(natives, ink, { ownSection: () => undefined, newsletterInk,'), T('c11-extracciones.test.mjs'), 'falla'],
  ['ownSection · control: un comentario en Mostrador', 'src/templates/mostrador/Sections.tsx', (s) => `${s}\n// vis03a control\n`, T('c11-extracciones.test.mjs'), 'pasa'],
  ['Espejo productos · Classic cambia la cantidad por defecto', 'src/components/home/CustomProductsSection.tsx', (s) => s.replace('Math.min(48, c.max_items) : 12', 'Math.min(48, c.max_items) : 8'), 'scripts/custom-products-mirror.test.mjs', 'falla'],
  ['Espejo productos · Classic ordena mayorista con otro precio', 'src/components/home/CustomProductsSection.tsx', (s) => s.replace("storeType === 'wholesale' ? Number(p.wholesale_price ?? 0) : retailPrice(p)", 'retailPrice(p)'), 'scripts/custom-products-mirror.test.mjs', 'falla'],
  ['Espejo productos · Classic suma un criterio (exacto)', 'src/components/home/CustomProductsSection.tsx', (s) => s.replace("return (p.brand || '').trim().toLowerCase() === v;", "return (p.brand || '').trim().toLowerCase().includes(v);").replace('.some((c) => c.toLowerCase() === v)', '.some((c) => c === value)'), 'scripts/custom-products-mirror.test.mjs', 'falla'],
  ['Espejo productos · la copia pierde el filtro por segmento', 'src/templates/core/home/customProducts.ts', (s) => s.replace("return (p.segment || '').trim().toLowerCase() === v;", 'return true;'), 'scripts/custom-products-mirror.test.mjs', 'falla'],
  ['Espejo productos · la copia invierte el orden por precio', 'src/templates/core/home/customProducts.ts', (s) => s.replace("sort === 'price_asc' ? 1 : -1", "sort === 'price_asc' ? -1 : 1"), 'scripts/custom-products-mirror.test.mjs', 'falla'],
  ['Espejo productos · la copia ignora grilla o carrusel de la sección', 'src/templates/core/home/customProducts.ts', (s) => s.replace(/display: c\.display_mode === 'grid'[^\n]*storeDisplay,/, 'display: storeDisplay,'), 'scripts/custom-products-mirror.test.mjs', 'falla'],
  ['Espejo productos · control: un comentario en Classic', 'src/components/home/CustomProductsSection.tsx', (s) => `${s}\n// control\n`, 'scripts/custom-products-mirror.test.mjs', 'pasa'],
  ['Fotos · una vertical grande vuelve a ancho completo', 'src/templates/core/media/fit.ts', (s) => s.replace('&& !(upright && frameWidth >= WIDE_FRAME)', ''), 'scripts/media-fit.test.mjs', 'falla'],
  ['Fotos · una chica en un grupo mezclado se estira', 'src/templates/core/media/fit.ts', (s) => s.replace('> 1 / MIN_DENSITY;', '> 10 / MIN_DENSITY;'), 'scripts/media-fit.test.mjs', 'falla'],
  ['C11 · A.6a · control: un comentario en core/home/plan', 'src/templates/core/home/plan.ts', (s) => `${s}\n// vis03a control\n`, T('c11-extracciones.test.mjs'), 'pasa'],
  // VIS-03.A.6b · bloques propios de la portada seleccionables en el diseñador.
  ['C6.4 · A.6b · el bloque propio deja de pasar por NativeBlock', 'src/templates/atelier2/Home.tsx', (s) => s.replace('<NativeBlock id={key}>{block(key)}</NativeBlock>', '{block(key)}'), T('c6-editor.test.mjs'), 'falla'],
  ['C6.4 · A.6b · la ranura del comercio queda dentro de la marca', 'src/templates/atelier2/Home.tsx', (s) => s.replace('<NativeBlock id={key}>{block(key)}</NativeBlock>', '<NativeBlock id={key}>{block(key)}{store.slot(i + 1)}</NativeBlock>'), T('c6-editor.test.mjs'), 'falla'],
  ['C6.4 · A.6b · marca vacía cuando el bloque no se pinta', 'src/templates/atelier2/Home.tsx', (s) => s.replace('if (children == null || children === false) return null;', ''), T('c6-editor.test.mjs'), 'falla'],
  ['C6.4 · A.6b · PreviewSection marca también fuera del diseñador', 'src/components/PreviewSection.tsx', (s) => s.replace('if (!isDesignerFrame() || !isSelectableSection(id))', 'if (!isSelectableSection(id))'), T('c6-editor.test.mjs'), 'falla'],
  ['C6.4 · A.6b · la marca pasa a generar caja', 'src/components/PreviewSection.tsx', (s) => s.replace("style={{ display: 'contents' }}", 'style={{}}'), T('c6-editor.test.mjs'), 'falla'],
  ['C6.4 · A.6b · se pierde el par de la regla de apertura en el diseñador', 'src/templates/atelier2/atelier2.css', (s) => s.replace(', [data-pc-section]:has(+ .tpl-store > * > *) > .a2-intro { padding-bottom: 56px; }', ' { padding-bottom: 56px; }'), T('c6-editor.test.mjs'), 'falla'],
  ['C2 · P23 vuelve a esperar que el kit no tenga la marca', 'scripts/vis03a/paridad.json', (s) => s.replace(/("patron": "PreviewSection\|data-pc-section\|NativeBlock",\r?\n\s*"espera": )true/, '$1false'), T('c2-paridad.test.mjs'), 'falla'],
  ['C6.4 · A.6b · control: un comentario en Home', 'src/templates/atelier2/Home.tsx', (s) => s + '\n// vis03a control\n', T('c6-editor.test.mjs'), 'pasa'],
  // VIS-03.A.6 · D-H4 · Atelier 2 nunca en tiendas mayoristas.
  ['C13.3 · D-H4 · el kit deja de verificar mayorista', 'src/templates/atelier2/Atelier2.tsx', (s) => s.replace("if (useStoreType() === 'wholesale') return", "if (useStoreType() === 'never') return"), T('c13-mayorista.test.mjs'), 'falla'],
  ['C13.3 · D-H4 · el aviso mayorista monta igual el marco', 'src/templates/atelier2/Atelier2.tsx', (s) => s.replace('return <Atelier2Notice title="Atelier 2 no está disponible para tiendas mayoristas" />;', 'return <Atelier2Shell><Atelier2Notice title="Atelier 2 no está disponible para tiendas mayoristas" /></Atelier2Shell>;'), T('c13-mayorista.test.mjs'), 'falla'],
  ['C13.3 · D-H4 · el kit vuelve a usar el marco sin guardia', 'src/templates/atelier2/Atelier2.tsx', (s) => s.replace('  Shell: Atelier2Root,', '  Shell: Atelier2Shell,'), T('c13-mayorista.test.mjs'), 'falla'],
  ['C13.2 · D-H4 · la decisión deja pasar a mayoristas', 'src/lib/templateApp.ts', (s) => s.replace("if (i.storeType !== 'retail') return { kit: null, block: 'mayorista' };", "if (i.storeType !== 'retail' && i.storeType !== 'wholesale') return { kit: null, block: 'mayorista' };"), T('c13-mayorista.test.mjs'), 'falla'],
  ['C13.2 · D-H4 · Atelier 2 fuera de vite DEV', 'src/templates/TemplateApp.tsx', (s) => s.replace('const ATELIER2_DEV: ComponentType | null = import.meta.env.DEV', 'const ATELIER2_DEV: ComponentType | null = true'), T('c13-mayorista.test.mjs'), 'falla'],
  ['C13 · D-H4 · control: un comentario en el kit', 'src/templates/atelier2/Atelier2.tsx', (s) => s + '\n// vis03a control\n', T('c13-mayorista.test.mjs'), 'pasa'],
  // VIS-03.A.7a · encabezado, pie y estados de página (C14): datos del núcleo y adaptadores, sin nada pintado.
  ['C14 · CH-1 · el menú cambia el orden de Classic', 'src/templates/core/chrome/menu.ts', (s) => s.replace('const entries = desktopNavEntries(source, promoTo);', 'const entries = desktopNavEntries(source, promoTo).reverse();'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CH-1 · las fijas y las del comercio se cruzan', 'src/templates/core/chrome/menu.ts', (s) => s.replace('primary: entries.filter((e) => isPrimaryEntry(e)),', 'primary: entries.filter((e) => !isPrimaryEntry(e)),'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CH-1 · el menú pierde Promociones', 'src/templates/core/chrome/menu.ts', (s) => s.replace('const entries = desktopNavEntries(source, promoTo);', "const entries = desktopNavEntries(source, promoTo).filter((e) => e.kind !== 'promos');"), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CH-2 · los externos siempre abren otra pestaña', 'src/templates/core/chrome/menu.ts', (s) => s.replace('return entry.newTab ?', 'return true ?'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CH-2 · los externos nunca abren otra pestaña', 'src/templates/core/chrome/menu.ts', (s) => s.replace('return entry.newTab ?', 'return false ?'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CH-3 · el menú descarta el seguimiento', 'src/templates/core/chrome/menu.ts', (s) => s.replace('const entries = desktopNavEntries(source, promoTo);', "const entries = desktopNavEntries(source, promoTo).filter((e) => e.kind !== 'tracking');"), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CH-3 · el seguimiento pierde los correos', 'src/templates/core/chrome/menu.ts', (s) => s.replace('carriers: entry.item.carriers', 'carriers: []'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CH-4 · el menú del núcleo usa un hook', 'src/templates/core/chrome/menu.ts', (s) => `${s}\nexport const hk = () => useHeaderNav();\ndeclare function useHeaderNav(): unknown;\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['C14 · CH-4 · el menú del núcleo lleva el prefijo de una plantilla', 'src/templates/core/chrome/menu.ts', (s) => `${s}\nexport const cls = 'a2-nav';\n`, T('c3-aislamiento.test.mjs'), 'falla'],
  ['C14 · CF-1 · el pie agrega un medio de pago', 'src/templates/core/chrome/footer.ts', (s) => s.replace('    payments,\n', "    payments: [...payments, 'Visa'],\n").replace('    payments,\r\n', "    payments: [...payments, 'Visa'],\r\n"), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CF-1 · el adaptador usa medios fijos', 'src/templates/shared/useChrome.ts', (s) => s.replace('const payments = useStorePayments();', "const payments = ['Mercado Pago', 'Visa', 'Mastercard', 'Transferencia', 'Efectivo'];"), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CF-2 · el texto del pie llega recortado', 'src/templates/core/chrome/footer.ts', (s) => s.replace('config.footerText.trim() ? config.footerText : null', 'config.footerText.trim() ? config.footerText.trim() : null'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CF-2 · un texto en blanco se muestra', 'src/templates/core/chrome/footer.ts', (s) => s.replace('config.footerText.trim() ? config.footerText : null', 'config.footerText ? config.footerText : null'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CF-3 · «Powered by» aunque el comercio lo apagó', 'src/templates/core/chrome/footer.ts', (s) => s.replace('config.showPoweredBy === true ?', 'config.showPoweredBy !== null ?'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CF-3 · «Powered by» nunca', 'src/templates/core/chrome/footer.ts', (s) => s.replace('config.showPoweredBy === true ?', 'false ?'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CF-4 · el pie pierde políticas', 'src/templates/core/chrome/footer.ts', (s) => s.replace('policies: footerPolicyLinks(config),', 'policies: footerPolicyLinks(config).slice(0, 1),'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CF-4 · el pie pierde una red', 'src/templates/core/chrome/footer.ts', (s) => s.replace('    contact,\n', '    contact: contact.slice(1),\n').replace('    contact,\r\n', '    contact: contact.slice(1),\r\n'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CE-1 · el error le gana a «cargando»', 'src/templates/core/states/page.ts', (s) => s.replace('if (facts.loading) return', 'if (facts.loading && !facts.error) return'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CE-1 · lo inexistente se muestra como vacío', 'src/templates/core/states/page.ts', (s) => s.replace("if (facts.exists === false) return { status: 'missing' };", "if (facts.exists === false && facts.count !== 0) return { status: 'missing' };"), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CE-2 · el error llega sin el reintento de la página', 'src/templates/core/states/page.ts', (s) => s.replace('message: facts.error, retry }', 'message: facts.error, retry: () => {} }'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CE-3 · un error con la lista vacía se muestra como vacío', 'src/templates/core/states/page.ts', (s) => s.replace('if (facts.error) return', 'if (facts.error && facts.count !== 0) return'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CE · el estado del núcleo usa el navegador', 'src/templates/core/states/page.ts', (s) => `${s}\nexport const rl = () => window.location.reload();\n`, 'scripts/atelier2-guards.test.mjs', 'falla'],
  ['C14 · el adaptador del menú pierde las promociones', 'src/templates/shared/useChrome.ts', (s) => s.replace('menuData(useHeaderNav(), promoPath)', 'menuData({ ...useHeaderNav(), menuPromos: [] }, promoPath)'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · el adaptador arma otra dirección para las promociones', 'src/templates/shared/useChrome.ts', (s) => s.replace('menuData(useHeaderNav(), promoPath)', 'menuData(useHeaderNav(), (p) => `/promo/${p.id}`)'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · el adaptador del pie ignora el contacto de la tienda', 'src/templates/shared/useChrome.ts', (s) => s.replace('return footerData(config, payments, contact, privacy);', 'return footerData(config, payments, [], privacy);'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · el adaptador de estados nunca carga', 'src/templates/shared/usePageState.ts', (s) => s.replace('loading: isLoading,', 'loading: false,'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · el adaptador de estados cambia el reintento', 'src/templates/shared/usePageState.ts', (s) => s.replace('count, exists }, reload)', 'count, exists }, () => {})'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · un adaptador importa Supabase', 'src/templates/shared/useChrome.ts', (s) => `import { supabase } from '@/lib/supabase';\n${s}\nexport const sb = supabase;\n`, T('c3-aislamiento.test.mjs'), 'falla'],
  // A.9: Atelier 2 ya pinta el menú del núcleo; una v1 no puede.
  ['C14 · A.9 · una v1 empieza a usar el menú nuevo', 'src/templates/distrito/Distrito.tsx', (s) => `import { useMenu } from '../shared/useChrome';\n${s}\nexport const um = useMenu;\n`, T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · A.7a · se toca commerce.ts de las v1', 'src/templates/shared/commerce.ts', (s) => s.replace("if (m.kind === 'link') return", "if (m.kind === 'link' || m.kind === 'tracking') return"), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · control: un comentario en el núcleo del menú', 'src/templates/core/chrome/menu.ts', (s) => `${s}\n// vis03a control\n`, T('c14-chrome.test.mjs'), 'pasa'],
  // VIS-03.A.7b · host de recetas (C15), privacidad por el pie (C14 CF-5) y entrada de desarrollo.
  ['C14 · CF-5 · el núcleo del pie conoce el aviso de privacidad', 'src/templates/core/chrome/footer.ts', (s) => `${s}\nexport const ab = 'abrirPreferenciasPrivacidad';\n`, T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CF-5 · el núcleo envuelve la acción de privacidad', 'src/templates/core/chrome/footer.ts', (s) => s.replace('    privacy,\n', '    privacy: privacy ? { ...privacy } : null,\n').replace('    privacy,\r\n', '    privacy: privacy ? { ...privacy } : null,\r\n'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CF-5 · el adaptador del pie no pasa la privacidad', 'src/templates/shared/useChrome.ts', (s) => s.replace('footerData(config, payments, contact, privacy)', 'footerData(config, payments, contact)'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CF-5 · el enlace se ofrece aunque el host no tenga aviso', 'src/templates/shared/usePrivacy.ts', (s) => s.replace('useContext(PrivacyAvailableContext) ? PREFERENCES : null', 'PREFERENCES'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · CF-5 · el enlace dice otra cosa que el de Classic', 'src/templates/shared/usePrivacy.ts', (s) => s.replace("label: 'Preferencias de privacidad'", "label: 'Privacidad'"), T('c14-chrome.test.mjs'), 'falla'],
  // LEG B0 (15/12/2026): el host monta Clarity y su aviso por la capa común (<CapaPrivacidad />).
  ['C15 · CL-1 · Clarity sin aviso en el host', 'src/templates/host/RecipeApp.tsx', (s) => jsx(s, '<CapaPrivacidad />', '<ClarityLoader />'), T('c15-host.test.mjs'), 'falla'],
  ['P3.1 · Clarity sin aviso en el host', 'src/templates/host/RecipeApp.tsx', (s) => jsx(s, '<CapaPrivacidad />', '<ClarityLoader />'), T('privacidad.test.mjs'), 'falla'],
  ['C15 · CL-1 · aviso sin Clarity en el host', 'src/templates/host/RecipeApp.tsx', (s) => jsx(s, '<CapaPrivacidad />', '<AvisoPrivacidad />'), T('c15-host.test.mjs'), 'falla'],
  ['P3.1 · aviso sin Clarity en el host', 'src/templates/host/RecipeApp.tsx', (s) => jsx(s, '<CapaPrivacidad />', '<AvisoPrivacidad />'), T('privacidad.test.mjs'), 'falla'],
  ['C15 · CL-1 · el host le pone una condición a Clarity', 'src/templates/host/RecipeApp.tsx', (s) => jsx(s, '<CapaPrivacidad />', '{!devPreview && <CapaPrivacidad />}'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · CL-1 · Clarity montado dos veces', 'src/templates/host/RecipeApp.tsx', (s) => jsx(s, '<CapaPrivacidad />', '<CapaPrivacidad /><CapaPrivacidad />'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · CL-1 · el aviso queda fuera del router', 'src/templates/host/RecipeApp.tsx', (s) => jsx(s, '<CapaPrivacidad />', '').replace('</BrowserRouter>', '</BrowserRouter><CapaPrivacidad />'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · CL-1 · la capa deja de montar el cargador', 'src/components/legal/CapaPrivacidad.tsx', (s) => jsx(s, '<ClarityLoader />', ''), T('c15-host.test.mjs'), 'falla'],
  ['C15 · CL-2 · el host lee el consentimiento', 'src/templates/host/RecipeApp.tsx', (s) => `${s}\nexport const cs = () => localStorage.getItem('pc_consent');\n`, T('c15-host.test.mjs'), 'falla'],
  ['C15 · CL-2 · el host decide por la vista previa', 'src/templates/host/RecipeApp.tsx', (s) => `${s}\nexport const pv = (isPreviewMode: () => boolean) => isPreviewMode();\n`, T('c15-host.test.mjs'), 'falla'],
  ['C15 · CL-2 · el host consulta si Clarity está disponible', 'src/templates/host/RecipeApp.tsx', (s) => `import { useClarityDisponible } from '@/lib/clarity/useDisponible';\n${s}\nexport const ud = useClarityDisponible;\n`, T('c15-host.test.mjs'), 'falla'],
  ['P3.3 · el host consulta si Clarity está disponible', 'src/templates/host/RecipeApp.tsx', (s) => `import { useClarityDisponible } from '@/lib/clarity/useDisponible';\n${s}\nexport const ud = useClarityDisponible;\n`, T('privacidad.test.mjs'), 'falla'],
  ['P3.3 · el pie de una plantilla consulta si Clarity está disponible', 'src/templates/atelier2/Chrome.tsx', (s) => `import { useClarityDisponible } from '@/lib/clarity/useDisponible';\n${s}\nexport const ud = useClarityDisponible;\n`, T('privacidad.test.mjs'), 'falla'],
  ['P3.3 · el adaptador de privacidad consulta a Clarity', 'src/templates/shared/usePrivacy.ts', (s) => `import { useClarityDisponible } from '@/lib/clarity/useDisponible';\n${s}\nexport const ud = useClarityDisponible;\n`, T('privacidad.test.mjs'), 'falla'],
  ['C15 · PV-3 · la disponibilidad del aviso pasa a ser opcional', 'src/templates/host/RecipeApp.tsx', (s) => s.replace('privacyAvailable: boolean;', 'privacyAvailable?: boolean;'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PV-3 · el host ignora la disponibilidad que le entregan', 'src/templates/host/RecipeApp.tsx', (s) => s.replace('<PrivacyAvailableContext.Provider value={privacyAvailable}>', '<PrivacyAvailableContext.Provider value>'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PV-3 · la entrada dice siempre que hay aviso', 'dev/recipe/RecipeMount.tsx', (s) => s.replace('privacyAvailable={privacyAvailable}', 'privacyAvailable'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PV-3 · la entrada usa otra condición que el pie de Classic', 'dev/recipe/RecipeMount.tsx', (s) => s.replace('const privacyAvailable = useClarityDisponible();', 'const privacyAvailable = import.meta.env.DEV;'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PV-3 · el pie muestra el enlace aunque no haya aviso', 'src/templates/atelier2/Chrome.tsx', (s) => s.replace('{privacy && (', '{('), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PV-3 · el enlace del pie no abre nada', 'src/templates/atelier2/Chrome.tsx', (s) => s.replace('onClick={privacy.open}', 'onClick={() => {}}'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PV-3 · la receta dice «host» y el pie también lo ofrece', 'src/templates/atelier2/recipe.ts', (s) => s.replace("privacy: 'footer'", "privacy: 'host'"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · BA-1 · el host pierde el banner de vista previa', 'src/templates/host/RecipeApp.tsx', (s) => s.replace('      <PreviewBanner />', ''), T('c15-host.test.mjs'), 'falla'],
  ['C15 · BA-1 · una plantilla copia el banner', 'src/templates/atelier2/Chrome.tsx', (s) => `${s}\nexport const bn = 'Producto de ejemplo';\n`, T('c15-host.test.mjs'), 'falla'],
  ['C15 · HO-1 · el host pierde el proveedor de cupones', 'src/templates/host/RecipeApp.tsx', (s) => s.replace('<CouponProvider>', '<>').replace('</CouponProvider>', '</>'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · HO-1 · el host cambia el orden de los proveedores', 'src/templates/host/RecipeApp.tsx', (s) => s.replace('<PromotionsProvider>', '<XX>').replace('<CategoryTiersProvider>', '<PromotionsProvider>').replace('<XX>', '<CategoryTiersProvider>').replace('</CategoryTiersProvider>', '</XX>').replace('</PromotionsProvider>', '</CategoryTiersProvider>').replace('</XX>', '</PromotionsProvider>'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · HO-2 · el host pierde la ruta del carrito', 'src/templates/host/RecipeApp.tsx', (s) => s.replace('<Route path="/carrito" element={<Cart />} />', ''), T('c15-host.test.mjs'), 'falla'],
  ['C15 · HO-2 · el checkout deja de ser el de Classic', 'src/templates/host/RecipeApp.tsx', (s) => s.replace('<Route path="/checkout" element={<ClassicSurface pay><ClassicCheckout /></ClassicSurface>} />', '<Route path="/checkout" element={<Cart />} />'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · HO-2 · la ficha mayorista deja de ser la de Classic', 'src/templates/host/RecipeApp.tsx', (s) => s.replace("const isWholesale = useStoreType() === 'wholesale';", 'const isWholesale = false;'), T('c15-host.test.mjs'), 'falla'],
  ['C3.2 · el host usa el carrito por su cuenta', 'src/templates/host/RecipeApp.tsx', (s) => `${s}\nexport function Z() { return useCart(); }\ndeclare function useCart(): unknown;\n`, T('c3-aislamiento.test.mjs'), 'falla'],
  ['C5 · el host dispara un evento', 'src/templates/host/RecipeApp.tsx', (s) => `${s}\nexport const w = () => fbq('track', 'Lead');\ndeclare function fbq(...a: unknown[]): void;\n`, T('c5-eventos.test.mjs'), 'falla'],
  ['C5 · el host monta la analítica dos veces', 'src/templates/host/RecipeApp.tsx', (s) => s.replace('<StorefrontAnalytics />', '<StorefrontAnalytics /><StorefrontAnalytics />'), T('c5-eventos.test.mjs'), 'falla'],
  ['C15 · FU-1 · la receta no declara los orígenes a preconectar', 'src/templates/atelier2/recipe.ts', (s) => s.replace("preconnect: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'],", 'preconnect: [],'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · FU-1 · falta el origen de los archivos de fuente', 'src/templates/atelier2/recipe.ts', (s) => s.replace(", 'https://fonts.gstatic.com'],", '],'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · FU-1 · la receta trae otra hoja que la del kit', 'src/templates/atelier2/recipe.ts', (s) => s.replace('href: atelier2Kit.fontsHref,', "href: 'https://fonts.googleapis.com/css2?family=Inter&display=swap',"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · FU-2 · un origen ya presente se repite', 'src/templates/host/useRecipeFonts.ts', (s) => s.replace('if (already) continue;', ''), T('c15-host.test.mjs'), 'falla'],
  ['C15 · FU-2 · los archivos de fuente se preconectan sin crossorigin', 'src/templates/host/useRecipeFonts.ts', (s) => s.replace("if (!sameOrigin(origin, href)) link.crossOrigin = 'anonymous';", ''), T('c15-host.test.mjs'), 'falla'],
  ['C15 · FU-2 · las fuentes quedan en el documento al desmontar', 'src/templates/host/useRecipeFonts.ts', (s) => s.replace('for (const link of added) link.remove();', ''), T('c15-host.test.mjs'), 'falla'],
  ['C15 · FU-2 · el host toca las fuentes de Classic', 'src/templates/host/useRecipeFonts.ts', (s) => `${s}\nexport const ff = () => document.documentElement.style.setProperty('--font-body', 'x');\n`, T('c15-host.test.mjs'), 'falla'],
  ['C15 · PP-1 · el host no retiene aunque la receta lo pida', 'src/templates/host/RecipeApp.tsx', (s) => s.replace("const retained = recipe.paint === 'retenido';", 'const retained = false;'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PP-1 · la ruta no sigue retenida mientras baja la página', 'src/templates/host/RecipeApp.tsx', (s) => s.replace("useFirstPaintGate('route-chunk', true);", ''), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PP-1 · la receta dice «directo» y sus páginas anotan bloques', 'src/templates/atelier2/recipe.ts', (s) => s.replace("paint: 'retenido'", "paint: 'directo'"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-1 · la tienda importa el host de recetas', 'src/templates/shared/PreviewSwitcher.tsx', (s) => `import { RecipeApp } from '../host/RecipeApp';\n${s}\nexport const ra = RecipeApp;\n`, T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-1 · la configuración de recetas reescribe código', 'vite.recipe.config.ts', (s) => s.replace('resolveId', 'transform(code: string) { return code; },\n    resolveId'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-1 · el build de producción conoce la entrada', 'package.json', (s) => s.replace('"build": "', '"build": "vite build --config vite.recipe.config.ts && '), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-2 · la guarda de escrituras deja de ser el primer import', 'dev/recipe/RecipeDevApp.tsx', (s) => s.replace("import './guard';", '').replace("import { PaginaEnConstruccion } from '@/pages/PaginaEnConstruccion';", "import { PaginaEnConstruccion } from '@/pages/PaginaEnConstruccion';\nimport './guard';"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-2 · la guarda depende de una condición', 'dev/recipe/guard.ts', (s) => s.replace("if (typeof window !== 'undefined' && !devTemplate) {", "if (typeof window !== 'undefined' && !devTemplate && import.meta.env.PROD) {"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-2 · la consulta de Clarity pasa sin la marca del arnés', 'dev/recipe/guard.ts', (s) => s.replace('if (arnesPruebaClarity()) {', 'if (true) {'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-2 · la salvedad deja pasar cualquier RPC', 'dev/recipe/guard.ts', (s) => s.replace('clarity_config_tienda(', '[a-z_]+('), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-2 · la salvedad deja pasar cualquier método', 'dev/recipe/guard.ts', (s) => s.replace("method.toUpperCase() === 'POST' && CLARITY_CONFIG.test(url)", 'CLARITY_CONFIG.test(url)'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-2 · la entrada reemplaza la guarda compartida por una propia', 'dev/recipe/guard.ts', (s) => s.replace("installWriteGuard(recipeBlockedRequests, '[recetas]');", ''), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-2 · el montaje como tienda activada se puede pedir por URL', 'dev/recipe/RecipeMount.tsx', (s) => s.replace('devPreview={!comoTiendaActivada()}', "devPreview={!comoTiendaActivada() && !new URLSearchParams(window.location.search).has('activada')}"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-2 · la entrada siempre monta la analítica', 'dev/recipe/RecipeMount.tsx', (s) => s.replace('devPreview={!comoTiendaActivada()}', 'devPreview={false}'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-3 · la entrada saltea la pantalla del código mayorista', 'dev/recipe/RecipeDevApp.tsx', (s) => s.replace("  if (status === 'needs-password') return <WholesalePasswordGate />;", ''), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-5 · la salvedad de Clarity se puede pedir con una cookie', 'dev/recipe/guard.ts', (s) => s.replace('__pcRecipeArnes?.clarity === true;', "__pcRecipeArnes?.clarity === true || document.cookie.includes('arnes');"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-5 · la salvedad de Clarity se puede pedir por variable de entorno', 'dev/recipe/guard.ts', (s) => s.replace('if (arnesPruebaClarity()) {', "if (arnesPruebaClarity() || import.meta.env.VITE_RECIPE_CLARITY === '1') {"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-5 · la salvedad de Clarity se consulta en cada pedido (marca tardía)', 'dev/recipe/guard.ts', (s) => s.replace('if (arnesPruebaClarity()) {', 'if (direct) {').replace("method.toUpperCase() === 'POST' && CLARITY_CONFIG", "arnesPruebaClarity() && method.toUpperCase() === 'POST' && CLARITY_CONFIG"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-5 · la marca del arnés vale con cualquier valor', 'dev/recipe/guard.ts', (s) => s.replace('__pcRecipeArnes?.clarity === true;', '!!w().__pcRecipeArnes?.clarity;').replace('function arnesPruebaClarity', 'const w = () => window as Window & { __pcRecipeArnes?: { clarity?: unknown } };\nfunction arnesPruebaClarity'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-5 · código de la tienda nombra la marca del arnés', 'src/lib/devTemplate.ts', (s) => `${s}\nexport const arnes = () => (window as unknown as Record<string, unknown>).__pcRecipeArnes;\n`, T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-5 · la configuración de recetas define la marca', 'vite.recipe.config.ts', (s) => s.replace('plugins: [recipeEntry()],', "plugins: [recipeEntry()],\n    define: { 'window.__pcRecipeArnes': '({ clarity: true })' },"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-5 · un script compila la entrada de recetas', 'package.json', (s) => s.replace('"dev:recipe": "vite --config vite.recipe.config.ts",', '"dev:recipe": "vite --config vite.recipe.config.ts",\n    "build:recipe": "vite build --config vite.recipe.config.ts",'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-5 · la guarda compartida suma la lectura de Clarity', 'src/lib/writeGuard.ts', (s) => `${s}\n// clarity_config_tienda\n`, T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-4 · la entrada importa el montaje de forma directa (estilos antes que los de Classic)', 'dev/recipe/RecipeDevApp.tsx', (s) => s.replace("const RecipeMount = lazy(() => import('./RecipeMount'));", "import RecipeMount from './RecipeMount';"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-4 · la entrada importa el host de forma directa', 'dev/recipe/RecipeDevApp.tsx', (s) => s.replace("import { Suspense, lazy } from 'react';", "import { Suspense, lazy } from 'react';\nimport { RecipeApp } from '@/templates/host/RecipeApp';\nexport const ra = RecipeApp;"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-4 · la entrada importa estilos de una plantilla', 'dev/recipe/RecipeDevApp.tsx', (s) => s.replace("import { Suspense, lazy } from 'react';", "import { Suspense, lazy } from 'react';\nimport '@/templates/shared/shared.css';"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-4 · el montaje trae la receta de forma directa (sus estilos antes que los compartidos)', 'dev/recipe/RecipeMount.tsx', (s) => s.replace("import { RecipeApp } from '@/templates/host/RecipeApp';", "import { atelier2Recipe } from '@/templates/atelier2/recipe';\nimport { RecipeApp } from '@/templates/host/RecipeApp';\nexport const directa = atelier2Recipe;"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-4 · el catálogo de prueba importa la receta de forma directa', 'dev/recipe/devCatalog.ts', (s) => s.replace("import type { RecipeLoaders } from '@/templates/registry/recipes';", "import type { RecipeLoaders } from '@/templates/registry/recipes';\nimport { atelier2Recipe } from '@/templates/atelier2/recipe';").replace("atelier2: () => import('@/templates/atelier2/recipe').then((m) => m.atelier2Recipe),", 'atelier2: async () => atelier2Recipe,'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · EN-4 · el montaje no espera la receta', 'dev/recipe/RecipeMount.tsx', (s) => s.replace('const recipe = use(recipePromise);', 'const recipe = use(recipePromise.then((r) => r));'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · el host nombra una plantilla', 'src/templates/host/RecipeApp.tsx', (s) => `${s}\nexport const kt = 'a2-ft';\n`, T('c15-host.test.mjs'), 'falla'],
  ['C2 · el host pierde el banner y el manifiesto no se entera', 'src/templates/host/RecipeApp.tsx', (s) => s.replaceAll('PreviewBanner', 'PreviewBann3r'), T('c2-paridad.test.mjs'), 'falla'],
  // STOREFRONT-PERF-01 (16/12/2026): las excepciones de EN-1/EN-5 son sólo sus bloques exactos.
  ['C15 · PERF-01 · index.html cambia fuera del bloque (otro preconnect)', 'index.html', (s) => s.replace('<link rel="icon" href="/favicon.ico" id="favicon" />', '<link rel="icon" href="/favicon.ico" id="favicon" />\n    <link rel="preconnect" href="https://otro.example" />'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · index.html cambia dentro del bloque (otro origen)', 'index.html', (s) => s.replace('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />', '<link rel="preconnect" href="https://otro.example" crossorigin />'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · index.html con el marcador del script dos veces', 'index.html', (s) => s.replace('    <!-- arranque -->', '    <!-- arranque -->\n    <!-- arranque -->'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · vite.config cambia fuera de los bloques', 'vite.config.ts', (s) => s.replace('port: 3000,', 'port: 3001,'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · el plugin empaqueta la entrada de recetas', 'vite.config.ts', (s) => s.replace("entryPoints: [path.resolve(__dirname, 'src/arranque.ts')],", "entryPoints: [path.resolve(__dirname, 'src/arranque.ts'), path.resolve(__dirname, 'dev/recipe/guard.ts')],"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · el plugin expone otra variable al HTML', 'vite.config.ts', (s) => s.replace("'VITE_DEV_DOMAIN'].map(", "'VITE_DEV_DOMAIN', 'VITE_PREVIEW_PARENT_ORIGINS'].map("), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · el plugin lee el entorno por su cuenta', 'vite.config.ts', (s) => s.replace('env = config.env;', 'env = { ...config.env, ...process.env } as Record<string, string>;'), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · manualChunks manda otro paquete a vendors', 'vite.config.ts', (s) => s.replace("if (/node_modules[\\\\/]lucide-react[\\\\/]/.test(id)) return 'icons';", "if (/node_modules[\\\\/]lucide-react[\\\\/]/.test(id)) return 'icons';\n          if (/node_modules[\\\\/]zod[\\\\/]/.test(id)) return 'react-vendor';"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · App precarga además el checkout', 'src/App.tsx', (s) => s.replace("    : pathname.startsWith('/categoria/') ? cargarCategory\n", "    : pathname.startsWith('/categoria/') ? cargarCategory\n    : pathname === '/checkout' ? cargarHome\n").replace("    : pathname.startsWith('/categoria/') ? cargarCategory\r\n", "    : pathname.startsWith('/categoria/') ? cargarCategory\r\n    : pathname === '/checkout' ? cargarHome\r\n"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · App cambia fuera de los bloques (carrito)', 'src/App.tsx', (s) => s.replace("const Cart = lazy(() => import('@/pages/Cart').then((m) => ({ default: m.Cart })));", "const Cart = lazy(() => import('@/pages/Cart').then((m) => ({ default: m.Cart, extra: 1 })));"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · el bloque de App aparece dos veces', 'src/App.tsx', (s) => s.replace("if (typeof window !== 'undefined') precargarPaginaDeEntrada(window.location.pathname);", "if (typeof window !== 'undefined') precargarPaginaDeEntrada(window.location.pathname);\nif (typeof window !== 'undefined') precargarPaginaDeEntrada(window.location.pathname);"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · el script en línea hace otra cosa', 'src/arranque.ts', (s) => `${s}\nfetch('/x');\n`, T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · el script en línea importa la entrada de recetas', 'src/arranque.ts', (s) => s.replace("import { iniciarTiendaTemprana } from './lib/tiendaTemprana';", "import { iniciarTiendaTemprana } from './lib/tiendaTemprana';\nimport '../dev/recipe/guard';"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · el pedido temprano importa otro módulo', 'src/lib/tiendaTemprana.ts', (s) => s.replace("import { resolveTenant } from './tenant';", "import { resolveTenant } from './tenant';\nimport './supabase';"), T('c15-host.test.mjs'), 'falla'],
  ['C15 · PERF-01 · control: un comentario en el pedido temprano (lo fija template-fin0, no C15)', 'src/lib/tiendaTemprana.ts', (s) => `${s}\n// vis03a control\n`, T('c15-host.test.mjs'), 'pasa'],
  ['C15 · control: un comentario en el host', 'src/templates/host/RecipeApp.tsx', (s) => `${s}\n// vis03a control\n`, T('c15-host.test.mjs'), 'pasa'],
  ['C15 · control: un comentario en la entrada', 'dev/recipe/RecipeDevApp.tsx', (s) => `${s}\n// vis03a control\n`, T('c15-host.test.mjs'), 'pasa'],
  // D-A7-4 · «dato listo, falta pintar» en la matriz de paridad.
  // A.9: los datos del pie ya se pintan; si el núcleo o el adaptador los pierden, C14 lo ve.
  ['C14 · A.9 · el núcleo deja de entregar «Powered by»', 'src/templates/core/chrome/footer.ts', (s) => s.replace('config.showPoweredBy === true ?', 'false ?'), T('c14-chrome.test.mjs'), 'falla'],
  ['C14 · A.9 · el adaptador deja de leer los medios de Classic', 'src/templates/shared/useChrome.ts', (s) => s.replace('const payments = useStorePayments();', 'const payments: string[] = [];'), T('c14-chrome.test.mjs'), 'falla'],
  ['C2 · A.9 · el pie deja de pintar «Powered by» y el manifiesto no se entera', 'src/templates/atelier2/Chrome.tsx', (s) => s.replaceAll('footer.poweredBy', 'null'), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · dato-listo · se declara sin la evidencia del dato', 'scripts/vis03a/paridad.json', (s) => s.replace(/("id": "P21\.powered-by"[\s\S]*?"estado": )"cumple"/, '$1"dato-listo"'), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · se da por cumplida una función que el kit no pinta', 'scripts/vis03a/paridad.json', (s) => s.replace(/("id": "P18\.outfits"[\s\S]*?"estado": )"capacidad-no"([\s\S]*?"espera": )false/, '$1"cumple"$2true'), T('c2-paridad.test.mjs'), 'falla'],
  ['C2 · dato-listo · control: un comentario en el pie del núcleo', 'src/templates/core/chrome/footer.ts', (s) => `${s}\n// vis03a control\n`, T('c2-paridad.test.mjs'), 'pasa'],
  // ── A.8 · C16 · Registro de plantillas ───────────────────────────────────────
  // RG-1 · validez de cada entrada.
  ['C16 · RG-1 · el validador acepta una capacidad inventada', CATALOG, (s) => s.replace("out.push(...listErrors('capabilities', raw.capabilities, TEMPLATE_CAPABILITIES, 0));", ''), C16, 'falla'],
  ['C16 · RG-1 · una sección propia puede pisar una de la tienda', CATALOG, (s) => s.replace('if (oneOf(STORE_SECTIONS, item.key)) out.push(', 'if (false) out.push('), C16, 'falla'],
  ['C16 · RG-1 · dos secciones propias con la misma clave', CATALOG, (s) => s.replace('if (keys.has(item.key)) out.push(', 'if (false) out.push('), C16, 'falla'],
  ['C16 · RG-1 · la lista de secciones de la tienda se aparta de lib/homeOrder', CATALOG, (s) => s.replace(/  'social_proof',\r?\n/, ''), C16, 'falla'],
  ['C16 · RG-1 · la búsqueda deja de mirar la versión', CATALOG, (s) => s.replace('e.id === ref.id && e.version === ref.version && isValidCatalogEntry(e)', 'e.id === ref.id && isValidCatalogEntry(e)'), C16, 'falla'],
  ['C16 · RG-1 · mayorista sin la capacidad', CATALOG, (s) => s.replace('if (wholesale !== mayorista) out.push(', 'if (false) out.push('), C16, 'falla'],
  ['C16 · RG-1 · la misma versión dos veces', CATALOG, (s) => s.replace('if (seen.has(name)) out.push(', 'if (false) out.push('), C16, 'falla'],
  // RG-2 · sin campos de diseño.
  ['C16 · RG-2 · el validador deja pasar claves de más', CATALOG, (s) => s.replace('for (const k of got) if (!expected.includes(k)) out.push(', 'for (const k of got) if (false) out.push('), C16, 'falla'],
  ['C16 · RG-2 · la entrada gana un campo de diseño en el tipo', CATALOG, (s) => s.replace('  capabilities: readonly TemplateCapability[];', '  capabilities: readonly TemplateCapability[];\n  layout?: string;'), C16, 'falla'],
  ['C16 · RG-2 · la entrada gana un campo de diseño en el validador', CATALOG, (s) => s.replace("const ENTRY_KEYS = ['capabilities',", "const ENTRY_KEYS = ['layout', 'capabilities',"), C16, 'falla'],
  ['C16 · RG-2 · una sección gana un campo de diseño', CATALOG, (s) => s.replace("const SECTION_KEYS = ['key', 'label'];", "const SECTION_KEYS = ['columns', 'key', 'label'];"), C16, 'falla'],
  // RG-3 · vacío en A.8 y registro de las v1 intacto.
  ['C16 · RG-3 · se registra una plantilla en el catálogo de la tienda', CATALOG, (s) => s.replace('export const TEMPLATE_CATALOG: readonly TemplateCatalogEntry[] = [', "export const TEMPLATE_CATALOG: readonly TemplateCatalogEntry[] = [{ id: 'atelier-dos', version: 1, status: 'piloto', stores: ['retail'], capabilities: [], sections: { exclusive: [], optional: [], shared: ['hero'] }, identity: { name: 'A', description: 'B', family: 'C', thumb: { paper: '#ffffff', ink: '#111111', accent: '#111111', line: '#dddddd', face: 'sans', dark: false } }, recipe: 'atelier2' },"), C16, 'falla'],
  ['C16 · RG-3 · se registra una receta en la tabla de la tienda', RECIPES, (s) => s.replace('export const RECIPE_LOADERS: RecipeLoaders = {', "export const RECIPE_LOADERS: RecipeLoaders = { atelier2: () => import('../atelier2/recipe').then((m) => m.atelier2Recipe),"), C16, 'falla'],
  ['C16 · RG-3 · aparece una huella en el lock del catálogo', 'scripts/template-catalog.lock.json', (s) => s.replace('"versions": {', '"versions": { "atelier-dos@1": "00",'), C16, 'falla'],
  ['C16 · RG-3 · cambia el registro de las v1', 'src/lib/storeTemplates.ts', (s) => `${s}\n// vis03a\n`, C16, 'falla'],
  ['C16 · RG-3 · cambia la decisión de las v1', 'src/lib/templateApp.ts', (s) => `${s}\n// vis03a\n`, C16, 'falla'],
  ['C16 · RG-3 · el host de recetas se conecta al registro', 'src/templates/host/RecipeApp.tsx', (s) => `${s}\n// vis03a\n`, C16, 'falla'],
  // RG-4 · versión publicada inmutable.
  ['C16 · RG-4 · el estado entra a la huella', CATALOG, (s) => s.replace('    id: entry.id,', '    id: entry.id,\n    status: entry.status,'), C16, 'falla'],
  ['C16 · RG-4 · la receta sale de la huella', CATALOG, (s) => s.replace('    recipe: entry.recipe,', ''), C16, 'falla'],
  ['C16 · RG-4 · las capacidades salen de la huella', CATALOG, (s) => s.replace('    capabilities: [...entry.capabilities].sort(),', ''), C16, 'falla'],
  ['C16 · RG-4 · el orden de una lista cambia la huella', CATALOG, (s) => s.replace('shared: [...entry.sections.shared].sort(),', 'shared: [...entry.sections.shared],'), C16, 'falla'],
  ['C16 · RG-4 · el valor inicial de una opcional sale de la huella', CATALOG, (s) => s.replace('.map((s) => ({ key: s.key, default: s.default })),', '.map((s) => ({ key: s.key })),'), C16, 'falla'],
  // RG-5 · capacidades ↔ matriz de paridad.
  ['C16 · RG-5 · se inventa una capacidad', CATALOG, (s) => s.replace(/  'mayorista',(\r?\n)\] as const;/, "  'mayorista',$1  'resenas',$1] as const;"), C16, 'falla'],
  ['C16 · RG-5 · se quita una capacidad de la lista', CATALOG, (s) => s.replace(/  'probador',\r?\n/, ''), C16, 'falla'],
  ['C16 · RG-5 · la matriz deja de tener una capacidad', 'scripts/vis03a/paridad.json', (s) => s.replace(/("id": "P17\.reels"[\s\S]*?"cat": )"C"/, '$1"L"'), C16, 'falla'],
  ['C16 · RG-5 · la entrada de prueba declara algo que Atelier 2 no cumple', DEV_CATALOG, (s) => s.replace("capabilities: ['clarity', ", "capabilities: ['trust-badges', 'clarity', "), C16, 'falla'],
  ['C16 · RG-5 · la entrada de prueba calla algo que Atelier 2 cumple', DEV_CATALOG, (s) => s.replace("'probador', 'reels'],", "'probador'],"), C16, 'falla'],
  // RG-6 · compatibilidad calculada.
  ['C16 · RG-6 · la tienda usa algo no declarado y se monta igual', GATE, (s) => s.replace("if (missing.length) return { mount: false, block: 'capacidad', missing };", ''), C16, 'falla'],
  ['C16 · RG-6 · lo que no se leyó cuenta como no usado', GATE, (s) => s.replace("return v === 'usa' || v === 'no-usa' || v === 'leyendo' ? v : 'sin-verificar';", "return v === 'usa' || v === 'no-usa' || v === 'leyendo' ? v : 'no-usa';"), C16, 'falla'],
  ['C16 · RG-6 · no mira el tipo de tienda', GATE, (s) => s.replace('if (!(entry.stores as readonly string[]).includes(String(usage.storeType))) return', 'if (false) return'), C16, 'falla'],
  ['C16 · RG-6 · monta mientras todavía se está leyendo', GATE, (s) => s.replace("if (undeclared.some((c) => state(c) === 'leyendo')) return { mount: false, block: 'verificando', missing: [] };", ''), C16, 'falla'],
  ['C16 · RG-6 · monta con una lectura fallida', GATE, (s) => s.replace("if (undeclared.some((c) => state(c) === 'sin-verificar')) return { mount: false, block: 'sin-verificar', missing: [] };", ''), C16, 'falla'],
  ['C16 · RG-6 · exige leer también lo que la plantilla declara', GATE, (s) => s.replace('const undeclared = TEMPLATE_CAPABILITIES.filter((c) => !entry.capabilities.includes(c));', 'const undeclared = [...TEMPLATE_CAPABILITIES];'), C16, 'falla'],
  ['C16 · RG-6 · acepta una entrada inválida', GATE, (s) => s.replace("if (!isValidCatalogEntry(entry)) return { mount: false, block: 'entrada-invalida', missing: [] };", ''), C16, 'falla'],
  ['C16 · RG-6 · outfits con otro criterio que lib/templateApp (superficie del inicio)', GATE, (s) => s.replace('sections: { outfits: i.outfitsSection !== false },', 'sections: { outfits: i.outfitsSection === true },'), C16, 'falla'],
  ['C16 · RG-6 · outfits con otro criterio que lib/templateApp (lectura pendiente)', GATE, (s) => s.replace("if (i.outfits === 'sin-leer' || i.outfits === 'leyendo') return 'leyendo';", "if (i.outfits === 'leyendo') return 'leyendo';"), C16, 'falla'],
  ['C16 · RG-6 · un tipo de tienda desconocido cuenta como minorista', GATE, (s) => s.replace("return storeType === 'retail' ? 'no-usa' : storeType === 'wholesale' ? 'usa' : 'sin-verificar';", "return storeType === 'wholesale' ? 'usa' : 'no-usa';").replace('if (!(entry.stores as readonly string[]).includes(String(usage.storeType))) return', "if (usage.storeType === 'wholesale' && !(entry.stores as readonly string[]).includes('wholesale')) return"), C16, 'falla'],
  ['C16 · RG-6 · control: un comentario en la compatibilidad', GATE, (s) => `${s}\n// vis03a control\n`, C16, 'pasa'],
  // RG-7 · aislamiento.
  ['C16 · RG-7 · Classic importa el catálogo', 'src/components/Footer.tsx', (s) => `import { TEMPLATE_CATALOG } from '@/templates/registry/catalog';\n${s}\nexport const rg = TEMPLATE_CATALOG;\n`, C16, 'falla'],
  ['C16 · RG-7 · el núcleo importa el registro', 'src/templates/core/palette/colors.ts', (s) => `import '../../registry/catalog';\n${s}`, C16, 'falla'],
  ['C16 · RG-7 · un kit importa el registro', 'src/templates/atelier2/facts.ts', (s) => `import { TEMPLATE_CATALOG } from '../registry/catalog';\n${s}\nexport const rg = TEMPLATE_CATALOG;\n`, C16, 'falla'],
  ['C16 · RG-7 · el catálogo importa algo', CATALOG, (s) => `import type { Recipe } from '../shared/recipe';\n${s}\nexport type Rx = Recipe;\n`, C16, 'falla'],
  ['C16 · RG-7 · la tabla importa una receta de forma directa', RECIPES, (s) => `import { atelier2Recipe } from '../atelier2/recipe';\n${s}\nexport const directa = atelier2Recipe;\n`, C16, 'falla'],
  ['C16 · RG-7 · la compatibilidad usa React', GATE, (s) => `import { useMemo } from 'react';\n${s}\nexport const um = useMemo;\n`, C16, 'falla'],
  ['C16 · RG-7 · el registro gana un archivo de estilos', CATALOG, (s) => `import './registry.css';\n${s}`, C16, 'falla'],
  // RG-8 · entrada ↔ receta.
  ['C16 · RG-8 · la receta de prueba queda con otro nombre', DEV_CATALOG, (s) => s.replace('atelier2: () => import(', 'atelierdos: () => import('), C16, 'falla'],
  ['C16 · RG-8 · la entrada de prueba apunta a otra receta', DEV_CATALOG, (s) => s.replace("recipe: 'atelier2',", "recipe: 'atelier',"), C16, 'falla'],
  ['C16 · RG-8 · el nombre no coincide con la carpeta que baja', DEV_CATALOG, (s) => s.replace("import('@/templates/atelier2/recipe').then((m) => m.atelier2Recipe)", "import('@/templates/atelier2/recipe' as string).then((m) => m.atelier2Recipe)"), C16, 'falla'],
  ['C16 · RG-8 · un nombre heredado de Object resuelve como receta', RECIPES, (s) => s.replace('if (!entry || !Object.prototype.hasOwnProperty.call(loaders, entry.recipe)) return null;', 'if (!entry) return null;'), C16, 'falla'],
  ['C16 · RG-8 · resuelve sin mirar el catálogo', RECIPES, (s) => s.replace('const entry = findCatalogEntry(ref, catalog);', 'const entry = catalog[0] ?? null;'), C16, 'falla'],
  // RG-9 · secciones declaradas = secciones de la receta.
  ['C16 · RG-9 · la receta se monta aunque no coincida', RECIPES, (s) => s.replace('if (diff.length) throw new Error(', 'if (false) throw new Error('), C16, 'falla'],
  ['C16 · RG-9 · no compara las secciones opcionales', RECIPES, (s) => s.replace('if (keys(declared.optional) !== keys(recipe.sections.optional)) out.push(', 'if (false) out.push('), C16, 'falla'],
  ['C16 · RG-9 · no compara las secciones exclusivas', RECIPES, (s) => s.replace('if (keys(declared.exclusive) !== keys(recipe.sections.exclusive)) out.push(', 'if (false) out.push('), C16, 'falla'],
  ['C16 · RG-9 · Atelier 2 ofrece una sección que el catálogo no declara', 'src/templates/atelier2/recipe.ts', (s) => s.replace('sections: { exclusive: [], optional: [] },', "sections: { exclusive: ['lookbook'], optional: [] },"), C16, 'falla'],
  ['C16 · RG-9 · la entrada de prueba declara una sección que Atelier 2 no ofrece', DEV_CATALOG, (s) => s.replace('      optional: [],', "      optional: [{ key: 'manifiesto', label: 'Manifiesto', default: true }],"), C16, 'falla'],
  ['C16 · RG-9 · la entrada de prueba dice pintar outfits', DEV_CATALOG, (s) => s.replace("shared: ['hero', ", "shared: ['outfits', 'hero', "), C16, 'falla'],
  ['C16 · RG-9 · las secciones de la receta pasan a ser optativas', 'src/templates/shared/recipe.ts', (s) => s.replace('  sections: { exclusive: readonly string[]; optional: readonly string[] };', '  sections?: { exclusive: readonly string[]; optional: readonly string[] };'), C16, 'falla'],
  // RG-10 · espejo.
  ['C16 · RG-10 · el catálogo usa TypeScript que hay que compilar', CATALOG, (s) => `${s}\nexport enum Rara { A }\n`, C16, 'falla'],
  ['C16 · RG-10 · el chequeo de espejo mira otro archivo', 'scripts/check-template-catalog-mirror.mjs', (s) => s.replace("'components/catalog/editor/templateCatalog.ts'", "'components/catalog/editor/storeTemplates.ts'"), C16, 'falla'],
  // RG-11 · estados.
  ['C16 · RG-11 · una retirada se puede elegir', CATALOG, (s) => s.replace("if (entry.status === 'piloto') return viewer.esPiloto === true;", "if (entry.status === 'piloto') return viewer.esPiloto === true;\n  if (entry.status === 'retirada') return true;"), C16, 'falla'],
  ['C16 · RG-11 · una piloto se ofrece a todos', CATALOG, (s) => s.replace("return isValidCatalogEntry(entry) && entry.status === 'disponible';", "return isValidCatalogEntry(entry) && entry.status !== 'retirada';"), C16, 'falla'],
  ['C16 · RG-11 · cualquier empresa elige una piloto', CATALOG, (s) => s.replace("if (entry.status === 'piloto') return viewer.esPiloto === true;", "if (entry.status === 'piloto') return true;"), C16, 'falla'],
  ['C16 · RG-11 · quien tiene una retirada deja de verla', CATALOG, (s) => s.replace("if (sameRef(viewer.actual, entry)) return 'en-uso';", ''), C16, 'falla'],
  ['C16 · RG-11 · tener otra versión cuenta como en uso', CATALOG, (s) => s.replace('!!a && a.id === e.id && a.version === e.version;', '!!a && a.id === e.id;'), C16, 'falla'],
  ['C16 · RG-11 · una entrada inválida se ofrece', CATALOG, (s) => s.replace("return isValidCatalogEntry(entry) && entry.status === 'disponible';", "return entry.status === 'disponible';"), C16, 'falla'],
  ['C16 · RG-11 · la entrada de prueba pasa a disponible', DEV_CATALOG, (s) => s.replace("status: 'piloto',", "status: 'disponible',"), C16, 'falla'],
  // RG-12 · sin escrituras ni servidor.
  ['C16 · RG-12 · el registro llama al servidor', GATE, (s) => `${s}\nexport const srv = (c: { rpc: (n: string) => unknown }) => c.rpc('storefront_template_apply');\n`, C16, 'falla'],
  ['C16 · RG-12 · el montaje de desarrollo guarda la plantilla', 'dev/recipe/RecipeMount.tsx', (s) => `${s}\nexport const g = () => localStorage.setItem('tpl', '1');\n`, C16, 'falla'],
  ['C16 · RG-12 · la tabla de recetas pide algo por red', RECIPES, (s) => `${s}\nexport const red = () => fetch('/x');\n`, C16, 'falla'],
  ['C16 · RG-12 · la entrada deja de instalar la guarda primero', 'dev/recipe/RecipeDevApp.tsx', (s) => s.replace("import './guard';", '').replace("import { Suspense, lazy } from 'react';", "import { Suspense, lazy } from 'react';\nimport './guard';"), C16, 'falla'],
  // RG-13 · borradores fuera de src/.
  ['C16 · RG-13 · la entrada de prueba aparece en la tienda', 'src/templates/shared/recipe.ts', (s) => `${s}\nexport const borrador = 'atelier-2';\n`, C16, 'falla'],
  ['C16 · RG-13 · la tienda nombra el catálogo de prueba', 'src/templates/atelier2/recipe.ts', (s) => `${s}\n// usar con DEV_CATALOG\n`, C16, 'falla'],
  ['C16 · RG-13 · el montaje saltea el registro', 'dev/recipe/RecipeMount.tsx', (s) => s.replace('const registered = resolveRecipe(DEV_RECIPE_REF, DEV_CATALOG, DEV_RECIPE_LOADERS);', 'const registered = { load: DEV_RECIPE_LOADERS.atelier2 };'), C16, 'falla'],
  ['C16 · RG-13 · otra plantilla entra al catálogo de prueba', DEV_CATALOG, (s) => s.replace("    recipe: 'atelier2',\n  },", "    recipe: 'atelier2',\n  },\n  { id: 'mostrador', version: 1, status: 'piloto', stores: ['retail'], capabilities: [], sections: { exclusive: [], optional: [], shared: [] }, identity: { name: 'M', description: 'M', family: 'M', thumb: { paper: '#ffffff', ink: '#111111', accent: '#111111', line: '#dddddd', face: 'sans', dark: false } }, recipe: 'atelier2' },").replace("    recipe: 'atelier2',\r\n  },", "    recipe: 'atelier2',\r\n  },\r\n  { id: 'mostrador', version: 1, status: 'piloto', stores: ['retail'], capabilities: [], sections: { exclusive: [], optional: [], shared: [] }, identity: { name: 'M', description: 'M', family: 'M', thumb: { paper: '#ffffff', ink: '#111111', accent: '#111111', line: '#dddddd', face: 'sans', dark: false } }, recipe: 'atelier2' },"), C16, 'falla'],
  ['C16 · control: un comentario en la tabla de recetas', RECIPES, (s) => `${s}\n// vis03a control\n`, C16, 'pasa'],
  ['C16 · control: un comentario en el catálogo de prueba', DEV_CATALOG, (s) => `${s}\n// vis03a control\n`, C16, 'pasa'],
  ['C16 · control: un comentario en el montaje de desarrollo', 'dev/recipe/RecipeMount.tsx', (s) => `${s}\n// vis03a control\n`, C16, 'pasa'],
  // RG-10 con el ERP al alcance (PROCURVA2_DIR): un cambio en el canónico sin copiar al espejo.
  ...(process.env.PROCURVA2_DIR ? [['C16 · RG-10 · el catálogo cambia y el espejo del ERP no', CATALOG, (s) => `${s}\n// vis03a\n`, C16, 'falla']] : [['C16 · control: sin el ERP al alcance, un comentario en el catálogo', CATALOG, (s) => `${s}\n// vis03a control\n`, C16, 'pasa']]),
];
const BUILD_MUTANTS = [
  ['C8 · cambia un texto de Classic (pie)', 'src/components/Footer.tsx', (s) => s.replace('Preferencias de privacidad', 'Preferencias de privacidad.'), 'node scripts/vis03a/classic-bundle.mjs', 'falla'],
  ['C8 · cambia sólo el registro de plantillas (A.8: no entra al build)', 'src/templates/registry/catalog.ts', (s) => `${s}\nexport const VIS03A_SOLO_REGISTRO = 1;\n`, 'node scripts/vis03a/classic-bundle.mjs', 'pasa'],
  ['C8 · cambia sólo código de plantillas (no puede tocar el build apagado)', 'src/templates/shared/storeFacts.ts', (s) => `${s}\nexport const VIS03A_SOLO_PLANTILLAS = 1;\n`, 'node scripts/vis03a/classic-bundle.mjs', 'pasa'],
];

function run(cmd) {
  const [bin, ...args] = cmd.includes(' ') ? cmd.split(' ') : ['node', '--test', cmd];
  const r = spawnSync(bin === 'node' ? process.execPath : bin, args, { cwd: repoRoot, encoding: 'utf8', env: { ...process.env, VIS03A_SILENCIO: '1' } });
  // status null = el proceso no terminó solo (señal, tope de salida o no arrancó): queda dicho para poder diagnosticarlo.
  const how = `\n[proceso: status=${r.status} señal=${r.signal} error=${r.error ? r.error.message : 'ninguno'}]`;
  return { ok: r.status === 0, status: r.status, out: `${r.stdout}\n${r.stderr}${how}` };
}

const before = git(['status', '--porcelain', '--', 'src', 'scripts/store-templates.lock.json', 'scripts/template-atelier2.test.mjs', 'dev', 'vite.recipe.config.ts', 'index.html', 'vite.config.ts', 'package.json', 'scripts/template-catalog.lock.json', 'scripts/check-template-catalog-mirror.mjs', 'scripts/vis03a/paridad.json']);
const rows = [];
// --solo <texto>: corre sólo los mutantes cuyo nombre contiene el texto (para iterar; el cierre de una etapa los corre todos).
const soloAt = process.argv.indexOf('--solo');
const solo = soloAt > 0 ? process.argv[soloAt + 1] : null;
for (const [name, file, mutate, test, expect] of [...MUTANTS, ...C17_MUTANTS, ...(withBuild ? BUILD_MUTANTS : [])].filter(([n]) => !solo || n.includes(solo))) {
  const abs = resolve(repoRoot, file);
  const original = readFileSync(abs);
  const mutated = mutate(original.toString('utf8'));
  if (mutated === original.toString('utf8')) {
    rows.push([name, 'MUTANTE NO APLICADO']);
    continue;
  }
  let res;
  try {
    writeFileSync(abs, mutated);
    res = run(test.startsWith('node ') ? test : test);
  } finally {
    writeFileSync(abs, original);
  }
  // C8 sale con 1 si el build cambió y con otro código si el script no pudo decidir: eso es «error», nunca un resultado esperado.
  const got = res.ok ? 'pasa' : test.includes('classic-bundle') && res.status !== 1 ? 'error' : 'falla';
  rows.push([name, got === expect ? `OK (${got}, se esperaba ${expect})` : `MAL (${got}, se esperaba ${expect})`]);
  // Un MAL sin salida no se puede diagnosticar después: se deja el final de lo que imprimió la prueba.
  if (got !== expect) console.error(`── salida de «${name}» ──\n${res.out.split('\n').slice(-40).join('\n')}`);
}
const after = git(['status', '--porcelain', '--', 'src', 'scripts/store-templates.lock.json', 'scripts/template-atelier2.test.mjs', 'dev', 'vite.recipe.config.ts', 'index.html', 'vite.config.ts', 'package.json', 'scripts/template-catalog.lock.json', 'scripts/check-template-catalog-mirror.mjs', 'scripts/vis03a/paridad.json']);
for (const [n, r] of rows) console.log(`${r.startsWith('OK') ? '✔' : '✖'} ${n}: ${r}`);
console.log(after === before ? 'Árbol restaurado: igual que antes de los mutantes.' : `ATENCIÓN: el árbol quedó distinto:\n${after}`);
const bad = rows.filter(([, r]) => !r.startsWith('OK')).length;
console.log(`${rows.length - bad}/${rows.length} mutantes con el resultado esperado`);
process.exit(bad || after !== before ? 1 : 0);
