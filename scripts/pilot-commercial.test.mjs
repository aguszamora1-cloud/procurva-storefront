// Ejecutar desde la raíz con node --test scripts/pilot-commercial.test.mjs.
// Código real, sin Vite, .env, archivos de compilación ni credenciales.
// Cada pestaña obtiene su propio contexto JS. No se inyecta ningún transporte de red.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

const modules = ['templatePreviewGuard','designerFrame','previewGuard','previewChannel','tracking',
  'serverEvents','orders','cart','cartAmounts','cartCombos','promotions','coupons','wholesale',
  'packs','micorreo','shipping','payMethods','variantStock'];
const {outputFiles} = await build({
  stdin: {contents: modules.map(m => "export * from './src/lib/" + m + "'").join('\n'), resolveDir: resolve('.'), loader: 'ts'},
  platform: 'node', format: 'cjs', bundle: true, write: false, packages: 'external',
  alias: { '@': resolve('src') },
  define: {'import.meta.env': JSON.stringify({ MODE:'production', VITE_TEMPLATE_APPS:'1', VITE_DESIGN_PILOT:'1',
    VITE_SUPABASE_URL:'https://api.invalid', VITE_SUPABASE_ANON_KEY:'unusable' })},
});
const require = createRequire(import.meta.url);
const json = value => JSON.parse(JSON.stringify(value));
const companyId = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const order = '33333333-3333-4333-8333-333333333333';
const product = {id:'camisa', name:'Camisa', product_variants:[
  {id:'az-s', size:'S', color:'Azul', stock:5},
  {id:'az-m', size:'M', color:'Azul', stock:4},
  {id:'ne-s', size:'S', color:'Negro', stock:0},
]};
const item = {product_id:product.id, variant_id:'az-s', color:'Azul', size:'S', name:'Camisa',
  qty:2, unit_price:10000, unit_price_cash:9000, image_url:null, categories:['Camisas']};
const customer = { name:'Ensayo', phone:'000', email:'prueba@example.invalid' };
const cash = {priceMode:'cash', viaMercadoPago:false};
const card = {priceMode:'card', viaMercadoPago:true};
const rate = {deliveredType:'D', productType:'CP', price:1299.8, deliveryTimeMin:'2', deliveryTimeMax:'4'};
const storage = () => {
  const m = new Map();
  return {getItem:k=>m.get(k) ?? null, setItem:(k,v)=>m.set(k,String(v)), removeItem:k=>m.delete(k)};
};

function tab(answers = {}, preview = false) {
  const calls = [];
  async function provider(name, body) {
    calls.push([name, json(body)]);
    const answer = answers[name];
    if (!answer) throw Error('Llamada inesperada: ' + name);
    return typeof answer === 'function' ? answer(body) : answer;
  }
  const supabase = {rpc:provider, functions:{invoke:(name,{body})=>provider(name,body)}};
  const win = {module:{exports:{}}, crypto, URL, URLSearchParams, Request, Response, console,
    localStorage:storage(), sessionStorage:storage(), document:{documentElement:{dataset:{}},cookie:'',referrer:''},
    location:{search:preview?'?pc_preview=1&comparar=1':'', origin:'https://local.invalid',
      href:'https://local.invalid/', ancestorOrigins:preview?['https://procurva.app']:[]},
    navigator:{ sendBeacon:()=>{calls.push(['beacon']);return true;} },
    fetch:async (url,init)=>Response.json(await provider(String(url).split('/').pop(),JSON.parse(init.body))),
    require:id=> {
      if(id==='@supabase/supabase-js') return {createClient:()=>supabase};
      if(['react','react/jsx-runtime','clsx'].includes(id)) return require(id);
      throw Error('Dependencia inesperada: '+id);
    }};
  win.window=win;
  win.parent=preview?{}:win;
  runInNewContext(outputFiles[0].text,win,{filename:'storefront.local.cjs'});
  const api = win.module.exports;
  assert.equal(api.initDesignerFrame(api.parentOrigins()), preview?'designer':'top');
  return {api,win,calls};
}

test('Minorista · promoción por cantidad, cupón, cotización y transferencia hasta el contrato de pedido', async () => {
  const {api:t,calls,win}=tab({
    storefront_coupon_lookup:{data:{estado:'ok',code:'DIEZ',discount_type:'percent',discount_value:10,
      sales_channel:'minorista', min_subtotal:16000,applies_to:'products',applies_to_ids:[item.product_id]}},
    micorreo:{data:{rates:[rate]}}, create_catalog_order_dedup:{data:order},
    'auto-confirm-catalog-order':{ok:true,order_number:12},
  });
  const promo = {id:'p',name:'Dos unidades',scope:'all',channel:'retail',promo_type:'quantity',
    min_quantity:2,discount_type:'percentage',discount_value_minorista:20,discount_value_mayorista:20};
  const lines = [{key:t.cartLineKey(item),productId:item.product_id,categories:item.categories,
    color:item.color,qty:item.qty,unitPriceBase:10000,unitPriceOriginal:10000}];
  const price = channel => t.priceCartItems([item], t.computeQuantityPromos(lines,[promo],channel),channel);
  assert.equal(price('wholesale')[0].unit_price,10000);
  const items = price('retail');
  const {cashSubtotal,cardSubtotal} = t.sumCartSubtotals(items);
  assert.equal(cashSubtotal,14400);
  assert.equal(cardSubtotal,16000);
  const {coupon}=await t.lookupCoupon(companyId,'  DIEZ ','retail');
  assert.deepEqual(calls[0][1],{p_company_id:companyId,p_code:'DIEZ',p_store_type:'retail'});
  const evaluate = (c,blocked=false) => t.evaluateCouponForCart(c,items,'cash','retail',blocked);
  const {discount}=evaluate(coupon);
  assert.equal(discount,1440);
  assert.equal(evaluate(coupon,true).reason,'nonstackable');
  assert.equal(evaluate({...coupon,min_subtotal:16001}).reason,'min');
  assert.equal(evaluate({...coupon,applies_to_ids:['otro']}).reason,'scope');
  assert.equal(t.evaluateCouponForCart(coupon,items,'cash','wholesale',false).channelOk,false);
  const {rates}=await t.fetchCorreoRates(companyId,'2000',[{product_id:item.product_id,quantity:item.qty}]);
  const [method]=t.applyCorreoRates([{kind:'home',liveCarrier:'correo-argentino',cost:900,requiresAddress:true}],rates);
  assert.equal(method.eta,'2 a 4 días hábiles');
  const shippingCost=t.effectiveShippingCost(method,t.evalFreeShipping(15000,cashSubtotal));
  assert.equal(shippingCost,1300);
  const total=cashSubtotal-discount+shippingCost;
  const result=await t.createCatalogOrder({companyId},items,total,{...customer,address:'Calle 0',zip:'2000'},
    'Transferencia','retail',{...cash,manualTransfer:true,shippingCost,shippingCarrier:'Correo',
      discount:{coupon_code:coupon.code,discount_type:'percent',discount_value:10,discount_amount:discount}});
  assert.equal(result,order);
  assert.deepEqual(calls.map(x=>x[0]),['storefront_coupon_lookup','micorreo','create_catalog_order_dedup','auto-confirm-catalog-order']);
  const payload=calls[2][1].p_order;
  assert.equal(payload.company_id,companyId);
  assert.equal(payload.store_type,'retail');
  assert.equal(payload.status,'pending');
  assert.equal(payload.payment_method,'Transferencia');
  assert.equal(payload.total,14260);
  assert.equal(payload.shipping_cost,1300);
  assert.equal(payload.is_pickup,false);
  assert.equal(payload.discount_amount,1440);
  assert.equal(payload.items[0].price,7200);
  assert.equal(payload.items[0].price_card,8000);
  assert.equal(payload.items[0].promotion_id,'p');
  assert.equal(calls[3][1].catalog_order_id,order);
  assert.equal(win.sessionStorage.getItem('order_number_'+order),'12');
});

test('MiCorreo · caché por empresa, CP y cantidades, error sin conexión, canal y envío gratuito',async()=>{
  const {api:t,calls}=tab({micorreo:b=>b.postal_code==='4000'?{data:{error:'sin origen',code:'no_origin'}}:
    {data:{rates:[rate,{...rate,deliveredType:'S',price:950}]}}});
  const q={product_id:'p',quantity:1};
  await assert.rejects(t.fetchCorreoRates(companyId,'000',[q]),{code:'invalid_request'});
  const {rates}=await t.fetchCorreoRates(companyId,'2000',[q,q]);
  await t.fetchCorreoRates(companyId,'2000',[{...q,quantity:2}]);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0][1],{action:'rates',company_id:companyId,postal_code:'2000',items:[{...q,quantity:2}]});
  await t.fetchCorreoRates(other,'2000',[q,q]);
  assert.equal(calls.length,2);
  await assert.rejects(t.fetchCorreoRates(other,'4000',[q]),{code:'no_origin'});
  assert.equal(t.isCorreoLiveDisabled(other),true);
  assert.equal(t.isCorreoLiveDisabled(companyId),false);
  const [m]=t.applyCorreoRates([{kind:'branch',channels:['minorista'],liveCarrier:'correo-argentino',requiresAddress:true}],rates);
  assert.equal(m.cost,950);
  assert.equal(t.methodAvailableForChannel(m,'mayorista'),false);
  assert.equal(t.methodAvailableForChannel(m,'minorista'),true);
  const free=t.evalFreeShipping(20000,20000);
  assert.equal(t.effectiveShippingCost(m,free),0);
  assert.equal(t.effectiveShippingCost({...m,cost:null},free),null);
  assert.equal(t.effectiveShippingCost({...m,excludeFromFreeShipping:true},free),950);
  assert.match(t.carrierWithAgency('Correo',{code:'B0001',name:'Sucursal Norte'}),/Norte \(B0001\)$/);
});

test('Mayorista · curvas por color, packs, escalas, mínimos y líneas de checkout',async()=>{
  const {api:t,calls}=tab({create_catalog_order_dedup:{data:order}});
  const dist=[{size:'S',quantity:1},{size:'M',quantity:2}];
  const tiers=[{curve_quantity:2,price_per_unit:5000},{curve_quantity:1,price_per_unit:6000}];
  assert.equal(t.sizeStock(product,'M','Negro'),0);
  assert.equal(t.canOfferCurve(product,'Negro',tiers,dist),false);
  assert.equal(t.canOfferCurve(product,'Azul',tiers,dist),true);
  assert.equal(t.maxCurvesAvailable(product,'Azul',dist),2);
  assert.equal(t.curveHasStock(product,'Azul',3,dist),false);
  const curves=t.expandCurve(product,'Azul',2,dist).map(({variant,qty})=>({
    product_id:product.id, name:product.name, variant_id:variant.id, size:variant.size,color:variant.color,
    source:'curva',curves:2,qty,unit_price:t.pickCurveTier(tiers,2).price_per_unit}));
  const p={id:'pack',name:'Tres',pack_type:'single_color',total_units:3,
    items:dist.map(i=>({...i,color:'Azul'})),price_tiers:[{min_packs:1,price_per_unit:4800},{min_packs:2,price_per_unit:4200}]};
  const packs=t.packCartLines(product,p,2,t.pickPackTier(p.price_tiers,2).price_per_unit,null);
  assert.equal(new Set([item,curves[0],packs[0]].map(t.cartLineKey)).size,3);
  const mixed=t.packCartLines(product,{...p,pack_type:'mixed_models'},2,4200,null);
  assert.equal(t.mapItems(mixed,'card')[0].variant_id,null);
  assert.equal(t.mapItems(mixed,'card')[0].quantity,6);
  const [assorted]=t.mapItems([{...item,source:'curva_surtida',curves:1,qty:3}],'card');
  assert.equal(assorted.variant_id,null);
  assert.equal(assorted.curve_price_per_unit,10000);
  const items=[...curves,...packs];
  const {cardSubtotal}=t.sumCartSubtotals(items);
  assert.equal(cardSubtotal,55200);
  const min={minOrderQuantity:12,minOrderAmount:55200,minOrderMode:'both'};
  assert.equal(t.evalMinOrder(min,true,11,55200).missingUnits,1);
  assert.equal(t.evalMinOrder(min,true,12,55199).missingAmount,1);
  assert.equal(t.evalMinOrder(min,true,12,cardSubtotal).ok,true);
  assert.equal(t.evalMinOrder(min,false,0,0).active,false);
  await t.createCatalogOrder({companyId:other},items,cardSubtotal,customer,'Tarjeta','wholesale',card);
  const payload=calls[0][1].p_order;
  assert.equal(payload.company_id,other);
  assert.equal(payload.store_type,'wholesale');
  assert.equal(payload.is_pickup,true);
  assert.deepEqual(payload.items.map(i=>[i.variant_id,i.quantity,i.source,i.curves??i.packs,i.price]),[
    ['az-s',2,'curva',2,5000],['az-m',4,'curva',2,5000],['az-s',2,'pack',2,4200],['az-m',4,'pack',2,4200]]);
  assert.equal(payload.items[2].pack_id,'pack');
  assert.equal(calls.length,1);
});

test('Stock, cupón y combo · rechazos del servidor impiden auto-confirmación',async()=>{
  const missing=[{name:'Camisa',color:'Azul',size:'S',requested:2,available:1}];
  const errors=[{message:'STOCK_INSUFICIENTE',details:JSON.stringify(missing)},
    {message:'COUPON_REJECTED'},{message:'PC_COMBO_INVALIDO',details:'PC_COMBO_PRECIO'}];
  const {api:t,calls}=tab({catalog_cart_stock_shortfalls:{data:missing},
    create_catalog_order_dedup:()=>({error:errors.shift()})});
  assert.deepEqual(await t.checkCartStock(companyId,[item],'cash'),missing);
  assert.equal(calls[0][1].p_items[0].variant_id,'az-s');
  assert.equal(calls[0][1].p_company_id,companyId);
  const place=()=>t.createCatalogOrder({companyId},[item],18000,customer,'Efectivo','retail',cash);
  await assert.rejects(place(),e=>e instanceof t.StockError&&e.shortfalls[0].available===1);
  await assert.rejects(place(),e=>e instanceof t.CouponError&&e.code==='COUPON_REJECTED');
  await assert.rejects(place(),e=>e instanceof t.ComboError&&e.code==='PC_COMBO_PRECIO');
  assert.equal(calls.length,4);
  const cols=[];
  assert.equal(t.isMissingCatalogStock({message:'otra columna'}),false);
  const out=await t.selectWithVariantStock(async c=>{
    cols.push(c);
    return c==='stock'?{data:[{stock:3}]}:{error:{message:'missing catalog_stock'}};
  });
  assert.deepEqual(cols,['stock:catalog_stock','stock']);
  assert.equal(out.data[0].stock,3);
});

test('Pagos · cuotas declaradas, Mercado Pago, dinero en cuenta y GoCuotas sin auto-confirmación',async()=>{
  const {api:t,calls}=tab({create_catalog_order_dedup:{data:order},
    'create-preference':{init_point:'https://mp.invalid/'},'gocuotas-checkout':{url_init:'https://gc.invalid/'}});
  const cfg={companyId,mercadopagoEnabled:true,gocuotasEnabled:true,installmentsCount:3};
  assert.equal(t.installmentsOffer(cfg),null);
  assert.equal(t.installmentsOffer({...cfg,installmentsExplicit:true}).count,3);
  assert.equal(t.transferViaMercadoPago(cfg),true);
  assert.equal(t.transferViaMercadoPago({...cfg,transferAccount:'test'}),false);
  assert.equal(t.storePayMethods(cfg).includes('tarjeta'),true);
  for (const label of ['Tarjeta','Dinero en cuenta','GoCuotas']) {
    const account=label==='Dinero en cuenta';
    const contado=account || label==='GoCuotas';
    const id=await t.createCatalogOrder(cfg,[item],contado?18000:20000,customer,label,'retail',
      {...card,priceMode:contado?'cash':'card'});
    if(label==='GoCuotas') assert.equal(await t.startGoCuotasCheckout(id),'https://gc.invalid/');
    else assert.equal(await t.startMercadoPagoCheckout(id,account),'https://mp.invalid/');
    assert.equal(calls.at(-2)[1].p_order.items[0].price,contado?9000:10000);
    assert.equal(calls.at(-1)[1].catalog_order_id,order);
    assert.equal(calls.at(-1)[1].return_base,'https://local.invalid');
  }
  assert.equal(calls[1][1].only_account_money,false);
  assert.equal(calls[3][1].only_account_money,true);
  assert.equal(calls.length,6);
});

test('Analítica · embudo por tienda con control público positivo y CAPI simulada',()=>{
  const {api:t,calls}=tab({'storefront-track':{ok:true},'track-event':{data:{ok:true}}});
  t.track('page_view');
  assert.equal(calls.length,0);
  t.setTrackingTenant({companyId,slug:'a',channel:'minorista'});
  t.track('product_view',{product_id:'camisa'});
  t.setTrackingTenant({companyId:other,slug:'b',channel:'mayorista'});
  t.track('checkout_start',{amount:20000});
  t.sendServerEvent({companyId:other,eventId:'e',eventName:'InitiateCheckout'});
  assert.equal(calls.length,3);
  assert.equal(calls[0][1].company_slug,'a');
  assert.equal(calls[1][1].company_slug,'b');
  assert.equal(calls[1][1].channel,'mayorista');
  assert.equal(calls[2][1].company_id,other);
});

test('Marco del diseñador · sin pedido, pasarela, embudo, CAPI ni beacon antes del handshake',async()=>{
  const {api:t,calls,win}=tab({},true);
  await assert.rejects(t.createCatalogOrder({companyId},[item],18000,customer,'Efectivo','retail',cash),{code:'preview_blocked',action:'pedido'});
  await assert.rejects(t.startMercadoPagoCheckout(order),{code:'preview_blocked',action:'pago'});
  await assert.rejects(t.startGoCuotasCheckout(order),{code:'preview_blocked',action:'pago'});
  t.setTrackingTenant({companyId,slug:'a',channel:'minorista'});
  for(const event of ['page_view','product_view','add_to_cart','checkout_start']) t.track(event);
  t.sendServerEvent({companyId,eventId:'e',eventName:'InitiateCheckout'});
  assert.equal(win.localStorage.getItem('pc_vid'),null);
  assert.equal(t.templatePreviewBlocked.length,0);
  for(const path of ['/rest/v1/rpc/create_catalog_order_dedup','/rest/v1/catalog_orders','/functions/v1/storefront-track','/functions/v1/create-preference'])
    await assert.rejects(win.fetch('https://api.invalid'+path,{method:'POST',body:'{}'}),/bloqueada/);
  win.navigator.sendBeacon('https://api.invalid/event');
  assert.equal(t.templatePreviewBlocked.length,5);
  assert.deepEqual(calls,[]);
});

test('Combo · checkout conserva grupos y juegos, bloquea cupón y entrega el descuento una vez',async()=>{
  const {api:t,calls}=tab({create_catalog_order_dedup:{data:order}});
  const raw=[{...item,qty:1},{...item,qty:1,product_id:'falda',name:'Falda',variant_id:'f-m',categories:['Faldas']}];
  const promo={id:'33333333-4444-4000-8000-222222222222',company_id:companyId,name:'Conjunto',groups:[
    {id:'g1',label:'Camisa',qty:1,items:[{type:'category',id:'Camisas'}]},
    {id:'g2',label:'Falda',qty:1,items:[{type:'category',id:'Faldas'}]}],
    benefit_type:'price',benefit_value:16000,benefit_target:'all',channel:'retail',
    stackable_with_promotions:false,stackable_with_coupons:false,is_active:true,apply_in_store:true};
  const result=t.applyCartCombos(raw,[promo],{storeType:'retail',rawItems:raw,payment:{label:'Tarjeta',mode:'card'}});
  assert.equal(result.savingsCard,4000);
  assert.equal(result.blocksCouponCard,true);
  assert.equal(t.sumCartSubtotals(result.items).cardSubtotal,16000);
  await t.createCatalogOrder({companyId},result.items,16000,customer,'Tarjeta','retail',card);
  const payload=calls[0][1].p_order;
  assert.equal(payload.total,16000);
  assert.deepEqual(payload.items.map(i=>i.combo_group),['g1','g2']);
  assert.ok(payload.items.every(i=>i.combo_id===promo.id&&i.combo_sets[0].q===1&&i.price_original===10000));
});
