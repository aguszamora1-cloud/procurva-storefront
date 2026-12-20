// Diagnóstico separado de FIN0. Nunca escribe el archivo protegido.
// Ejecutar desde storefront. Sin argumentos verifica la rama, con --propuesta
// evalúa en memoria el cambio descrito en docs/piloto/COMBO-REVISION.md.
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const original = readFileSync('src/components/combo/ComboGroupPicker.tsx','utf8').replace(/\r\n/g,'\n');
const fragment = original.slice(original.indexOf('function colorCards('), original.indexOf('export function ComboGroupPicker'));
const proposed = fragment
  .replace('    const colors: string[] = [];', '    if (!vs.length) continue;\n    const colors: string[] = [];')
  .replace('unitsLeft: groupUnitsLeft(group, p, taken)', 'unitsLeft: units(null)');
const experiment = process.argv.includes('--propuesta');
const { outputFiles } = await build({
  stdin: { contents: `import {groupVariants, groupUnitsLeft, stockLeft, takenUnits, groupCandidates} from './src/lib/comboPick';
import {productAsColorCard} from './src/lib/utils';
${experiment ? proposed : fragment}
export {colorCards, takenUnits, groupCandidates}`, loader:'ts',resolveDir:resolve('.') },
  platform:'node',format:'esm',bundle:true,write:false,alias:{'@':resolve('src')},
});
const {colorCards, takenUnits, groupCandidates} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const group = {qty:1,label:'Short',items:[{type:'category',id:'Shorts'}]};
const v = (color,size,stock) => ({color,size,stock,image_url:color+'.webp'});
const product = {id:'p',name:'Short',categories:['Shorts'],product_variants:[v('Azul','M',2),v('Rojo','M',1),v('Azul','S',1),v('Negro','S',0)]};
function cards(p, size=null, taken=new Map()) {
  return colorCards(group,groupCandidates(group,[p],taken),taken,size);
}
assert.deepEqual(cards(product).map(c=>[c.key,c.image,c.unitsLeft]),[['p::Azul','Azul.webp',3],['p::Rojo','Rojo.webp',1]]);
const reserved = takenUnits([{product_id:'p',color:'Azul',size:'M',qty:1}],{'p|azul|m':1});
assert.equal(cards(product,null,reserved).find(c=>c.color==='Azul').unitsLeft,1);
assert.equal(cards({...product,product_variants:[v('Azul','M',1)]}).length,1);
assert.equal(cards({...product,product_variants:[v(null,'M',1)]}).length,1);
assert.equal(cards({...product,product_variants:[v(null,'M',0)]}).length,0);
const absent = cards(product,'XL').length;
const available = cards(product,'S')[0]?.unitsLeft;
console.log({experiment,absent,available});
assert.deepEqual([absent,available],[0,1],'XL agotado no debe ofrecer tarjeta. S tiene una sola unidad.');
