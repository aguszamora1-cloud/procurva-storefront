// Interruptor APAGADO: la tienda con settings.template = {id:'mostrador',version:1} tiene que ser Classic
// idéntico a la misma tienda sin referencia, sin pedir ni ejecutar nada de Mostrador.
// Uso: node apagado-con-ref.mjs <url build apagado> <motor> <nombre>
import { createRequire } from 'node:module';
const pw = createRequire('C:/Users/Usuario/Desktop/PROYECTOS/ProCurva/')('playwright');
const [URL_BASE, MOTOR = 'chromium', NOMBRE = ''] = process.argv.slice(2);
const TERCEROS = /googletagmanager|google-analytics|googleadservices|doubleclick|facebook\.(com|net)|analytics\.tiktok|c\.bing\.com|clarity\.ms/;
const browser = await pw[MOTOR].launch();

async function foto(ruta, movil, ref) {
  const ctx = await browser.newContext(movil ? { viewport: { width: 390, height: 844 }, isMobile: MOTOR !== 'firefox', hasTouch: true } : { viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return String(k).startsWith('procurva_nl_popup:') ? 'dismissed' : g.call(this, k); }; });
  const red = { assets: new Set(), supa: new Set(), ref: 0 };
  await ctx.route('**/*', async (r) => {
    const u = r.request().url(); const m = r.request().method();
    if (/\/rest\/v1\/rpc\/get_storefront_by_slug/.test(u)) {
      const resp = await r.fetch(); const data = await resp.json();
      const t = Array.isArray(data) ? data[0] : data;
      if (t && typeof t === 'object') {
        t.settings = { ...(t.settings || {}) };
        if (ref) { t.settings.template = { id: 'mostrador', version: 1 }; red.ref++; } else delete t.settings.template;
      }
      return r.fulfill({ response: resp, json: data });
    }
    if (TERCEROS.test(u)) return r.abort();
    if (/supabase\.co\//.test(u) && (/\/functions\/v1\//.test(u) || (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS' && !/\/rpc\/get_/.test(u)))) return r.abort();
    if (/supabase\.co\//.test(u)) red.supa.add(`${m} ${u.split('?')[0].replace(/^.*supabase\.co/, '')}`);
    if (/\/assets\//.test(u)) red.assets.add(u.split('/assets/')[1].replace(/-[A-Za-z0-9_-]{8}\./, '.'));
    return r.continue().catch(() => {});
  });
  const p = await ctx.newPage();
  const errores = []; p.on('pageerror', (e) => errores.push(String(e).slice(0, 160)));
  let url = URL_BASE + ruta;
  if (ruta === 'ficha') {
    await p.goto(URL_BASE + '/productos', { waitUntil: 'load' });
    await p.waitForSelector('a[href*="/producto/"]', { timeout: 45000 });
    url = URL_BASE + new URL(await p.locator('a[href*="/producto/"]').first().getAttribute('href'), URL_BASE).pathname;
  }
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForFunction(() => !!document.querySelector('footer'), null, { timeout: 45000 });
  await p.waitForTimeout(4000);
  const d = await p.evaluate(() => ({
    texto: document.body.innerText.replace(/\d{1,2}:\d{2}(:\d{2})?/g, 'HH:MM').replace(/\s+/g, ' ').trim(),
    plantilla: !!document.querySelector('.tpl-mostrador, .tpl-store, .ms, .ms-card, .ms-ft__g'),
    msGlobal: typeof window.__mostrador !== 'undefined',
    config: (() => { const k = Object.keys(sessionStorage).find((x) => x.startsWith('procurva_store_config_')); try { const c = JSON.parse(sessionStorage.getItem(k) || '{}'); const cfg = c.config || c.data || c; return { clave: k?.split(':')[0], templateRef: cfg.templateRef ?? null, template: cfg.template ?? null }; } catch { return { clave: k }; } })(),
  }));
  await ctx.close();
  return { ...d, assets: [...red.assets].sort(), supa: [...red.supa].sort(), errores, ref: red.ref };
}

let ok = 0, total = 0;
for (const movil of [false, true]) for (const ruta of ['/', '/productos', 'ficha']) {
  total++;
  const a = await foto(ruta, movil, false), b = await foto(ruta, movil, true);
  const dif = [];
  if (!b.ref) dif.push('no se inyectó la referencia');
  if (a.texto !== b.texto) { let i = 0; while (a.texto[i] === b.texto[i]) i++; dif.push(`texto difiere en ${i}: «${a.texto.slice(i - 30, i + 50)}» vs «${b.texto.slice(i - 30, i + 50)}»`); }
  if (b.plantilla || a.plantilla) dif.push('montó una plantilla');
  const mostrador = b.assets.filter((x) => /recipe|RecipeStoreApp|mostrador|TemplateApp/i.test(x));
  if (mostrador.length) dif.push(`pidió ${mostrador}`);
  if (a.assets.join() !== b.assets.join()) dif.push(`archivos distintos: +${b.assets.filter((x) => !a.assets.includes(x))} −${a.assets.filter((x) => !b.assets.includes(x))}`);
  if (a.supa.join() !== b.supa.join()) dif.push('pedidos a supabase distintos');
  if (a.errores.length || b.errores.length) dif.push(`errores ${a.errores} | ${b.errores}`);
  if (!dif.length) ok++;
  console.log(`${dif.length ? 'DIFIERE' : 'igual  '} ${NOMBRE} ${MOTOR} ${movil ? 'celular' : 'escritorio'} ${ruta} · config con ref: ${JSON.stringify(b.config)} · ${b.assets.length} archivos${dif.length ? '\n   ' + dif.join('\n   ') : ''}`);
}
console.log(`${NOMBRE} ${MOTOR}: ${ok}/${total}`);
await browser.close();
