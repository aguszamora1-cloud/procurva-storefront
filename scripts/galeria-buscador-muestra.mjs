/** Ejecutar después del build del ejemplo. PW_DEPS apunta a node_modules con playwright. */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_DEPS ? resolve(process.env.PW_DEPS, 'playwright') : 'playwright');
const html = readFileSync(new URL('../dist/plantillas/ejemplo.html', import.meta.url));
const origin = 'http://127.0.0.1:5899';
const browser = await chromium.launch({channel:process.env.PW_CHANNEL || 'chrome'});
try {
  for (const [width, method] of [[390,'button'],[1366,'enter']]) {
    const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
    const calls = [];
    const errors = [];
    await context.route('**/*', route => {
      const req = route.request();
      if(req.method() === 'GET' && req.url() === origin + '/')
        return route.fulfill({contentType:'text/html', body:
          '<iframe width="100%" height="800" sandbox="allow-scripts" onload="this.contentWindow.postMessage({type:\'pc-example\',action:\'start\',value:\'galeria\'},\'*\')" src="/plantillas/ejemplo.html?recipe=galeria"></iframe>'});
      if(req.method() === 'GET' && req.url() === origin + '/plantillas/ejemplo.html?recipe=galeria')
        return route.fulfill({contentType:'text/html', body:html});
      calls.push(req.resourceType());
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', e=>errors.push(e.message));
    page.on('console', m=>{if(m.text().includes('Blocked form submission')) errors.push(m.text())});
    await page.goto(origin);
    const frame = page.frameLocator('iframe');
    await frame.locator('button[aria-label="Buscar"]:visible').first().click();
    const input = frame.locator('.ga-search input');
    await input.fill('Trenza');
    if(method === 'button') await frame.locator('.ga-search button').click();
    else await input.press('Enter');
    await frame.locator('h1').filter({hasText:/Trenza/i}).waitFor({timeout:5000});
    await frame.getByRole('button',{name:'Compra rápida de Pulóver Trenza'}).waitFor();
    assert.equal(await input.isVisible(), false);
    assert.equal(await frame.getByRole('button',{name:'Compra rápida de Camisa Duna'}).count(),0);
    assert.equal(await page.locator('iframe').getAttribute('sandbox'),'allow-scripts');
    assert.deepEqual(errors,[]);
    assert.deepEqual(calls,[]);
    if(process.env.QA_OUT)await page.screenshot({path:resolve(process.env.QA_OUT,'buscador-'+width+'.png')});
    console.log('OK',width,method,'una prenda, sin llamadas externas ni envío nativo');
    await context.close();
  }
} finally { await browser.close(); }
