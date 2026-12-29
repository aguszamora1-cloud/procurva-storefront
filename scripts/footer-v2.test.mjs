import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaults,layouts,permitsMethod,readFooter,safeLink} from '../src/design/footer/contract.ts';
import {hasVisualSettings} from '../src/design/approval.ts';

test('Footer V2 requiere versión, elección explícita y estructura completa',()=>{
 for(const value of [null,undefined,false,'null',{}, {layout:'Premium',active:true,version:2,blocks:{}}, {...defaults('Premium'),version:3}])assert.equal(readFooter(value),undefined);
 for(const l of layouts){
 const d=defaults(l);
 assert.equal(readFooter(d).layout,l);
 assert.equal(hasVisualSettings({settings:{footer_v2:d}}),true);
 assert.equal(hasVisualSettings({settings:{footer_v2:{...d,active:false}}}),false);
 }
 assert.equal(hasVisualSettings({settings:{footer_v2:null}}),false);
});
test('Footer V2 limita el contrato y las URL configurables',()=>{
 const d=readFooter({...defaults('Premium'),colors:{paper:'url(https://example.invalid/)',ink:'#abC456'},width:1,benefits:Array(9).fill({label:'texto'}),columns:[{links:[null,3]}]});
 assert.deepEqual(d.colors,{ink:'#abC456'});
 assert.equal(d.width,720);assert.equal(d.benefits.length,5);assert.equal(d.columns[0].links.length,0);
 for(const v of ['javascript:alert(1)','data:text/html,','//example.org','https://user@demo.org','https://demo.org\\p','http://demo.org','https://localhost'])assert.equal(safeLink(v),'');
 assert.equal(safeLink('https://example.org/tienda'),'https://example.org/tienda');
});
test('Contrato idéntico al ERP cuando se configura la ruta',{skip:!process.env.FOOTER_ERP_DIR},()=>{
 assert.equal(readFileSync(new URL('../src/design/footer/contract.ts',import.meta.url),'utf8').replaceAll('\r',''),readFileSync(process.env.FOOTER_ERP_DIR+'/components/catalog/editor/explorer/footer/contract.ts','utf8').replaceAll('\r',''));
});

test('Ajustes por pantalla válidos, sin alterar fuentes ni contactos al normalizar',()=>{
 const original=defaults('Premium');
 const d=readFooter({...original,ui:{...original.ui, screens:{benefits:'Celular',social:'Inválido'},heightPhone:900,sizePhone:2,fit:'ajeno',tracking:50}});
 assert.equal(d.ui.screens.benefits,'Celular');
 assert.equal(d.ui.screens.social,'Ambos');
 assert.equal(d.ui.heightPhone,600);assert.equal(d.ui.sizePhone,18);
 assert.equal(d.ui.fit,'Cubrir');assert.equal(d.tracking,0);
 assert.equal(readFooter({...original,ui:null}).ui.columns,2);
 assert.deepEqual(original.ui.screens,{});
});

test('las listas manuales no agregan proveedores ni se mezclan con los envíos',()=>{
 const d=readFooter({...defaults('Comercial'),payOnly:['Tarjeta','Ausente'],shipExcluded:['Tarjeta']});
 const visible=(kind,names)=>names.filter(x=>permitsMethod(d,kind,x));
 assert.deepEqual(visible('pay',['Tarjeta','Efectivo']),['Tarjeta']);
 assert.deepEqual(visible('ship',['Tarjeta','Entrega']),['Entrega']);
 d.payOnly=[]; assert.deepEqual(visible('pay',['Tarjeta']),[]);
 delete d.payOnly; assert.deepEqual(visible('pay',['Efectivo']),['Efectivo']);
});
