import test from 'node:test';
import { deepStrictEqual } from 'node:assert';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
// Espejo exacto en los dos repos: el motor está en lib/ (ERP) o en src/lib/ (tienda).
const here = dirname(fileURLToPath(import.meta.url));
const { calculateCombo } = await import(pathToFileURL([resolve(here, '../lib/comboPromotions.mjs'), resolve(here, '../src/lib/comboPromotions.mjs')].find(existsSync)).href);
function checks(calc, equal) {
  const rule=(benefit={type:'price',value:3500000,target:{type:'all'}})=>({groups:[{id:'remeras',qty:1,items:[{type:'category',id:'R'}]},{id:'shorts',qty:1,items:[{type:'category',id:'S'}]}],benefit});
  const line=(key,cat,unitPrice,qty=1,extra={})=>({key,productId:key,categories:Array.isArray(cat)?cat:[cat],unitPrice,qty,...extra});
  const r=line('r','R',2200000),s=line('s','S',2500000);
  const cases=[
    ['fixed total',()=>equal(calc([r,s],rule()).combos[0].total,3500000)],
    ['two shirts no combo',()=>equal(calc([{...r,qty:2}],rule()).savings,0)],
    ['two shorts no combo',()=>equal(calc([{...s,qty:2}],rule()).savings,0)],
    ['one extra untouched',()=>equal(calc([{...r,qty:2},s],rule()).combos[0].units.length,2)],
    ['repeat combo',()=>equal(calc([{...r,qty:2},{...s,qty:2}],rule()).savings,2400000)],
    ['20 percent',()=>equal(calc([r,s],rule({type:'percent',value:2000,target:{type:'all'}})).savings,940000)],
    ['fixed discount per set',()=>equal(calc([{...r,qty:2},{...s,qty:2}],rule({type:'amount',value:1000000,target:{type:'all'}})).savings,2000000)],
    ['cheapest only',()=>equal(calc([r,s],rule({type:'percent',value:5000,target:{type:'cheapest'}})).savings,1100000)],
    ['target shorts',()=>equal(calc([r,s],rule({type:'percent',value:5000,target:{type:'group',groupId:'shorts'}})).savings,1250000)],
    ['nudge missing shorts',()=>equal(calc([r],rule()).missing,[{groupId:'shorts',qty:1}])],
    ['nudge missing shirts',()=>equal(calc([s],rule()).missing,[{groupId:'remeras',qty:1}])],
    ['empty no nudge',()=>equal(calc([],rule()).missing,[])],
    ['price edited excluded',()=>equal(calc([{...r,priceEdited:true},s],rule()).savings,0)],
    ['no price increase',()=>equal(calc([r,s],rule({type:'price',value:5000000,target:{type:'all'}})).savings,0)],
    ['overlap unit not reused',()=>equal(calc([line('both',['R','S'],5000000)],rule()).savings,0)],
    ['overlap matching can reassign',()=>equal(calc([line('both',['R','S'],2500000),r],rule()).combos.length,1)],
    ['stable order',()=>equal(calc([r,s],rule()),calc([s,r],rule()))],
    ['duplicate keys reject',()=>equal(calc([r,r],rule()).status,'invalid')],
    ['invalid amount reject',()=>equal(calc([r,s],rule({type:'percent',value:10001,target:{type:'all'}})).status,'invalid')],
    ['amount capped',()=>equal(calc([r,s],rule({type:'amount',value:99999999,target:{type:'all'}})).savings,4700000)],
    ['rounding conserved',()=>{const a=calc([line('a','R',101),line('b','S',102)],rule({type:'amount',value:1,target:{type:'all'}})).combos[0];equal(a.units.reduce((s,u)=>s+u.unitFinal,0),202);equal(a.units.reduce((s,u)=>s+u.discount,0),1);}],
    ['different product count',()=>{const q=rule();q.groups[0].qty=2;equal(calc([{...r,qty:2},s],q).combos[0].units.length,3);}],
    ['color restriction',()=>{const q=rule();q.groups[0].items=[{type:'product_color',id:'r',color:'Negro'}];equal(calc([{...r,color:' negro '},s],q).combos.length,1);equal(calc([{...r,color:'Blanco'},s],q).combos.length,0);}],
    ['conservation sweep',()=>{for(let i=1;i<=20;i++){for(let j=1;j<=20;j++){const ls=[line('a','R',i,j),line('b','S',j,i)];const out=calc(ls,rule({type:'percent',value:3333,target:{type:'all'}}));equal(out.status,'ok');const use={};for(const c of out.combos){equal(c.units.reduce((n,u)=>n+u.unitFinal,0),c.total);equal(c.units.reduce((n,u)=>n+u.discount,0),c.discount);for(const u of c.units){use[u.lineKey]=(use[u.lineKey]||0)+1;if(u.unitFinal<0)throw Error('negative');}}if((use.a||0)>j||(use.b||0)>i)throw Error('reused unit');equal(out.combos.reduce((n,c)=>n+c.discount,0),out.savings);}}}]
  ];
  return cases;
}
for (const [name, run] of checks(calculateCombo, deepStrictEqual)) test(name, run);
