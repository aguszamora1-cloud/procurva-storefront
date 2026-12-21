// Prueba directa de la construcción de tarjetas y las reservas del selector.
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const original = readFileSync('src/components/combo/ComboGroupPicker.tsx','utf8').replace(/\r\n/g,'\n');
const fragment = original.slice(original.indexOf('function colorCards('), original.indexOf('export function ComboGroupPicker'));
const { outputFiles } = await build({
  stdin: { contents: `import {pickKey, groupVariants, groupUnitsLeft, stockLeft, takenUnits, groupCandidates} from './src/lib/comboPick';
import {productAsColorCard} from './src/lib/utils';
${original.slice(original.indexOf("export function assignPick("), original.indexOf("/** Pocas unidades:"))}
${fragment}
export {colorCards, takenUnits, groupCandidates}`, loader:'ts',resolveDir:resolve('.') },
  platform:'node',format:'esm',bundle:true,write:false,alias:{'@':resolve('src')},
});
const {assignPick, colorCards, takenUnits, groupCandidates} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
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
console.log({absent,available});
assert.deepEqual([absent,available],[0,1],'XL agotado no debe ofrecer tarjeta. S tiene una sola unidad.');

assert.equal(cards(product,'M',reserved)[0].unitsLeft,1);
assert.equal(cards(product,'S',takenUnits([{product_id:'p',color:' azul ',size:'s',qty:1}])).length,0);
assert.equal(cards({...product,product_variants:[v(null,'S',1),v(null,'M',4)]},'S')[0].unitsLeft,1);

const line = {product_id:'p',color:'Azul',size:'S',qty:1};
const first = assignPick({},'a',line,1);
assert.equal(assignPick(first,'b',{...line,color:' azul '},1),first);
assert.equal(assignPick(first,'b',line,2).b,line);
assert.ok(assignPick(first,'b',{...line,size:'M'},1).b);
assert.equal(assignPick(first,'a',null,0).a,null);
assert.equal(assignPick(first,'a',line,0).a,null);
