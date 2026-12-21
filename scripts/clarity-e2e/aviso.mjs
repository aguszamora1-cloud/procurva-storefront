// CLARITY-1C.3 · pruebas en navegador del aviso de privacidad V2.
//
// Uso: node scripts/clarity-e2e/aviso.mjs <dir dists> <dir HAR> <dir cert> <dir salida>
// <dir dists>: dist-B (rama, apagado) y dist-C (rama, laboratorio RSW).
// Clarity es el DOBLE del laboratorio: nunca sale nada.
import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices, servir, cargarHars, contexto, abrir, esperarCarga, tieneTag } from './comun.mjs';

const [DISTS, HARDIR, CERTDIR, OUT] = process.argv.slice(2);
fs.mkdirSync(path.join(OUT, 'capturas'), { recursive: true });
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const PUERTOS = { B: 8452, C: 8453 };
const servidores = [];
for (const [v, p] of Object.entries(PUERTOS)) servidores.push(await servir(path.join(DISTS, `dist-${v}`), p, cert));
const hars = cargarHars(HARDIR);
const producto = fs.readFileSync(path.join(HARDIR, 'rsw-producto.txt'), 'utf8').trim();
const MAP = ['www.rosariosportwear.com', 'rosariosportwear.procurva.app', 'mayoristarosario.procurva.app', 'indumentaria-vr.procurva.app'].map((h) => `MAP ${h} 127.0.0.1`).join(', ');
const browser = await chromium.launch({ args: [`--host-resolver-rules=${MAP}`] });
const url = (v, host, ruta = '/') => `https://${host}:${PUERTOS[v]}${ruta}`;
const WWW = 'www.rosariosportwear.com';
const VR = 'indumentaria-vr.procurva.app';
const TEXTO = 'Uso de la tienda con Microsoft Clarity. Al aceptar «Uso de la tienda» autorizás enviar tus identificadores e interacciones a Microsoft en EE. UU.';
const ABSOLUTAS = /publicidad|cookie|nunca|anónim|anonim|responsable|no se usa para|sin ver|no registra/i;

const resultados = [];
async function caso(nombre, fn) {
  const t0 = Date.now();
  try {
    const detalle = await fn();
    resultados.push({ nombre, ok: true, ms: Date.now() - t0, detalle: detalle ?? null });
    console.log(`ok    ${nombre}`);
  } catch (e) {
    resultados.push({ nombre, ok: false, ms: Date.now() - t0, error: String(e?.stack || e).slice(0, 1500) });
    console.log(`FALLA ${nombre}\n      ${String(e?.message || e).split('\n')[0]}`);
  }
}
const cierto = (c, m) => { if (!c) throw new Error(m); };
const AVISO = 'section[data-pc-aviso-privacidad]';
const visible = (page) => page.locator(AVISO).isVisible().catch(() => false);
const esperarAviso = (page) => page.locator(AVISO).waitFor({ state: 'visible', timeout: 15000 });
const captura = (page, n) => page.screenshot({ path: path.join(OUT, 'capturas', `${n}.png`) }).catch(() => {});
const consentimiento = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pc_consent') || 'null')?.c?.comportamiento?.e ?? null);

/** ¿Lo que hay en el centro del elemento es el propio elemento (o algo adentro)? */
const libre = (loc) => loc.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const arriba = document.elementFromPoint(x, y);
  return { libre: !!arriba && (el === arriba || el.contains(arriba)), tapado: arriba && !el.contains(arriba) ? (arriba.closest('[data-pc-aviso-privacidad]') ? 'aviso' : `${arriba.tagName} «${(arriba.textContent || '').trim().slice(0, 40)}» en y=${Math.round(y)} de ${innerHeight}; botón «${el.textContent.trim().slice(0, 30)}»`) : null, y: Math.round(y) };
});

/** Contraste WCAG del color de texto de `sel` contra el fondo de la tarjeta. */
const contraste = (page, sel) => page.evaluate(([s, a]) => {
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
  const lum = ({ r, g, b }) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  const card = document.querySelector(a);
  const bg = parse(getComputedStyle(card).backgroundColor);
  const out = [];
  for (const el of document.querySelectorAll(s)) {
    const fg = parse(getComputedStyle(el).color);
    const mix = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
    const [l1, l2] = [lum(mix), lum(bg)].sort((x, y) => y - x);
    out.push(Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100);
  }
  return out;
}, [sel, AVISO]);

// ── Escritorio ───────────────────────────────────────────────────────────────
await caso('escritorio: aparece en la primera visita con el texto aprobado y sin afirmaciones absolutas', async () => {
  const { ctx } = await contexto(browser, { hars });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW));
  await esperarAviso(page);
  const texto = (await page.locator(`${AVISO} > p`).first().innerText()).replace(/\s+/g, ' ').trim();
  cierto(texto.startsWith(TEXTO), `texto: ${texto}`);
  cierto(texto.includes('perfiles publicitarios') && texto.includes('Microsoft Ads'), 'faltan las finalidades y la señal denegada');
  cierto(/Más información$/.test(texto), `falta "Más información": ${texto}`);
  await page.locator(`${AVISO} .pcp-mas`).click();
  const todo = await page.locator(AVISO).innerText();
  cierto(!ABSOLUTAS.test(todo), `afirmación absoluta: ${todo.match(ABSOLUTAS)?.[0]}`);
  cierto((await page.locator(`${AVISO} .pcp-mas`).getAttribute('aria-expanded')) === 'true', 'aria-expanded');
  await captura(page, 'escritorio-mas-informacion');
  await ctx.close();
  return { texto };
});

await caso('escritorio: estructura V2 (400 px abajo a la izquierda, botones 44 px idénticos)', async () => {
  const { ctx } = await contexto(browser, { hars });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW));
  await esperarAviso(page);
  await page.waitForTimeout(1000);
  const m = await page.evaluate((a) => {
    const c = document.querySelector(a).getBoundingClientRect();
    const bs = [...document.querySelectorAll(`${a} .pcp-btn`)];
    const est = (b) => { const s = getComputedStyle(b); return [s.height, s.borderTopWidth, s.borderTopColor, s.backgroundColor, s.color, s.fontSize, s.fontWeight, s.borderRadius].join('|'); };
    return { ancho: Math.round(c.width), izq: Math.round(c.left), abajo: Math.round(innerHeight - c.bottom), alto: Math.round(c.height), botones: bs.map((b) => [Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().height)]), iguales: est(bs[0]) === est(bs[1]), textos: bs.map((b) => b.textContent.trim()), nombres: bs.map((b) => b.getAttribute('aria-label')) };
  }, AVISO);
  cierto(m.ancho === 400 && m.izq === 24 && m.abajo === 24, `posición ${JSON.stringify(m)}`);
  cierto(m.botones.every(([, h]) => h === 44) && m.botones[0][0] === m.botones[1][0], `botones ${JSON.stringify(m.botones)}`);
  cierto(m.iguales, 'Aceptar y Rechazar con estilos distintos');
  cierto(m.textos.join() === 'Rechazar,Aceptar', `textos ${m.textos}`);
  await captura(page, 'escritorio-inicial');
  await ctx.close();
  return m;
});

await caso('escritorio: colores del tema de la tienda y contraste AA de todos los textos', async () => {
  const { ctx } = await contexto(browser, { hars });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW));
  await esperarAviso(page);
  await page.locator(`${AVISO} .pcp-mas`).click();
  const tema = await page.evaluate((a) => {
    const raiz = getComputedStyle(document.documentElement);
    const sonda = document.createElement('div');
    document.body.appendChild(sonda);
    const resolver = (v) => { sonda.style.color = raiz.getPropertyValue(v).trim(); return getComputedStyle(sonda).color; };
    const c = getComputedStyle(document.querySelector(a));
    const r = { fondo: c.backgroundColor, fondoTema: resolver('--color-background'), borde: c.borderTopColor, textoTema: resolver('--color-text') };
    sonda.remove();
    return r;
  }, AVISO);
  cierto(tema.fondo === tema.fondoTema && tema.borde === tema.textoTema, `tema ${JSON.stringify(tema)}`);
  const principal = await contraste(page, `${AVISO} > p`);
  const secundarios = await contraste(page, `${AVISO} dd`);
  const minimo = Math.min(...principal, ...secundarios);
  cierto(minimo >= 4.5, `contraste mínimo ${minimo}`);
  await ctx.close();
  return { tema, principal, secundarios };
});

await caso('Rechazar: se cierra, guarda "denied", Clarity no carga y el aviso no vuelve', async () => {
  const { ctx, registro } = await contexto(browser, { hars });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW));
  await esperarAviso(page);
  await page.getByRole('button', { name: 'Rechazar Microsoft Clarity' }).click();
  await esperarCarga(page);
  cierto(!(await visible(page)), 'sigue visible');
  cierto((await consentimiento(page)) === 'denied', 'no guardó denied');
  cierto(!(await tieneTag(page)) && registro.tag.length === 0, 'cargó Clarity');
  await abrir(page, url('C', WWW, producto));
  await page.waitForTimeout(2500);
  cierto(!(await visible(page)), 'reapareció al navegar');
  await ctx.close();
});

await caso('Aceptar: se cierra, guarda "granted" y Clarity carga una sola vez', async () => {
  const { ctx, registro } = await contexto(browser, { hars });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW));
  await esperarAviso(page);
  cierto(registro.tag.length === 0, 'Clarity cargó antes de aceptar');
  await page.getByRole('button', { name: 'Aceptar Microsoft Clarity' }).click();
  await esperarCarga(page);
  cierto(!(await visible(page)), 'sigue visible');
  cierto((await consentimiento(page)) === 'granted', 'no guardó granted');
  cierto(registro.tag.length === 1, `tags: ${registro.tag.length}`);
  await ctx.close();
});

await caso('pie: "Preferencias de privacidad" reabre con la elección actual y el foco; rechazar corta Clarity', async () => {
  const { ctx, registro } = await contexto(browser, { hars, consentimiento: 'granted' });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW));
  await esperarCarga(page);
  cierto(await tieneTag(page), 'Clarity no cargó con consentimiento');
  cierto(!(await visible(page)), 'aviso visible con elección vigente');
  const enlace = page.getByRole('button', { name: 'Preferencias de privacidad' });
  await enlace.scrollIntoViewIfNeeded();
  await enlace.click();
  await esperarAviso(page);
  const estado = await page.locator(`${AVISO} .pcp-estado`).innerText();
  const hoy = new Date().toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' });
  cierto(estado === `Tu elección actual: aceptaste, el ${hoy}.`, `estado: ${estado}`);
  cierto(await page.evaluate((a) => document.activeElement === document.querySelector(a), AVISO), 'el foco no fue al aviso');
  const estadoContraste = await contraste(page, `${AVISO} .pcp-estado`);
  cierto(estadoContraste[0] >= 4.5, `contraste estado ${estadoContraste}`);
  await captura(page, 'escritorio-reabierto');
  const t0 = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('button', { name: 'Rechazar Microsoft Clarity' }).click();
  await page.waitForFunction((t) => performance.timeOrigin !== t, t0, { timeout: 15000 }).catch(() => {});
  await abrir(page, page.url()).catch(() => {});
  await esperarCarga(page);
  cierto((await consentimiento(page)) === 'denied', 'no guardó denied');
  cierto(!(await tieneTag(page)), 'Clarity sigue presente');
  cierto(registro.tag.length === 1, `tags: ${registro.tag.length}`);
  await ctx.close();
});

await caso('otra pestaña elige: el aviso se cierra en todas', async () => {
  const { ctx } = await contexto(browser, { hars });
  const p1 = await ctx.newPage();
  await abrir(p1, url('C', WWW));
  await esperarAviso(p1);
  const p2 = await ctx.newPage();
  await abrir(p2, url('C', WWW, producto));
  await esperarAviso(p2);
  await p2.getByRole('button', { name: 'Rechazar Microsoft Clarity' }).click();
  await p1.waitForTimeout(1500);
  cierto(!(await visible(p1)), 'sigue visible en la otra pestaña');
  await ctx.close();
});

for (const [nombre, v, host, ruta] of [
  ['tienda sin el piloto (build apagado)', 'B', WWW, '/'],
  ['otra empresa (VR) en el build del piloto', 'C', VR, '/'],
  ['checkout (ruta excluida)', 'C', WWW, '/checkout'],
  ['reseña (ruta excluida)', 'C', WWW, '/resena'],
]) {
  await caso(`no aparece: ${nombre}; sin enlace en el pie y sin bajar el chunk`, async () => {
    const { ctx } = await contexto(browser, { hars });
    const page = await ctx.newPage();
    const chunks = [];
    page.on('request', (r) => { if (/AvisoPrivacidad(Gestor|Tarjeta)/.test(r.url())) chunks.push(r.url()); });
    await abrir(page, url(v, host, ruta));
    await page.waitForTimeout(4000);
    cierto(!(await visible(page)), 'aviso visible');
    if (ruta === '/') {
      cierto((await page.getByRole('button', { name: 'Preferencias de privacidad' }).count()) === 0, 'enlace en el pie');
      cierto(chunks.length === 0, `bajó el chunk: ${chunks.length}`);
    }
    await ctx.close();
  });
}

await caso('newsletter: el popup no aparece mientras el aviso está abierto', async () => {
  const { ctx } = await contexto(browser, { hars, conNewsletter: true });
  const page = await ctx.newPage();
  await abrir(page, url('C', WWW));
  await esperarAviso(page);
  await page.waitForTimeout(12000);
  const dialogos = await page.locator('[role=dialog]').evaluateAll((ds) => ds.filter((d) => { const r = d.getBoundingClientRect(); return r.height > 0 && r.right > 0 && r.left < innerWidth; }).length);
  cierto(dialogos === 0 && (await visible(page)), `dialogos visibles: ${dialogos}`);
  await ctx.close();
});

// ── Celular: nunca tapa las acciones comerciales ─────────────────────────────
// iPhone SE (3rd gen) = 375 × 667, la pantalla chica de referencia (20,5 % aprobado).
// iPhone SE (1ª gen) = 320 × 568: caso extremo, sin tope de porcentaje.
for (const disp of ['iPhone 13', 'iPhone SE (3rd gen)', 'iPhone SE']) {
  const corto = disp.replace(/[\s()]+/g, '-').replace(/-$/, '').toLowerCase();
  const extremo = disp === 'iPhone SE';

  await caso(`${disp}: dimensiones V2 (ancho con 8 px de margen, botones 44 px)`, async () => {
    const { ctx } = await contexto(browser, { hars, device: devices[disp] });
    const page = await ctx.newPage();
    await abrir(page, url('C', WWW));
    await esperarAviso(page);
    await page.waitForTimeout(1000);
    const m = await page.evaluate((a) => { const c = document.querySelector(a).getBoundingClientRect(); return { izq: Math.round(c.left), der: Math.round(innerWidth - c.right), alto: Math.round(c.height), pct: Math.round((c.height / innerHeight) * 1000) / 10, botones: [...document.querySelectorAll(`${a} .pcp-btn`)].map((b) => Math.round(b.getBoundingClientRect().height)) }; }, AVISO);
    cierto(m.izq === 8 && m.der === 8, `márgenes ${JSON.stringify(m)}`);
    cierto(m.botones.every((h) => h === 44), `botones ${m.botones}`);
    if (!extremo) cierto(m.pct <= 21, `ocupa ${m.pct} %`);
    await captura(page, `${corto}-inicial`);
    await ctx.close();
    return m;
  });

  await caso(`${disp}: ficha con la barra fija de compra — el aviso sube y "Agregar" queda libre`, async () => {
    const { ctx } = await contexto(browser, { hars, device: devices[disp] });
    const page = await ctx.newPage();
    await abrir(page, url('C', WWW, producto));
    await esperarAviso(page);
    // La barra fija aparece al bajar más allá del botón principal.
    for (let i = 0; i < 6; i++) { await page.evaluate(() => window.scrollBy(0, 400)); await page.waitForTimeout(250); }
    await page.waitForTimeout(1200);
    const barra = page.locator('div.fixed.inset-x-0.bottom-0').filter({ has: page.locator('button') }).first();
    cierto(await barra.isVisible(), 'la barra fija no apareció');
    const r = await page.evaluate((a) => {
      const aviso = document.querySelector(a).getBoundingClientRect();
      const b = [...document.querySelectorAll('div.fixed.inset-x-0.bottom-0')].find((d) => d.querySelector('button') && d.getBoundingClientRect().height > 0).getBoundingClientRect();
      return { avisoAbajo: Math.round(aviso.bottom), barraArriba: Math.round(b.top) };
    }, AVISO);
    cierto(r.avisoAbajo <= r.barraArriba, `el aviso pisa la barra: ${JSON.stringify(r)}`);
    const boton = barra.locator('button').last();
    const l = await libre(boton);
    cierto(l.libre, `botón de la barra tapado por ${l.tapado}`);
    await captura(page, `${corto}-ficha-barra`);
    await ctx.close();
    return r;
  });

  await caso(`${disp}: el aviso no mueve nada (CLS 0) en la portada y en la ficha con barra fija`, async () => {
    const { ctx } = await contexto(browser, { hars, device: devices[disp] });
    await ctx.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
    const page = await ctx.newPage();
    const r = {};
    for (const [n, ruta] of [['portada', '/'], ['ficha', producto]]) {
      await abrir(page, url('C', WWW, ruta));
      await esperarAviso(page);
      await page.waitForTimeout(3000);
      r[n] = await page.evaluate(() => Math.round(window.__cls * 10000) / 10000);
    }
    cierto(r.portada === 0 && r.ficha === 0, `CLS ${JSON.stringify(r)}`);
    await ctx.close();
    return r;
  });

  await caso(`${disp}: "Agregar al carrito", cajón y "Finalizar compra" usables con el aviso abierto`, async () => {
    const { ctx } = await contexto(browser, { hars, device: devices[disp] });
    const page = await ctx.newPage();
    await abrir(page, url('C', WWW, producto));
    await esperarAviso(page);
    // El botón dice "Elegí opción" hasta elegir talle: se elige con un toque real.
    await page.locator('label:has(input[type=radio])').first().waitFor({ timeout: 20000 });
    const talle = page.locator('label:has(input[type=radio]:not([disabled]))').filter({ hasText: /^\s*(M|L|S|XL|U|ÚNICO|\d{2})\s*$/i }).first();
    await talle.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(900);
    const lt = await libre(talle);
    cierto(lt.libre, `talle tapado por ${lt.tapado}`);
    await talle.click();
    const agregar = page.locator('button:visible').filter({ hasText: /agregar|añadir|sumar al carrito/i }).first();
    await agregar.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(1000);
    const la = await libre(agregar);
    cierto(la.libre, `"Agregar" tapado por ${la.tapado}`);
    await agregar.click(); // clic real, sin force
    const fin = page.getByRole('button', { name: /finalizar compra/i }).or(page.getByRole('link', { name: /finalizar compra/i })).first();
    await fin.waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(800);
    const lf = await libre(fin);
    cierto(lf.libre, `"Finalizar compra" del cajón tapado por ${lf.tapado}`);
    await captura(page, `${corto}-cajon`);
    // Página del carrito: "Finalizar compra" se puede llevar por encima del aviso.
    await abrir(page, url('C', WWW, '/carrito'));
    await esperarAviso(page);
    const finCarrito = page.getByRole('button', { name: /finalizar compra/i }).or(page.getByRole('link', { name: /finalizar compra/i })).first();
    await finCarrito.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(1000);
    const lc = await libre(finCarrito);
    cierto(lc.libre, `"Finalizar compra" del carrito tapado por ${lc.tapado}`);
    // Al final de la página el pie también queda por encima del aviso.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(1000);
    const pie = await libre(page.locator('footer').last().locator('span').filter({ hasText: '©' }).first());
    cierto(pie.libre, `el pie queda debajo del aviso (${pie.tapado})`);
    await captura(page, `${corto}-carrito`);
    await ctx.close();
  });

  await caso(`${disp}: listado — el botón "Filtros" queda libre`, async () => {
    const { ctx } = await contexto(browser, { hars, device: devices[disp] });
    const page = await ctx.newPage();
    await abrir(page, url('C', WWW, '/productos'));
    await esperarAviso(page);
    await page.waitForTimeout(1200);
    const filtros = page.locator('button.fixed').filter({ hasText: /filtr/i }).first();
    if (!(await filtros.count()) || !(await filtros.isVisible())) return 'sin botón Filtros en esta tienda';
    const l = await libre(filtros);
    cierto(l.libre, `"Filtros" tapado por ${l.tapado}`);
    await captura(page, `${corto}-listado`);
    await ctx.close();
  });
}

// ── Primer pintado: el aviso y el enlace del pie no lo atrasan ───────────────
// La respuesta del servidor llega antes de que la tienda pinte. El aviso (y su chunk) y el
// enlace «Preferencias de privacidad» se montan recién después del primer pintado.
const ENLACE_PIE = 'footer button:has-text("Preferencias de privacidad")';
const tiemposPintado = (page) => page.evaluate(() => {
  const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null;
  const chunk = performance.getEntriesByType('resource').find((r) => /AvisoPrivacidadGestor/.test(r.name));
  return { fcp: fcp === null ? null : Math.round(fcp), chunk: chunk ? Math.round(chunk.startTime) : null };
});
for (const [nombre, device, cpu] of [['escritorio', null, 1], ['celular (Pixel 7, CPU x4)', devices['Pixel 7'], 4]]) {
  await caso(`primer pintado, ${nombre}: el aviso se baja y aparece después de pintar; sin elección no sale nada a Clarity`, async () => {
    const { ctx, registro } = await contexto(browser, { hars, ...(device ? { device } : {}) });
    const page = await ctx.newPage();
    if (cpu > 1) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu }); }
    await page.bringToFront();
    await abrir(page, url('C', WWW, producto));
    await esperarAviso(page);
    const t = await tiemposPintado(page);
    cierto(t.fcp !== null && t.chunk !== null, `sin medición: ${JSON.stringify(t)}`);
    cierto(t.chunk >= t.fcp, `el aviso se bajó antes del primer pintado: ${JSON.stringify(t)}`);
    cierto(registro.clarityRpc.length >= 1, 'el servidor no fue consultado');
    cierto((await page.locator(ENLACE_PIE).count()) === 1, 'falta el enlace del pie');
    await esperarCarga(page);
    cierto(registro.tag.length === 0 && registro.collect.length === 0 && !(await tieneTag(page)), 'salió algo a Clarity sin elección');
    cierto(await visible(page), 'el aviso se fue solo');
    await ctx.close();
    return t;
  });
}

await caso('red lenta en celular (la base responde con 1,5 s de demora, CPU x4): el aviso aparece igual y Aceptar carga Clarity', async () => {
  const { ctx, registro } = await contexto(browser, { hars, device: devices['Pixel 7'] });
  await ctx.route(/supabase\.co\//, async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.fallback(); });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.bringToFront();
  await abrir(page, url('C', WWW));
  await esperarAviso(page);
  const t = await tiemposPintado(page);
  cierto(registro.tag.length === 0, 'Clarity cargó antes de elegir');
  await page.locator(`${AVISO} .pcp-btn`).filter({ hasText: /acept/i }).first().click();
  await page.waitForTimeout(8000);
  cierto((await consentimiento(page)) === 'granted', 'no guardó la elección');
  cierto(registro.tag.length === 1, `Clarity debía cargar una vez tras aceptar: ${registro.tag.length}`);
  cierto(!(await visible(page)), 'el aviso no se cerró');
  await ctx.close();
  return t;
});

await caso('pie a la vista desde la carga (pantalla alta): el enlace aparece después del pintado y no mueve nada (CLS 0)', async () => {
  const { ctx } = await contexto(browser, { hars, consentimiento: 'denied', device: { viewport: { width: 1366, height: 6000 } } });
  await ctx.addInitScript(() => {
    window.__cls = 0;
    window.__movidos = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__cls += e.value;
        for (const f of e.sources || []) window.__movidos.push(`${f.node?.nodeName || '?'} ${(f.node?.textContent || '').trim().slice(0, 40)}`);
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  const page = await ctx.newPage();
  await page.bringToFront();
  await abrir(page, url('C', WWW, producto));
  await page.locator(ENLACE_PIE).waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => {
    const pie = document.querySelector('footer').getBoundingClientRect();
    return { cls: Math.round(window.__cls * 10000) / 10000, movidos: window.__movidos.slice(0, 6), pieALaVista: pie.top < innerHeight && pie.bottom > 0 };
  });
  cierto(r.pieALaVista, 'el pie no quedó a la vista: la prueba no mide lo que dice');
  cierto(r.cls === 0, `el enlace del pie movió contenido: ${JSON.stringify(r)}`);
  cierto(!(await visible(page)), 'con rechazo vigente el aviso no debe abrirse solo');
  await captura(page, 'pie-a-la-vista');
  await ctx.close();
  return r;
});

await browser.close();
for (const s of servidores) s.close();
const ok = resultados.filter((r) => r.ok).length;
fs.writeFileSync(path.join(OUT, 'resultado-aviso.json'), JSON.stringify({ fecha: new Date().toISOString(), ok, total: resultados.length, resultados }, null, 2));
console.log(`${ok}/${resultados.length} · AVISO E2E`);
process.exit(ok === resultados.length ? 0 : 1);
