// node e2e/leg-integ/showroom.mjs. Build aislado, sin servidor ni DNS.
import assert from 'node:assert/strict';
import { chromium, datos as catalogo, linea, K_CART, completarCheckout, confirmar, contrato, cerrarImagenes, REMERA, ESTAMPADA } from '../combos/comun.mjs';
import { build } from 'vite';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const MOCK_URL = 'https://supabase.mock.test';
const base = 'https://showroom.test', erp = 'https://procurva.app';
// La entrega progresiva excluye LEG-6. El escenario comercial original
// conserva sus comprobaciones y se ejecuta en la rama con las leyendas.
const cierre = process.argv.includes('--cierre');
const sinComercial = process.argv.includes('--sin-comercial');
// No tomar .env de la tienda ni reemplazar el dist de otra sesión.
for (const k of Object.keys(process.env)) if (k.startsWith('VITE_')) delete process.env[k];
Object.assign(process.env, {
  VITE_SUPABASE_URL:MOCK_URL, VITE_SUPABASE_ANON_KEY:'mock', VITE_DEV_SLUG:'prueba',
  VITE_LEG_TIENDA:'1', VITE_LEG_CONSENT:'1', VITE_LEG_CONSENT_HOSTS:'showroom.test',
  VITE_LEG_COMERCIAL:sinComercial?'0':'1', VITE_TEMPLATE_APPS:'1', VITE_CLARITY_ENABLED:cierre?'0':'1', ...(cierre?{VITE_DESIGN_PILOT:'1',VITE_LEG_TIENDA_HOSTS:'showroom.test'}:{}), VITE_CLARITY_BUSQUEDA_RESUELTA:'1',
});
const dist = mkdtempSync('node_modules/showroom-');
await build({ envDir:dist, logLevel:'error', build:{ outDir:dist, emptyOutDir:false } });
const html = readFileSync(join(dist,'index.html'), 'utf8');
assert.ok(html.includes(MOCK_URL));
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND'] });
const malas = [];
async function comprobar(variante, editor) {
  const [plantilla, version] = variante.split('+')[0].split('@');
  // Con insignias activas, la versión retirada no declara esa capacidad
  // y el registro debe mostrar Classic sin perder el pie ni el formulario.
  const respaldo = variante === 'mostrador@1+insignias';
  const nombre = variante + (editor ? ' diseñador' : ' público');
  const ctx = await browser.newContext({ serviceWorkers:'block', viewport: { width: 390, height: 844 } });
  const pedidos = [], errores = [];
  try {
    const doc={tipo:'envios',titulo:'Envíos',version:1,vigente_desde:'2026-12-20T00:00:00Z'};
    const settings = { ...(cierre?{envio_politica:'Retiro local de prueba',cambios_politica:'Política previa de prueba'}:{}), color_primary:'#111111', color_accent:'#111111', newsletter_popup_enabled:false,
      meta_pixel_id:'123456789012345', ga_id:'G-TEST00000', section_outfits:false,
      section_trust_badges: version !== '1' || respaldo,
      ...(plantilla === 'classic' ? {} : { template: {id:plantilla, version:Number(version ?? (plantilla === 'mostrador' ? 2 : 1))} }) };
    const datos = catalogo({ s: settings,
      tienda: { company_id:'00000000-0000-4000-8000-00000000b1b1', name:cierre?'Rosario Sportwear · Simulación':'Showroom', plan:'PROFESIONAL',
        store_type:'retail',mode:'retail',store_key:'retail',slug:'showroom',requires_password:false,active:true },
      rpc:{
        leg_datos_tienda:{razon_social:'SHOWROOM DEMOSTRACIÓN', cuit:'27333444556', condicion_iva:'Monotributo',
          domicilio:'Prueba 123, Rosario',email:'showroom@example.test',telefono:null,data_fiscal_url:null,confirmado_en:'2026-12-20T00:00:00Z'},
        storefront_design_galeria:plantilla==='galeria',leg_documentos_tienda:cierre?[doc]:[],leg_documento_tienda:{...doc,contenido:'Documento de demostración, sin validez comercial.'},
        leg_solicitudes_tienda:{habilitado:true,sin_pedido:true,...(cierre?{arrepentimiento_sin_pedido:true}:{})},
        leg_solicitud_crear:{estado:'verificar_email'},leg_comercial_tienda:{ impuestos:{ alicuota_pct:21, leyenda:'Simulación {importe}' } },
        leg_consent_registrar:{ok:true},leg_consent_vincular_pedido:{ok:true},catalog_cart_stock_shortfalls:[],
        leg_consent_config:{modo:'activo',gestor:true,version:3,vigencia_dias:182,analitica_propia:'requiere_consentimiento'},
        clarity_config_tienda:{p:'abcdefgh12'},
      },
    });
    if (editor && plantilla === 'classic') {
      // Dos productos del mismo grupo que no comparten ningún talle.
      datos.tablas.products = datos.tablas.products.map(p => [REMERA, ESTAMPADA].includes(p.id)
        ? {...p, product_variants:p.product_variants.map(v=>({...v,size:p.id===REMERA?'M':'L'}))} : p);
    }
    let orden;
    const escrituras = [];
    // Todo queda en el proceso. Ni siquiera el padre simulado llega al ERP.
    await ctx.route('**/*',route=>{
      const req=route.request(), url=new URL(req.url());
      const key=url.pathname.split('/').at(-1);
      if (url.origin===erp && req.isNavigationRequest()) return route.fulfill({contentType:'text/html',
        body:'<iframe width="375" height="810" src="'+base+'/privacidad/solicitud?'+(plantilla==='classic'?'':'pc_preview=1&')+(plantilla==='mostrador'?'pc_template=mostrador@'+settings.template.version+'&':'')+'fbclid=prueba"></iframe>'});
      if (url.origin===base && req.method()==='GET') {
        if (req.isNavigationRequest()) return route.fulfill({contentType:'text/html',body:html});
        if (/^\/assets\/[\w.-]+$/.test(url.pathname)) return route.fulfill({path:join(dist,url.pathname)});
        return route.abort();
      }
      if (url.origin===MOCK_URL) {
        if (req.method()!=='OPTIONS' && !['GET','HEAD'].includes(req.method())) pedidos.push(key);
        if (req.method()==='OPTIONS') return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST, HEAD, OPTIONS'}});
        const rpc = url.pathname.startsWith('/rest/v1/rpc/');
        if (!rpc && req.method() !== 'GET' && req.method() !== 'HEAD' && !url.pathname.startsWith('/functions/')) escrituras.push(key);
        if (key==='create_catalog_order_dedup') orden=req.postDataJSON().p_order;
        if (key==='leg_solicitud_crear' && req.postDataJSON()?.p_datos?.tipo==='arrepentimiento') {
          const valido=req.postDataJSON().p_datos.pedido==='57';
          return route.fulfill({json:valido?{estado:'ok',codigo:'AB123-CD456',repetida:false}:{estado:'no_verificado'},
            headers:{'Access-Control-Allow-Origin':'*'}});
        }
        const respuesta = key==='get_catalog_shipping_methods' ? datos.envios : key.startsWith('get_storefront_by_') ? datos.tienda :
          rpc && Object.hasOwn(datos.rpc, key) ? datos.rpc[key] : datos.tablas[key] || [];
        return route.fulfill({json:respuesta,headers:{'Access-Control-Allow-Origin':'*'}});
      }
      if (/clarity\.ms|google-analytics|googletagmanager|facebook\.|doubleclick/.test(url.hostname)) errores.push(url.hostname);
      return route.abort();
    });
    const page=await ctx.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errores.push(e.message));
    if (!editor) {
      for (const width of [1366, 390]) {
        await page.setViewportSize({ width, height: 844 });
        const desde = pedidos.length;
        await page.goto(base+'/');
        const boton = page.locator('[data-legal-primer-acceso]');
        await boton.waitFor();
        // Classic cubre la portada mientras termina el primer pintado.
        // Comprobar el punto sin scroll ni click forzado.
        await page.waitForFunction(()=>{
          const el=document.querySelector('[data-legal-primer-acceso]');
          if (!el) return false;
          const r=el.getBoundingClientRect();
          return r.top>=0 && r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        });
        if (cierre) {
          for(const key of ['leg_solicitudes_tienda','leg_datos_tienda','leg_documentos_tienda'])
            assert.equal(pedidos.slice(desde).filter(x=>x===key).length,1,key);
          assert.equal(await page.locator('[data-legal-doc="envios"]').count(),1);
          console.log('PORTADA',variante,width,await page.evaluate(()=>JSON.stringify({
            ms:Math.round(performance.now()),desborde:document.documentElement.scrollWidth-innerWidth
          })));
        }
        await boton.click();
        await page.locator('[data-legal-formulario="arrepentimiento"]').waitFor();
        if(cierre){
          await page.getByText('Número de pedido (opcional)').first().waitFor();
          if (process.env.CAPTURAS && plantilla==='classic') await page.screenshot({path:join(process.env.CAPTURAS,'tienda-'+width+'.png')});
        }
      }
    }
    await page.goto(editor ? erp+'/editor-local' : base+'/privacidad/solicitud');
    const f=editor ? page.frames().find(x=>x.url().startsWith(base)) : page.mainFrame();
    const form=f.locator('[data-legal-formulario="privacidad"]');
    await form.waitFor();
    const acceso = f.locator('[data-legal-primer-acceso]');
    await acceso.waitFor();
    assert.equal(await acceso.getAttribute('href'),'/arrepentimiento');
    assert.ok(await acceso.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return r.top>=0 && r.bottom<=innerHeight && el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
    }),'acceso visible y utilizable sin desplazamiento');
    assert.match(await f.locator('[data-legal-contacto-alternativo]').innerText(),/showroom@example\.test/);
    await f.locator('[data-pie-legal="'+(respaldo || plantilla==='galeria' || variante==='atelier@2'?'classic':plantilla)+'"] [data-legal-vendedor]').first().waitFor({state:'attached'});
    assert.equal(await f.locator('[data-pie-legal]').count(),1);
    if(plantilla==='galeria') await f.locator('.ga-foot').waitFor({state:'attached'});
    await form.locator('input[name="name"]').fill('Prueba Sintética');
    await form.locator('input[name="email"]').fill('prueba@example.test');
    const correo = editor ? null : page.waitForResponse(r=>r.url().endsWith('/functions/v1/leg-solicitudes-correo') && r.request().method()==='POST');
    await form.getByRole('button',{name:/enviar solicitud/i}).click();
    if (editor) {
      const resultado=await f.evaluate(async baseMock=>{
        const bloqueadas=['leg_solicitud_crear','leg_solicitud_verificar','leg_solicitud_estado','leg_baja_aplicar',
          'leg_baja_estado','leg_preferencia_registrar','leg_consent_registrar','leg_consent_vincular_pedido','create_catalog_order_dedup','leg_datos_tienda-no-permitida']
          .map(x=>'/rest/v1/rpc/'+x).concat(['/functions/v1/track-event','/functions/v1/storefront-track',
            '/functions/v1/leg-solicitudes-correo','/functions/v1/crear-pago','/rest/v1/catalog_orders','/rest/v1/catalog_orders?x=/rest/v1/rpc/leg_datos_tienda']);
        const respuestas=await Promise.allSettled(bloqueadas.map(path=>fetch(baseMock+path,{method:'POST',body:'{}'})));
        navigator.sendBeacon(baseMock+'/functions/v1/storefront-track','prueba');
        return [respuestas.every(x=>x.status==='rejected'),!!window.clarity,!!window.fbq,!!window.gtag,!!localStorage.getItem('pc_attr_last')];
      },MOCK_URL);
      assert.deepEqual(resultado,[true,false,false,false,false]);
      await f.waitForTimeout(200);
      assert.deepEqual(pedidos.filter(x=>!(plantilla==='galeria' && x==='storefront_design_galeria') && !['get_storefront_by_custom_domain','get_storefront_by_slug','get_catalog_shipping_methods',
        'leg_datos_tienda','leg_documentos_tienda','leg_solicitudes_tienda','leg_comercial_tienda',
        'get_company_colors','get_home_section_pins','get_top_selling_products','tryon_available'].includes(x)),[]);
    } else {
      await correo;
      await f.locator('[data-legal-verificar-email]').waitFor();
      assert.match(await f.locator('[data-legal-contacto-alternativo]').innerText(),/showroom@example\.test/);
      assert.equal(pedidos.filter(x=>x==='leg_solicitud_crear').length,1);
      assert.equal(pedidos.filter(x=>x==='leg-solicitudes-correo').length,1);
      await page.goto(base+'/combo/remera-short');
      if (sinComercial) {
        await page.locator('[data-combo-total]:visible').first().waitFor();
        assert.equal(await page.locator('[data-leg="impuestos"]').count(),0);
      } else await page.locator('[data-combo-total]:visible [data-leg="impuestos"]').first().waitFor();
      const banner=page.locator('[data-pc-gestor-consentimiento]');
      await banner.first().waitFor();
      assert.equal(await page.locator('[data-pc-aviso-privacidad]').count(),1);
      await banner.getByRole('button',{name:/rechazar/i}).click();
      await acceso.click();
      await page.locator('[data-legal-formulario="arrepentimiento"]').waitFor();
      assert.match(await page.locator('[data-legal-contacto-alternativo]').innerText(),/sin número de pedido/);
      assert.equal(pedidos.filter(x=>x==='leg_solicitud_crear').length,1);
      const arrep = page.locator('[data-legal-formulario="arrepentimiento"]');
      await arrep.locator('[name=name]').fill('Prueba local');
      await arrep.locator('[name=email]').fill('prueba@example.test');
      await arrep.locator('[name=numero-pedido]').fill('999');
      await arrep.getByRole('button',{name:/enviar solicitud/i}).click();
      await page.getByText(/No pudimos verificar ese pedido/).waitFor();
      assert.ok(await page.locator('[data-legal-contacto-alternativo]').isVisible());
      await arrep.locator('[name=numero-pedido]').fill('57');
      await arrep.getByRole('button',{name:/enviar solicitud/i}).click();
      await page.getByText('AB123-CD456',{exact:true}).first().waitFor();
      assert.equal(pedidos.filter(x=>x==='leg_solicitud_crear').length,3);
      await page.evaluate(([k,val])=>localStorage.setItem(k,JSON.stringify(val)),[K_CART,[linea.remera(),linea.short()]]);
      await page.goto(base+'/carrito');
      // La leyenda puede pintar primero el precio de lista. La fila del
      // ahorro identifica el render en el que se resolvió el combo.
      await page.locator('[data-combo-savings]:visible').first().waitFor();
      const importe=page.locator('[data-leg="impuestos"]:visible').first();
      let leyenda;
      if (sinComercial) assert.equal(await importe.count(),0);
      else {
        await importe.waitFor();
        leyenda=await importe.innerText();
        assert.match(leyenda,/Simulación\s+\$24\.793/i);
      }
      await page.goto(base+'/checkout');
      await completarCheckout(page);
      await page.locator('[data-combo-savings]').first().waitFor({state:'attached'});
      if (sinComercial) assert.equal(await importe.count(),0);
      else {
        await importe.waitFor();
        assert.equal((await importe.innerText()).toLowerCase(),leyenda.toLowerCase(),'mismo importe en carrito y checkout');
      }
      await confirmar(page);
      await page.waitForURL(/checkout\/success/);
      const revision=contrato(orden);
      assert.ok(revision.ok && revision.deCombo.length===2,revision.detalle);
      assert.equal(pedidos.filter(p=>p==='create_catalog_order_dedup').length,1);
      assert.ok(pedidos.includes('leg_consent_vincular_pedido'));
      if(cierre){
        await page.goto(base+'/legal/envios');
        await page.locator('[data-legal-politica-comercial]').getByText('Retiro local de prueba').waitFor();
        if (process.env.CAPTURAS && plantilla==='classic') await page.screenshot({path:join(process.env.CAPTURAS,'politica.png')});
      }
      assert.equal(pedidos.includes('track-event'),false);
      assert.equal(pedidos.includes('storefront-track'),false,'sin medición opcional, incluso con compra');
    }
    if (editor && plantilla === 'classic') {
      // Otra página en el mismo marco, sin parámetros de vista previa.
      await f.goto(base + '/combo/remera-short?fbclid=prueba');
      await f.locator('[data-combo-total]:visible').first().waitFor();
      const grupo=f.locator('[data-combo-slot="g1#0"]:visible').first();
      for(const [talle,id] of [['M',REMERA],['L',ESTAMPADA]]) {
        await grupo.locator('[data-combo-size-filter]').getByRole('button',{name:talle,exact:true}).click();
        const cards=grupo.locator('[data-combo-card]');
        assert.deepEqual(await cards.evaluateAll(xs=>xs.map(x=>x.dataset.comboCard)),[id]);
      }
      assert.ok(!(await f.evaluate(()=>window.clarity || window.fbq || window.gtag || localStorage.getItem('pc_attr_last'))));
      assert.deepEqual(pedidos.filter(x=>x.includes('track') || x.startsWith('leg_consent_') || x.startsWith('clarity_')),[]);
    }
    if (sinComercial) assert.equal(pedidos.includes('leg_comercial_tienda'),false);
    assert.deepEqual(escrituras,[]);
    assert.deepEqual(errores,[]);
    console.log('OK',nombre);
  } catch(e) {
    console.error(nombre,e.message.slice(0,300),pedidos,errores.slice(0,3));
    malas.push(nombre);
  } finally { await ctx.close(); }
}
try {
  // Atelier 2 no está en el catálogo. Se prueba el respaldo Classic. Galería usa PieLegal con piel Classic.
  const casos = cierre ? 'classic,mostrador,atelier,atelier@2,distrito,momentum,galeria' :
    'classic,mostrador@1,mostrador@1+insignias,mostrador,atelier,distrito,momentum';
  for(const id of (process.env.PLANTILLAS || casos).split(',')) {
    await comprobar(id,true);
    await comprobar(id,false);
  }
  assert.deepEqual(malas,[]);
} finally { await browser.close(); await cerrarImagenes(); }
