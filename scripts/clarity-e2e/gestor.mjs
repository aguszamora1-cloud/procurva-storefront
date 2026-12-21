// LEG B2 + CLARITY · las protecciones de Clarity con el gestor de consentimiento prendido.
//
// Las demás pruebas de esta carpeta corren con el aviso propio de Clarity. Ésta corre con
// el gestor por categorías (VITE_LEG_CONSENT + leg_consent_config del servidor en «activo»)
// y comprueba que Clarity sigue igual de protegido:
//   G1  sin elegir: aparece UN solo aviso (el gestor) y no sale nada a Clarity
//   G2  «Rechazar todo»: no carga
//   G3  sólo «Medición de visitas» (analítica): no carga; Clarity depende de «Uso de la tienda»
//   G4  sólo «Uso de la tienda» (comportamiento): carga una vez
//   G5  «Aceptar todo»: carga una vez
//   G6  con comportamiento concedido, las rutas legales con datos personales no cargan Clarity
//   G7  con comportamiento concedido, un documento con ?token= (o #token=) no carga Clarity y
//       el valor no llega a ningún envío
//   G8  con comportamiento concedido, el checkout no carga Clarity
//   G9  revocar «Uso de la tienda» desde «Preferencias de privacidad»: el documento siguiente no carga
//   G10 con el build del piloto, sin LEG activo se bloquea Clarity
// Clarity es el DOBLE del laboratorio (comun.mjs): nunca sale nada. No toca la lógica de Clarity.
//
// Uso: node scripts/clarity-e2e/gestor.mjs <dir dists> <dir HAR o sintetica> <dir cert> <dir salida>
// <dir dists>: dist-C construido con VITE_CLARITY_ENABLED=1, VITE_CLARITY_BUSQUEDA_RESUELTA=1,
//   VITE_LEG_TIENDA=1 y VITE_LEG_CONSENT=1 (VITE_LEG_COMERCIAL es indistinto).
import fs from 'node:fs';
import path from 'node:path';
import { chromium, servir, cargarHars, contexto, abrir, esperarCarga, diag, tieneTag } from './comun.mjs';

const [DISTS, HARDIR, CERTDIR, OUT] = process.argv.slice(2);
if (!OUT) { console.error('uso: gestor.mjs <dir dists> <dir HAR o sintetica> <dir cert> <dir salida>'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const cert = { key: path.join(CERTDIR, 'lab.key'), crt: path.join(CERTDIR, 'lab.crt') };
const PUERTO = 8457;
process.env.LAB_HOST_BIND = '127.0.0.1';
const servidor = await servir(path.join(DISTS, 'dist-C'), PUERTO, cert);
const hars = cargarHars(HARDIR);
const PRODUCTO = fs.readFileSync(path.join(HARDIR, 'rsw-producto.txt'), 'utf8').trim();
const MAP = ['www.rosariosportwear.com', 'rosariosportwear.procurva.app'].map((h) => `MAP ${h} 127.0.0.1`).join(', ');
const browser = await chromium.launch({ args: ['--no-proxy-server', `--host-resolver-rules=${MAP}, MAP * ~NOTFOUND`] });
const url = (ruta = '/') => `https://www.rosariosportwear.com:${PUERTO}${ruta}`;

// Respuestas de LEG (todas inventadas). El gestor queda «activo» con las tres categorías.
const CONSENT = { gestor: true, modo: 'activo', version: 3, vigencia_dias: 182, categorias: ['analitica', 'comportamiento', 'publicidad'], analitica_propia: 'requiere_consentimiento' };
const VENDEDOR = { razon_social: 'Tienda de Prueba S.A.', cuit: '30712345671', condicion_iva: 'Responsable Inscripto', domicilio: 'Calle Falsa 123', email: 'hola@tiendadeprueba.test', telefono: '341 555 0000', data_fiscal_url: null, confirmado_en: '2026-12-07T22:10:00+00:00' };
const DOCUMENTOS = [{ tipo: 'privacidad', titulo: 'Política de privacidad', version: 1, vigente_desde: '2026-12-01T15:00:00+00:00' }];

/** Contexto del laboratorio + las RPC de LEG (se registran después: ganan sobre los HAR). */
async function abrirContexto({ gestor = true, propio = true, acuse = true } = {}) {
  const { ctx, registro } = await contexto(browser, { hars, origenLocal: new URL(url()).origin,
    proyecto:'labprueba01', llave: propio ? 'activo' : 'apagada' });
  registro.leg = [];
  await ctx.route(/supabase\.co\/rest\/v1\/rpc\/leg_[a-z_]+/, (r) => {
    const rpc = /rpc\/(leg_[a-z_]+)/.exec(r.request().url())[1];
    registro.leg.push({ rpc, cuerpo: r.request().postData() || '' });
    const respuestas = {
      // RPC real para un host activo con gestor apagado. NULL es host inválido.
      leg_consent_config: gestor ? CONSENT : { ...CONSENT, gestor:false, modo:'apagado' },
      leg_consent_registrar: { ok: acuse, vence_en: new Date(Date.now()+182*86400000).toISOString() },
      leg_consent_vincular_pedido: { ok: true },
      leg_datos_tienda: VENDEDOR,
      leg_documentos_tienda: DOCUMENTOS,
      leg_solicitudes_tienda: { habilitado: true, sin_pedido: true },
    };
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(respuestas[rpc] ?? null) });
  });
  const page = await ctx.newPage();
  return { ctx, registro, page };
}

const soloG7 = process.argv.includes('--solo-g7');
const resultados = [];
async function caso(nombre, fn) {
  if (soloG7 && !nombre.startsWith('G7 ')) return;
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
const GESTOR = 'section[data-pc-gestor-consentimiento]';
const AVISO = 'section[data-pc-aviso-privacidad]';
const consent = (page) => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('pc_consent') || 'null'); } catch { return null; } });
const esperarGestor = async (page) => { await page.locator(GESTOR).waitFor({ state: 'visible', timeout: 20000 }); await page.waitForTimeout(400); };

/** Abre «Configurar», deja prendidas sólo las categorías pedidas y guarda. */
async function elegir(page, prendidas) {
  const g = page.locator(GESTOR);
  if ((await g.getAttribute('data-pc-gestor-consentimiento')) !== 'preferencias') await g.getByRole('button', { name: /configurar/i }).click();
  const NOMBRES = { analitica: /medición de visitas/i, comportamiento: /uso de la tienda/i, publicidad: /publicidad/i };
  for (const [cat, nombre] of Object.entries(NOMBRES)) {
    const sw = g.getByRole('switch', { name: nombre });
    cierto((await sw.count()) === 1, `no está la categoría ${cat}`);
    if (((await sw.getAttribute('aria-checked')) === 'true') !== prendidas.includes(cat)) await sw.click();
  }
  await g.getByRole('button', { name: /guardar mi elección/i }).click();
  await g.waitFor({ state: 'hidden', timeout: 5000 });
}

/**
 * Envíos al doble hechos DESDE un documento cuya URL contiene `marca`. El documento anterior
 * (donde Clarity sí corre) puede despachar su último envío mientras se navega: ése no cuenta;
 * lo que importa es que el documento protegido no envíe nada.
 */
const enviosDesde = (registro, desde, marca) => registro.collect.slice(desde).filter((b) => { try { return String(JSON.parse(b).url || '').includes(marca); } catch { return b.includes(marca); } });

/** Deja concedido «Uso de la tienda» en un documento y devuelve el contexto listo para navegar. */
async function conComportamiento() {
  const c = await abrirContexto();
  await abrir(c.page, url());
  await esperarGestor(c.page);
  await elegir(c.page, ['comportamiento']);
  await esperarCarga(c.page);
  cierto(c.registro.tag.length === 1, `control: con comportamiento concedido Clarity tenía que cargar (pedidos del tag: ${c.registro.tag.length})`);
  return c;
}

await caso('G1 sin elegir: un solo aviso (el gestor), con «Uso de la tienda», y nada sale a Clarity', async () => {
  const { ctx, registro, page } = await abrirContexto();
  await abrir(page, url());
  await esperarGestor(page);
  await esperarCarga(page);
  cierto((await page.locator(AVISO).count()) === 1, `avisos en pantalla: ${await page.locator(AVISO).count()}`);
  cierto(!/microsoft clarity/i.test(await page.locator(AVISO).innerText()) || (await page.locator(GESTOR).count()) === 1, 'no es el gestor');
  const aviso = await page.locator(GESTOR).innerText();
  cierto(aviso.includes('EE. UU.') && aviso.includes('perfiles publicitarios') &&
    aviso.includes('Microsoft Ads'), 'falta información previa antes de aceptar');
  await page.locator(GESTOR).getByRole('button', { name: /configurar/i }).click();
  cierto((await page.locator(GESTOR).getByRole('switch', { name: /uso de la tienda/i }).count()) === 1, 'falta la categoría de Clarity');
  cierto((await page.locator(GESTOR).getByRole('switch', { name: /uso de la tienda/i }).getAttribute('aria-checked')) === 'false', 'la categoría viene prendida');
  cierto(registro.tag.length === 0 && registro.collect.length === 0 && !(await tieneTag(page)), `tag ${registro.tag.length}, envíos ${registro.collect.length}`);
  cierto((await consent(page)) === null, 'se guardó una elección sin que el visitante elija');
  await page.screenshot({ path: path.join(OUT, 'g1-gestor.png') });
  const d = await diag(page);
  await ctx.close();
  return d;
});

await caso('G2 «Rechazar todo»: Clarity no carga, ni en ese documento ni en el siguiente', async () => {
  const { ctx, registro, page } = await abrirContexto();
  await abrir(page, url());
  await esperarGestor(page);
  await page.locator(GESTOR).getByRole('button', { name: /^rechazar todo$/i }).click();
  await esperarCarga(page);
  const c = await consent(page);
  cierto(c?.v === 2 && c.c?.comportamiento?.e === 'denied', `elección: ${JSON.stringify(c)}`);
  await abrir(page, url(PRODUCTO));
  await esperarCarga(page);
  cierto(registro.tag.length === 0 && registro.collect.length === 0 && !(await tieneTag(page)), `tag ${registro.tag.length}, envíos ${registro.collect.length}`);
  cierto((await page.locator(GESTOR).count()) === 0, 'el aviso volvió a aparecer');
  await ctx.close();
});

await caso('G3 sólo «Medición de visitas»: Clarity no carga (no depende de analítica)', async () => {
  const { ctx, registro, page } = await abrirContexto();
  await abrir(page, url());
  await esperarGestor(page);
  await elegir(page, ['analitica']);
  await esperarCarga(page);
  const c = await consent(page);
  cierto(c?.c?.analitica?.e === 'granted' && c.c?.comportamiento?.e === 'denied', `elección: ${JSON.stringify(c)}`);
  await abrir(page, url(PRODUCTO));
  await esperarCarga(page);
  cierto(registro.tag.length === 0 && registro.collect.length === 0 && !(await tieneTag(page)), `tag ${registro.tag.length}, envíos ${registro.collect.length}`);
  const d = await diag(page);
  await ctx.close();
  return d;
});

await caso('G4 sólo «Uso de la tienda»: Clarity carga una vez; publicidad queda denegada', async () => {
  const { ctx, registro, page } = await conComportamiento();
  const c = await consent(page);
  cierto(c?.c?.comportamiento?.e === 'granted' && c.c?.publicidad?.e === 'denied' && c.c?.analitica?.e === 'denied', `elección: ${JSON.stringify(c)}`);
  cierto(c.c.comportamiento.aviso === 3 && registro.leg.some(x => x.rpc === 'leg_consent_registrar' &&
    JSON.parse(x.cuerpo).p_version === 3 && JSON.parse(x.cuerpo).p_categorias.comportamiento === true), 'falta registro v3');
  cierto(await tieneTag(page), 'no está el tag');
  cierto(registro.erroresPagina.length === 0, `errores: ${registro.erroresPagina.join(' | ')}`);
  const d = await diag(page);
  await ctx.close();
  return d;
});

await caso('G5 «Aceptar todo»: Clarity carga una vez', async () => {
  const { ctx, registro, page } = await abrirContexto();
  await abrir(page, url());
  await esperarGestor(page);
  await page.locator(GESTOR).getByRole('button', { name: /^aceptar todo$/i }).click();
  await esperarCarga(page);
  cierto(registro.tag.length === 1 && (await tieneTag(page)), `pedidos del tag: ${registro.tag.length}`);
  await ctx.close();
});

for (const ruta of ['/arrepentimiento', '/privacidad/solicitud', '/solicitudes/verificar?token=TRAMPATOKENLEGAL1', '/baja?token=TRAMPATOKENLEGAL2']) {
  await caso(`G6 con «Uso de la tienda» concedido, ${ruta.split('?')[0]} no carga Clarity${ruta.includes('?') ? ' y el token no sale' : ''}`, async () => {
    const { ctx, registro, page } = await conComportamiento();
    const antes = { tag: registro.tag.length, envios: registro.collect.length };
    await abrir(page, url(ruta));
    await esperarCarga(page);
    cierto(!(await tieneTag(page)), 'el documento legal tiene el tag de Clarity');
    cierto(registro.tag.length === antes.tag, `pedidos del tag en la ruta legal: ${registro.tag.length - antes.tag}`);
    const nuevos = enviosDesde(registro, antes.envios, ruta.split('?')[0]);
    cierto(!/TRAMPATOKENLEGAL/.test(registro.collect.join('\n')) && !/TRAMPATOKENLEGAL/.test(registro.tag.join('\n')), 'el token aparece en un envío a Clarity');
    cierto(nuevos.length === 0, `envíos a Clarity desde la ruta legal: ${nuevos.length}`);
    const d = await diag(page);
    await ctx.close();
    return d;
  });
}

for (const [nombre, sufijo] of [['?token=', '/?token=TRAMPATOKENINICIO'], ['#token=', '/#token=TRAMPATOKENHASH']]) {
  await caso(`G7 con «Uso de la tienda» concedido, un documento con ${nombre} no carga Clarity y el valor no sale`, async () => {
    const { ctx, registro, page } = await conComportamiento();
    const antes = { tag: registro.tag.length, envios: registro.collect.length };
    // Un tick del doble ocurre a los 1500 ms. Forzarlo mientras llega el
    // siguiente HTML para detectar la exposición transitoria del fragmento.
    if (nombre === '#token=') {
      await page.route(url(), async r => {
        if (r.request().isNavigationRequest()) await new Promise(resolve => setTimeout(resolve, 1900));
        await r.continue();
      });
    }
    await abrir(page, url(sufijo));
    await esperarCarga(page);
    cierto(!(await tieneTag(page)), 'el documento con token tiene el tag de Clarity');
    const nuevos = enviosDesde(registro, antes.envios, 'token=');
    cierto(registro.tag.length === antes.tag && nuevos.length === 0, `tag +${registro.tag.length - antes.tag}, envíos desde el documento con token: ${nuevos.length} (${nuevos.map(b=>JSON.parse(b).k).join(',')})`);
    cierto(!/TRAMPATOKEN/.test(registro.collect.join('\n') + registro.tag.join('\n')), 'el token aparece en un envío a Clarity');
    const d = await diag(page);
    cierto(d?.contaminado === true, 'el destino no quedó protegido');
    await ctx.close();
    return d;
  });
}

await caso('G8 con «Uso de la tienda» concedido, el checkout no carga Clarity', async () => {
  const { ctx, registro, page } = await conComportamiento();
  const antes = { tag: registro.tag.length, envios: registro.collect.length };
  await abrir(page, url('/checkout'));
  await esperarCarga(page);
  const nuevos = enviosDesde(registro, antes.envios, '/checkout');
  cierto(!(await tieneTag(page)) && registro.tag.length === antes.tag && nuevos.length === 0, `tag +${registro.tag.length - antes.tag}, envíos desde el checkout: ${nuevos.length}`);
  await ctx.close();
});

await caso('G9 revocar «Uso de la tienda» desde «Preferencias de privacidad»: el documento siguiente no carga Clarity', async () => {
  const { ctx, registro, page } = await conComportamiento();
  await page.getByRole('button', { name: /preferencias de privacidad/i }).first().scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /preferencias de privacidad/i }).first().click();
  await esperarGestor(page);
  await elegir(page, []);
  await page.waitForTimeout(2500); // si corta, recarga sola
  const c = await consent(page);
  cierto(c?.c?.comportamiento?.e === 'denied', `elección: ${JSON.stringify(c)}`);
  const antes = { tag: registro.tag.length, envios: registro.collect.length };
  await abrir(page, url(PRODUCTO));
  await esperarCarga(page);
  const nuevos = enviosDesde(registro, antes.envios, PRODUCTO);
  cierto(!(await tieneTag(page)) && registro.tag.length === antes.tag && nuevos.length === 0, `después de revocar: tag +${registro.tag.length - antes.tag}, envíos desde el documento nuevo: ${nuevos.length}`);
  await ctx.close();
});

await caso('G10 sin gestor activo ni aviso alternativo ni captura aunque haya permiso previo', async () => {
  const { ctx, registro, page } = await abrirContexto({ gestor: false });
  await ctx.addInitScript(() => localStorage.setItem('pc_consent', JSON.stringify({v:2,c:{comportamiento:{e:'granted',ts:Date.now(),aviso:3}}})));
  await abrir(page, url());
  await esperarCarga(page);
  cierto((await page.locator(GESTOR).count()) === 0, 'apareció el gestor');
  cierto((await page.locator(AVISO).count()) === 0, 'apareció otro aviso');
  cierto(registro.tag.length === 0 && registro.collect.length === 0, `tag ${registro.tag.length}, envíos ${registro.collect.length}`);
  await ctx.close();
});

await caso('G11 otra sesión con llave cerrada y aceptación total nunca mide Clarity', async () => {
  const { ctx, registro, page } = await abrirContexto({ propio: false });
  await page.setViewportSize({width:390,height:760});
  await abrir(page,url());
  await esperarGestor(page);
  cierto(!(await page.locator(GESTOR).innerText()).includes('Microsoft'), 'aviso ajeno');
  await page.locator(GESTOR).getByRole('button',{name:/^aceptar todo$/i}).click();
  await esperarCarga(page);
  cierto(registro.clarityRpc.length > 0 && registro.tag.length === 0 && registro.collect.length === 0 && !(await tieneTag(page)), 'carga en la sesión de control');
  await ctx.close();
});

await caso('G12 sin acuse de LEG no se concede ni se mide', async () => {
  const { ctx, registro, page } = await abrirContexto({ acuse: false });
  await page.setViewportSize({ width:390, height:760 });
  await abrir(page,url());
  await esperarGestor(page);
  await page.locator(GESTOR).getByRole('button',{name:/^aceptar todo$/i}).click();
  await esperarCarga(page);
  cierto(registro.leg.some(x=>x.rpc==='leg_consent_registrar') && (await consent(page))?.c?.comportamiento?.e !== 'granted'
    && registro.tag.length === 0 && registro.collect.length === 0 && !(await tieneTag(page)), 'se concedió sin acuse');
  await ctx.close();
});
await browser.close();
servidor.close?.();
const bien = resultados.filter((r) => r.ok).length;
fs.writeFileSync(path.join(OUT, soloG7 ? 'gestor-g7.json' : 'gestor.json'), JSON.stringify(resultados, null, 2));
console.log(`\n${bien}/${resultados.length} · GESTOR + CLARITY E2E`);
process.exit(bien === resultados.length && (!soloG7 || bien === 2) ? 0 : 1);
