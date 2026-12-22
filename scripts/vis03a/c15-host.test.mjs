/**
 * VIS-03.A · C15 · Host de recetas (A.7b, ESTRICTA, parte estática).
 *
 * RecipeApp es el segundo montaje de plantillas. Sólo existe en desarrollo: lo
 * levanta `npm run dev:recipe` con una entrada fuera de `src/`. Esta prueba
 * exige, sobre el código:
 *
 *  HO-1  Mismos proveedores de datos, en el mismo orden, que TemplateApp y que
 *        Classic. Ninguno de más ni de menos.
 *  HO-2  Mismas rutas y mismas páginas que TemplateApp (checkout, resultados,
 *        promo, reseña y páginas de texto son las de Classic).
 *  CL-1  ClarityLoader y AvisoPrivacidad, los de Classic, una vez cada uno,
 *        dentro del router y del carrito, sin condiciones del host.
 *  CL-2  El host no agrega ni quita condiciones de Clarity: no mira el
 *        consentimiento, la vista previa ni las rutas.
 *  PV-2  El aviso es el componente de Classic; el host no trae copia.
 *  PV-3  «Preferencias de privacidad»: las plantillas no leen Clarity; la
 *        disponibilidad la entrega cada montaje con useClarityDisponible (la
 *        condición del pie de Classic) y es obligatoria. La ofrece el pie de la
 *        plantilla o el host, según declare la receta.
 *  BA-1  Banner de vista previa del onboarding: el de Classic, una vez.
 *  FU-1  Cada receta declara sus fuentes con los orígenes a preconectar.
 *  FU-2  El host pide los preconnect antes de la hoja, sin repetirlos, y los
 *        retira al desmontar.
 *  FU-3  La hoja pide display=swap.
 *  PP-1  Primer pintado: el host retiene la ruta sólo si la receta lo declara,
 *        y la declaración coincide con lo que hacen las páginas del kit.
 *  EN-1  Entrada sólo de desarrollo: App.tsx, main.tsx, index.html y
 *        vite.config.ts iguales a la base; nada de `src/` importa el host ni la
 *        entrada; la entrada reusa main.tsx y cambia sólo qué componente monta.
 *  EN-2  La entrada instala la guarda de escrituras antes que nada y siempre; es
 *        vista previa de desarrollo (sin analítica) salvo para el arnés, que no
 *        se puede pedir por URL.
 *  EN-5  La salvedad de Clarity del arnés (H0.2) no se prende por URL, por algo
 *        guardado ni por configuración, y no llega al build de producción.
 *  EN-3  Las pantallas previas de la entrada son las de Classic, con los mismos
 *        estados que el Gate de App.tsx.
 *
 * A.8: el montaje de la entrada es dev/recipe/RecipeMount.tsx, que llega a
 * Atelier 2 por el registro, con el catálogo de prueba de dev/recipe/devCatalog.ts.
 * Lo que exige el registro está en c16-registro.test.mjs.
 *
 * Lo que se ve en el navegador (consentimiento, Clarity, vista previa, fuentes en
 * el documento) está en scripts/vis03a/recipe-privacidad.mjs.
 */
import { test } from 'node:test';
import { transformSync } from 'esbuild';
import assert from 'node:assert/strict';
import { BASE, BASE_LEG, exists, files, gitShow, importsOf, read, report, stripComments, table } from './lib.mjs';

const norm = (s) => stripComments(s).replace(/\s+/g, ' ');
const HOST_FILE = 'src/templates/host/RecipeApp.tsx';
const HOST = norm(read(HOST_FILE));
const TEMPLATE_APP = norm(read('src/templates/TemplateApp.tsx'));
const APP = norm(read('src/App.tsx'));
const ENTRY_FILE = 'dev/recipe/RecipeDevApp.tsx';
const ENTRY = norm(read(ENTRY_FILE));
const MOUNT_FILE = 'dev/recipe/RecipeMount.tsx';
const MOUNT = norm(read(MOUNT_FILE));
const GUARD = norm(read('dev/recipe/guard.ts'));
const FONTS = norm(read('src/templates/host/useRecipeFonts.ts'));
const count = (text, needle) => text.split(needle).length - 1;

/** Proveedores (y el router) en el orden en que se abren. */
const providers = (text) => [...text.matchAll(/<(\w+Provider|BrowserRouter)>/g)].map((m) => m[1]);
/** El bloque de rutas, sin espacios ni comentarios. */
const routes = (text) => {
  const m = text.match(/<Routes>.*?<\/Routes>/);
  assert.ok(m, 'no encontré <Routes>');
  // `{}` es lo que queda de un comentario de JSX: no cuenta.
  return m[0].replace(/\s+/g, '').replaceAll('{}', '');
};

test('C15 · HO-1: mismos proveedores y mismo orden que TemplateApp y que Classic', () => {
  const expected = ['CartProvider', 'CouponProvider', 'WholesalePricingProvider', 'PromotionsProvider', 'CombosProvider', 'CategoryTiersProvider', 'CartCashRecoveryProvider', 'BrowserRouter', 'FirstPaintProvider'];
  assert.deepEqual(providers(HOST), expected);
  assert.deepEqual(providers(TEMPLATE_APP), expected, 'TemplateApp');
  const classic = APP.slice(APP.indexOf('function StoreRoutes()'), APP.indexOf('function Gate()'));
  assert.deepEqual(providers(classic), expected, 'Classic (StoreRoutes)');
  for (const p of expected.filter((x) => x.endsWith('Provider'))) {
    const from = (text) => (text.match(new RegExp(`import \\{[^}]*\\b${p}\\b[^}]*\\} from '([^']+)'`)) || [])[1];
    assert.equal(from(HOST), from(TEMPLATE_APP), `${p}: el mismo módulo que TemplateApp`);
  }
});

test('C15 · HO-2: mismas rutas y mismas páginas que TemplateApp', () => {
  assert.equal(routes(HOST), routes(TEMPLATE_APP));
  const lazies = (text) => [...text.matchAll(/const (Classic\w+) = lazy\(\(\) => import\('([^']+)'\)\.then\(\(m\) => \(\{ default: m\.(\w+) \}\)\)\);/g)].map((m) => m.slice(1).join(' ')).sort();
  assert.deepEqual(lazies(HOST), lazies(TEMPLATE_APP), 'las páginas de Classic, con carga diferida');
  assert.equal(lazies(HOST).length, 9); // 9 desde la integración de combos (main #62): ComboPage.
  const surface = (text) => (text.match(/function ClassicSurface\(.*?\{ return (.*?); \}/) || [])[1];
  assert.ok(surface(HOST), 'ClassicSurface');
  assert.equal(surface(HOST), surface(TEMPLATE_APP), 'la misma superficie de Classic');
  assert.match(HOST, /const isWholesale = useStoreType\(\) === 'wholesale';/, 'mayorista: la ficha de Classic');
});

// LEG B0 (15/12/2026): ClarityLoader y AvisoPrivacidad llegan juntos por la capa común de LEG
// (CapaPrivacidad), la misma de Classic y TemplateApp; con el gestor de B2 habilitado, el aviso
// es una categoría del gestor. El host la monta una vez, sin condiciones.
test('C15 · CL-1: la capa de privacidad de Classic (ClarityLoader + aviso), una vez, dentro del router y del carrito, sin condiciones', () => {
  assert.match(HOST, /import \{ CapaPrivacidad \} from '@\/components\/legal\/CapaPrivacidad';/);
  assert.doesNotMatch(HOST, /<ClarityLoader\b|<AvisoPrivacidad\b/, 'sin piezas sueltas: van por la capa');
  const capa = norm(read('src/components/legal/CapaPrivacidad.tsx'));
  assert.match(capa, /import \{ ClarityLoader \} from '@\/components\/ClarityLoader';/);
  assert.match(capa, /import \{ AvisoPrivacidad \} from '@\/components\/AvisoPrivacidad';/);
  assert.match(capa, /<ClarityLoader \/>/, 'la capa siempre monta el cargador');
  assert.match(norm(read('src/App.tsx')), /<CapaPrivacidad \/>/, 'Classic monta la misma capa');
  for (const tag of ['<CapaPrivacidad />']) {
    assert.equal(count(HOST, tag), 1, `${tag} una sola vez`);
    const at = HOST.indexOf(tag);
    assert.ok(at > HOST.indexOf('<BrowserRouter>') && at < HOST.indexOf('</BrowserRouter>'), `${tag} dentro del router`);
    assert.ok(at > HOST.indexOf('<CartProvider>') && at < HOST.indexOf('</CartProvider>'), `${tag} dentro del carrito`);
    assert.ok(at > HOST.indexOf('<FirstPaintProvider>') && at < HOST.indexOf('</FirstPaintProvider>'), `${tag} dentro del primer pintado`);
    assert.doesNotMatch(HOST.slice(Math.max(0, at - 40), at), /&&\s*\(?\s*$|\?\s*\(?\s*$/, `${tag} sin condición del host`);
  }
  // Fuera de la analítica condicionada a la vista previa de desarrollo.
  const analytics = HOST.match(/\{!devPreview && \(.*?\)\}/)[0];
  assert.doesNotMatch(analytics, /ClarityLoader|AvisoPrivacidad|CapaPrivacidad/);
});

test('C15 · CL-2 y PV-2: el host no decide nada de Clarity ni trae su propio aviso', () => {
  for (const f of files('src/templates/host', /\.tsx?$/)) {
    const src = stripComments(read(f));
    assert.deepEqual(importsOf(src).filter((s) => s.startsWith('@/lib/clarity')).filter((s) => s !== '@/lib/clarity/avisoPrivacidad'), [], `${f}: sólo puede abrir las preferencias`);
    assert.doesNotMatch(src, /isPreviewMode|leerConsentimiento|guardarConsentimiento|rutaExcluida|pc_consent|localStorage|navigator\.webdriver/, `${f}: las condiciones de Clarity son de lib/clarity`);
    assert.doesNotMatch(src, /AvisoPrivacidadGestor|AvisoPrivacidadTarjeta|data-pc-aviso-privacidad|Tu privacidad/, `${f}: el aviso es el de Classic`);
  }
});

/** Montajes del host: quién renderiza <RecipeApp>. */
function mounts() {
  const out = [];
  for (const f of [...files('src', /\.tsx$/), ...files('dev', /\.tsx$/)]) {
    if (f === HOST_FILE) continue;
    if (/<RecipeApp\b/.test(stripComments(read(f)))) out.push(f);
  }
  return out;
}

test('C15 · PV-3: cada montaje entrega la disponibilidad del aviso con la condición del pie de Classic', () => {
  assert.match(HOST, /privacyAvailable: boolean;/, 'obligatoria: no tiene valor por defecto');
  assert.doesNotMatch(HOST, /privacyAvailable\?:|privacyAvailable = /);
  assert.match(HOST, /<PrivacyAvailableContext\.Provider value=\{privacyAvailable\}>/);
  // LEG B2 (15/12/2026): con el gestor de consentimiento habilitado, el pie de Classic también ofrece preferencias.
  assert.match(read('src/components/Footer.tsx'), /const preferencias = useClarityDisponible\(\)(?: \|\| gestorConsentimiento)?;/, 'Classic');
  const list = mounts();
  // H9 (14/12/2026, con OK de Agus): suma el montaje de producción, fuera de src/templates.
  assert.deepEqual(list, [PROD_MOUNT_FILE, MOUNT_FILE], 'los montajes son el de producción (H9) y el de la entrada de desarrollo');
  for (const f of list) {
    const src = norm(read(f));
    assert.match(src, /import \{ useClarityDisponible \} from '@\/lib\/clarity\/useDisponible';/, f);
    assert.match(src, /const privacyAvailable = useClarityDisponible\(\);/, f);
    assert.match(src, /privacyAvailable=\{privacyAvailable\}/, f);
  }
});

/** Recetas declaradas: src/templates/<kit>/recipe.ts. */
function recipes() {
  return files('src/templates', /^recipe\.ts$/).filter((f) => !f.startsWith('src/templates/shared/')).map((f) => {
    const src = norm(read(f));
    const kit = f.split('/')[2];
    const field = (name) => (src.match(new RegExp(`\\b${name}: '([^']+)'`)) || [])[1];
    const kitFiles = files(`src/templates/${kit}`, /\.tsx?$/).filter((x) => x !== f);
    const kitCode = kitFiles.map((x) => stripComments(read(x))).join('\n');
    const href = (kitCode.match(/fontsHref: '([^']+)'/) || [])[1];
    const preconnect = [...(src.match(/preconnect: \[(.*?)\]/) || ['', ''])[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    return { f, kit, src, privacy: field('privacy'), paint: field('paint'), href, preconnect, kitCode };
  });
}

test('C15 · PV-3: «Preferencias de privacidad» la ofrece el pie de la plantilla o el host, según la receta', () => {
  const list = recipes();
  assert.ok(list.length >= 1, 'hay al menos una receta');
  const rows = [];
  for (const r of list) {
    assert.ok(['footer', 'host'].includes(r.privacy), `${r.f}: privacy`);
    const footer = /usePrivacyPreferences\(\)/.test(r.kitCode);
    if (r.privacy === 'footer') {
      assert.ok(footer, `${r.f}: declara 'footer' y el kit no usa usePrivacyPreferences`);
      assert.match(r.kitCode, /onClick=\{privacy\.open\}/, `${r.kit}: el enlace abre las preferencias`);
      assert.match(r.kitCode, /\{privacy\.label\}/, `${r.kit}: el texto del enlace es el del dato`);
      assert.match(r.kitCode, /\{privacy && \(/, `${r.kit}: sólo donde hay aviso`);
    } else assert.ok(!footer, `${r.f}: declara 'host' pero el kit también ofrece el enlace (quedaría dos veces)`);
    rows.push({ receta: r.f, privacidad: r.privacy, pintado: r.paint, preconnect: r.preconnect.join(' ') });
  }
  report('C15 · recetas', table(rows, ['receta', 'privacidad', 'pintado', 'preconnect']));
  // El enlace del host, para las recetas que lo pidan.
  assert.match(HOST, /\{recipe\.privacy === 'host' && <HostPrivacyLink \/>\}/);
  assert.match(HOST, /function HostPrivacyLink\(\) \{ const privacy = usePrivacyPreferences\(\); if \(!privacy\) return null;/);
  assert.match(HOST, /<button type="button" onClick=\{abrirPreferenciasPrivacidad\}> \{privacy\.label\} <\/button>/);
});

test('C15 · BA-1: el banner de vista previa es el de Classic, una vez', () => {
  assert.match(HOST, /import \{ PreviewBanner \} from '@\/components\/PreviewBanner';/);
  assert.equal(count(HOST, '<PreviewBanner />'), 1);
  assert.match(read('src/components/Layout.tsx'), /<PreviewBanner \/>/, 'Classic');
  for (const f of files('src/templates', /\.tsx?$/)) assert.doesNotMatch(stripComments(read(f)), /Producto de ejemplo|pc_onboarding_preview/, `${f}: sin copia del banner`);
});

test('C15 · FU-1 y FU-3: cada receta declara sus fuentes, con display=swap y los orígenes a preconectar', () => {
  for (const r of recipes()) {
    assert.ok(r.href, `${r.kit}: el kit declara fontsHref`);
    assert.match(r.src, /href: \w+\.fontsHref,/, `${r.f}: la hoja es la del kit, no otra`);
    const u = new URL(r.href);
    assert.equal(u.protocol, 'https:');
    assert.equal(u.searchParams.get('display'), 'swap', `${r.kit}: display=swap`);
    assert.ok(r.preconnect.length >= 1, `${r.f}: orígenes a preconectar`);
    for (const o of r.preconnect) assert.equal(new URL(o).origin, o, `${r.f}: ${o} tiene que ser un origen`);
    assert.ok(r.preconnect.includes(u.origin), `${r.f}: falta el origen de la hoja`);
    if (u.origin === 'https://fonts.googleapis.com') assert.ok(r.preconnect.includes('https://fonts.gstatic.com'), `${r.f}: falta el origen de los archivos de fuente`);
    assert.equal(new Set(r.preconnect).size, r.preconnect.length, `${r.f}: orígenes repetidos`);
  }
});

test('C15 · FU-2: preconnect antes de la hoja, sin repetir, y todo se retira al desmontar', () => {
  const pre = FONTS.indexOf("link.rel = 'preconnect';");
  const sheet = FONTS.indexOf("sheet.rel = 'stylesheet';");
  assert.ok(pre > 0 && sheet > pre, 'los preconnect se insertan antes que la hoja');
  assert.match(FONTS, /if \(already\) continue;/, 'no repite un origen que ya está en el documento');
  assert.match(FONTS, /if \(!sameOrigin\(origin, href\)\) link\.crossOrigin = 'anonymous';/, 'el origen de los archivos de fuente va con crossorigin');
  assert.match(FONTS, /return \(\) => \{ for \(const link of added\) link\.remove\(\); \};/, 'se retiran al desmontar');
  assert.equal(count(FONTS, 'document.head.appendChild('), 2);
  assert.equal(count(HOST, 'useRecipeFonts(recipe.fonts)'), 1, 'el host las pide una vez');
  // FU-5: el host no toca el tema ni las fuentes de Classic.
  for (const f of files('src/templates/host', /\.tsx?$/)) assert.doesNotMatch(stripComments(read(f)), /lib\/theme|--font-/, f);
});

test('C15 · PP-1: el host retiene la ruta sólo si la receta lo declara, y la receta dice la verdad', () => {
  assert.match(HOST, /const retained = recipe\.paint === 'retenido';/);
  assert.match(HOST, /<Shell>\{retained \? <RouteGate>\{routes\}<\/RouteGate> : routes\}<\/Shell>/);
  assert.match(HOST, /function RetainedFallback\(\) \{ useFirstPaintGate\('route-chunk', true\);/, 'mientras baja la página, la ruta sigue retenida');
  assert.match(APP, /useFirstPaintGate\('route-chunk', true\);/, 'la misma clave que Classic');
  assert.match(HOST, /fallback=\{retained \? <RetainedFallback \/> : <div className="tpl-route-wait" aria-busy="true" \/>\}/);
  for (const r of recipes()) {
    assert.ok(['retenido', 'directo'].includes(r.paint), `${r.f}: paint`);
    const annotates = /useFirstPaintGate\(/.test(r.kitCode);
    assert.equal(annotates, r.paint === 'retenido', `${r.f}: declara '${r.paint}' y sus páginas ${annotates ? 'sí' : 'no'} anotan bloques`);
  }
});

/**
 * H9 (14/12/2026, con OK de Agus): la conexión de producción de las plantillas del
 * catálogo nuevo. Son los ÚNICOS cambios de App.tsx contra la base: cada bloque tiene
 * que estar exactamente una vez y, sacándolos, App.tsx es la de la base.
 */
const APP_H9 = [
  "/**\n * VIS-03 · H9: plantillas del catálogo nuevo (Mostrador). Mismo interruptor del\n * build que las v1: sin él, el import diferido desaparece del bundle. El chunk\n * baja sólo en una tienda cuya referencia no es de las v1 (ver StoreSurface).\n */\nconst RecipeStoreApp = TEMPLATE_APPS_ENABLED\n  ? lazy(() => import('@/RecipeStoreApp').then((m) => ({ default: m.RecipeStoreApp })))\n  : null;\n\n",
  "  // H9: una referencia que no es de las v1 (`template` null) puede ser del catálogo nuevo.\n  // RecipeStoreApp decide con el registro y, ante cualquier duda, pinta Classic.\n  if (RecipeStoreApp && !config.template && config.templateRef)\n    return (\n      <Suspense fallback={<LoadingScreen />}>\n        <RecipeStoreApp templateRef={config.templateRef} fallback={<StoreRoutes />} />\n      </Suspense>\n    );\n",
];
/** El montaje de producción (H9): el único archivo de la tienda que llega al host. */
const PROD_MOUNT_FILE = 'src/RecipeStoreApp.tsx';
/**
 * STOREFRONT-PERF-01 etapa 1 (16/12/2026, APROBADO por Agus el 16/12/2026, sólo estos bloques):
 * pedido temprano de la tienda en un script en línea del <head>, preconnect a Supabase y a
 * Google Fonts, react-dom al chunk de vendors y precarga del chunk de la página de entrada.
 * Cada par es [texto EXACTO en la rama, texto EXACTO de la base]: cada bloque tiene que estar
 * una sola vez y, devolviéndolos a la base, el archivo tiene que ser la base byte a byte. Un
 * cambio fuera de estos bloques, o dentro de ellos, vuelve a fallar.
 */
const PERF01 = {
  "index.html": [
    ["    <!-- STOREFRONT-PERF-01: el plugin arranqueEnLinea (vite.config.ts) reemplaza este marcador por\n         el script que pide la tienda apenas llega el HTML (src/arranque.ts). -->\n    <!-- arranque -->\n    <!-- Conexiones abiertas de antemano: Supabase para datos (CORS) y para fotos (sin CORS, otra\n         conexión), y Google Fonts (la hoja de estilos y los archivos de fuente). -->\n    <link rel=\"preconnect\" href=\"%VITE_SUPABASE_URL%\" crossorigin />\n    <link rel=\"preconnect\" href=\"%VITE_SUPABASE_URL%\" />\n    <link rel=\"preconnect\" href=\"https://fonts.googleapis.com\" />\n    <link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin />\n", ""],
  ],
  "vite.config.ts": [
    ["import { defineConfig, type Plugin } from 'vite';\nimport react from '@vitejs/plugin-react';\nimport { build as esbuild } from 'esbuild';\n", "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n"],
    ["/**\n * STOREFRONT-PERF-01 · Pedido temprano de la tienda (ver src/lib/tiendaTemprana.ts).\n * Empaqueta src/arranque.ts con esbuild (iife, ~1 KB) y lo pega EN LÍNEA en el <head>, antes\n * del CSS y de los módulos: así la RPC de la tienda sale apenas llega el HTML, en paralelo con\n * la descarga del JavaScript, en vez de esperar a que termine. La URL y la llave pública son\n * las mismas VITE_* que ya viajan dentro del bundle (las del entorno que resolvió Vite).\n */\nfunction arranqueEnLinea(): Plugin {\n  let env: Record<string, string> = {};\n  return {\n    name: 'procurva-arranque-en-linea',\n    configResolved(config) {\n      env = config.env;\n    },\n    transformIndexHtml: {\n      order: 'pre',\n      async handler(html) {\n        const r = await esbuild({\n          entryPoints: [path.resolve(__dirname, 'src/arranque.ts')],\n          bundle: true,\n          write: false,\n          format: 'iife',\n          minify: true,\n          target: 'es2018',\n          define: Object.fromEntries(\n            ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_DEV_SLUG', 'VITE_DEV_DOMAIN'].map((k) => [\n              `import.meta.env.${k}`,\n              JSON.stringify(env[k] ?? ''),\n            ]),\n          ),\n        });\n        const codigo = r.outputFiles[0].text.trim().replace(/<\\/script/gi, '<\\\\/script');\n        const marca = '<!-- arranque -->';\n        if (!html.includes(marca)) throw new Error('index.html: falta el marcador <!-- arranque -->');\n        return html.replace(marca, `<script>${codigo}</script>`);\n      },\n    },\n  };\n}\n\n", ""],
    ["  plugins: [arranqueEnLinea(), react()],\n", "  plugins: [react()],\n"],
    ["    // STOREFRONT-PERF-01: con la forma de objeto, `react-dom/client` (~55 KB comprimidos)\n    // quedaba DENTRO del chunk de la app y se volvía a bajar en cada deploy. La forma de\n    // función manda todo el paquete (y scheduler) al chunk de vendors.\n", ""],
    ["        manualChunks(id) {\n          if (!id.includes('node_modules')) return undefined;\n          if (/node_modules[\\\\/](react|react-dom|react-router|react-router-dom|@remix-run[\\\\/]router|scheduler)[\\\\/]/.test(id)) return 'react-vendor';\n          if (/node_modules[\\\\/]@supabase[\\\\/]/.test(id)) return 'supabase';\n          if (/node_modules[\\\\/]lucide-react[\\\\/]/.test(id)) return 'icons';\n          return undefined;\n        },\n", "        manualChunks: {\n          'react-vendor': ['react', 'react-dom', 'react-router-dom'],\n          supabase: ['@supabase/supabase-js'],\n          icons: ['lucide-react'],\n        },\n"],
  ],
  "src/App.tsx": [
    ["const cargarHome = () => import('@/pages/Home');\nconst cargarProductList = () => import('@/pages/ProductList');\nconst cargarProductDetail = () => import('@/pages/ProductDetail');\nconst cargarCategoriesIndex = () => import('@/pages/CategoriesIndex');\nconst cargarCategory = () => import('@/pages/Category');\nconst Home = lazy(() => cargarHome().then((m) => ({ default: m.Home })));\nconst ProductList = lazy(() => cargarProductList().then((m) => ({ default: m.ProductList })));\nconst ProductDetail = lazy(() => cargarProductDetail().then((m) => ({ default: m.ProductDetail })));\nconst CategoriesIndex = lazy(() => cargarCategoriesIndex().then((m) => ({ default: m.CategoriesIndex })));\nconst Category = lazy(() => cargarCategory().then((m) => ({ default: m.Category })));\n\n/**\n * STOREFRONT-PERF-01: el chunk de la página de ENTRADA se pide ya, mientras se resuelve la\n * tienda, en vez de recién cuando <Gate> pinta las rutas (otra ida y vuelta entera en un\n * celular). Es el mismo import() que usa lazy(): el navegador lo baja una sola vez. Sólo las\n * páginas por las que se entra a la tienda; las demás siguen bajando al navegar.\n */\nfunction precargarPaginaDeEntrada(pathname: string): void {\n  const cargar =\n    pathname === '/' ? cargarHome\n    : pathname === '/productos' ? cargarProductList\n    : pathname.startsWith('/producto/') ? cargarProductDetail\n    : pathname === '/categorias' ? cargarCategoriesIndex\n    : pathname.startsWith('/categoria/') ? cargarCategory\n    : null;\n  // Si falla, lazy() lo vuelve a pedir al montar la ruta y ahí se maneja el error como siempre.\n  cargar?.().catch(() => {});\n}\nif (typeof window !== 'undefined') precargarPaginaDeEntrada(window.location.pathname);\n", "const Home = lazy(() => import('@/pages/Home').then((m) => ({ default: m.Home })));\nconst ProductList = lazy(() => import('@/pages/ProductList').then((m) => ({ default: m.ProductList })));\nconst ProductDetail = lazy(() => import('@/pages/ProductDetail').then((m) => ({ default: m.ProductDetail })));\nconst CategoriesIndex = lazy(() => import('@/pages/CategoriesIndex').then((m) => ({ default: m.CategoriesIndex })));\nconst Category = lazy(() => import('@/pages/Category').then((m) => ({ default: m.Category })));\n"],
  ],
};
/** El script en línea de PERF-01, exacto: sólo llama al pedido temprano con la URL y la llave públicas. */
const PERF01_ARRANQUE = "// STOREFRONT-PERF-01 · Script en línea del <head> (lo arma el plugin `arranqueEnLinea` de\n// vite.config.ts con esbuild y lo pega en el HTML; no es un módulo de la app).\n// Dispara la RPC de la tienda apenas llega el HTML, en paralelo con la descarga del JavaScript.\nimport { iniciarTiendaTemprana } from './lib/tiendaTemprana';\n\niniciarTiendaTemprana(import.meta.env.VITE_SUPABASE_URL || '', import.meta.env.VITE_SUPABASE_ANON_KEY || '');\n";
/** Devuelve el texto con los bloques de PERF-01 vueltos a la base (cada uno, exactamente una vez). */
function sinPerf01(f, text) {
  let s = text.replace(/\r\n/g, '\n');
  for (const [rama, base] of PERF01[f] ?? []) {
    assert.equal(s.split(rama).length, 2, `${f}: cada bloque de STOREFRONT-PERF-01, exactamente una vez`);
    s = s.replace(rama, () => base);
  }
  return s;
}

test('C15 · EN-1: entrada sólo de desarrollo; App (salvo la conexión H9), main, index.html y el build no cambian', () => {
  // LEG (15/12/2026): main.tsx (consentimiento), TemplateApp y App (capa de privacidad y rutas
  // legales) se congelan con LEG (BASE_LEG, lib.mjs); index.html y vite.config.ts LEG no los toca.
  // STOREFRONT-PERF-01 (16/12/2026, con OK de Agus): index.html, vite.config.ts y App.tsx, iguales
  // a la base salvo los bloques exactos de PERF01 (main.tsx y TemplateApp no tienen ninguno).
  for (const f of ['src/main.tsx', 'index.html', 'vite.config.ts', 'src/templates/TemplateApp.tsx']) {
    let esperado = gitShow(BASE_LEG, f);
    if (f === 'src/main.tsx') {
      // LEG e5f3acf, ya integrado y protegido por FIN0. Exigir el import en su posición exacta.
      const previo = "import './lib/templatePreviewGuard';\n";
      assert.equal(esperado.split(previo).length, 2);
      esperado = esperado.replace(previo, previo + "import './lib/legPreviewGuard';\n");
    }
    assert.equal(sinPerf01(f, read(f)), esperado, `${f} cambió respecto de ${BASE_LEG} y los bloques aprobados`);
  }
  let app = sinPerf01('src/App.tsx', read('src/App.tsx'));
  for (const block of APP_H9) {
    assert.equal(app.split(block).length, 2, 'App.tsx: cada bloque de la conexión H9, exactamente una vez');
    app = app.replace(block, '');
  }
  let appLeg = gitShow(BASE_LEG, 'src/App.tsx');
  for (const block of APP_H9) appLeg = appLeg.replace(block, '');
  const routes = 'function StoreRoutes() {\n';
  assert.equal(appLeg.split(routes).length, 2);
  const approved = "import { useMountedSurface } from '@/design/mounted';\n" +
    appLeg.replace(routes, routes + '  useMountedSurface(null);\n');
  assert.equal(app, approved, 'Classic completo contra LEG, H9 y PERF-01, con un único ACK para su propia superficie');
  assert.notEqual(app.replace('useMountedSurface(null)', "useMountedSurface('galeria')"), approved);
  // STOREFRONT-PERF-01: lo que cada bloque reemplaza existe una sola vez en la base, y el script en
  // línea del <head> es exactamente el aprobado, con su cadena de imports cerrada (arranque →
  // tiendaTemprana → tenant; los dos últimos los fija template-fin0).
  for (const [f, pares] of Object.entries(PERF01)) {
    for (const [, base] of pares) if (base) assert.equal(gitShow(BASE_LEG, f).split(base).length, 2, `${f}: el texto de la base que reemplaza PERF-01 está una vez`);
  }
  assert.equal(read('src/arranque.ts').replace(/\r\n/g, '\n'), PERF01_ARRANQUE, 'src/arranque.ts es el script en línea aprobado');
  assert.deepEqual(importsOf(read('src/arranque.ts')), ['./lib/tiendaTemprana']);
  assert.deepEqual(importsOf(read('src/lib/tiendaTemprana.ts')), ['./tenant']);
  // Nada de la tienda importa la entrada; al host sólo llega el montaje de producción.
  const bad = [];
  for (const f of files('src', /\.tsx?$/)) {
    for (const spec of importsOf(read(f))) {
      if (/(^|\/)dev\/recipe|^\.\.\/\.\.\/dev\//.test(spec)) bad.push(`${f} → ${spec}`);
      if (/host\/RecipeApp/.test(spec) && f !== PROD_MOUNT_FILE) bad.push(`${f} → ${spec}`);
    }
  }
  assert.deepEqual(bad, []);
  // El build de producción no conoce la entrada.
  const pkg = JSON.parse(read('package.json')).scripts;
  assert.doesNotMatch(pkg.build, /recipe/);
  assert.equal(pkg['dev:recipe'], 'vite --config vite.recipe.config.ts');
  assert.doesNotMatch(read('vite.config.ts'), /recipe/i);
  assert.doesNotMatch(read('index.html'), /recipe/i);
  assert.ok(!exists('recipe-dev.html'), 'no hay otro HTML ni otro arranque: se reusa main.tsx');
  // La configuración de recetas cambia sólo qué monta main.tsx.
  const cfg = norm(read('vite.recipe.config.ts'));
  assert.match(cfg, /import base from '\.\/vite\.config';/);
  assert.match(cfg, /const MAIN = path\.resolve\(__dirname, 'src\/main\.tsx'\);/);
  assert.match(cfg, /const APP = path\.resolve\(__dirname, 'src\/App\.tsx'\);/);
  assert.match(cfg, /const RECIPE_APP = path\.resolve\(__dirname, 'dev\/recipe\/RecipeDevApp\.tsx'\);/);
  assert.match(cfg, /if \(!importer \|\| norm\(importer\) !== MAIN\) return null;/, 'sólo el import de main.tsx');
  assert.match(cfg, /return resolved && norm\(resolved\.id\) === APP \? RECIPE_APP : null;/, 'sólo App');
  assert.equal(count(cfg, 'resolveId'), 1);
  assert.doesNotMatch(cfg, /\bload\s*\(|transform\s*\(|define:/, 'no reescribe código ni variables');
});

test('C15 · EN-2: la entrada instala la guarda de escrituras primero y siempre; sin analítica salvo para el arnés', async () => {
  const first = importsOf(read(ENTRY_FILE))[0];
  const firstLine = stripComments(read(ENTRY_FILE)).split('\n').map((l) => l.trim()).find((l) => l.startsWith('import'));
  assert.equal(firstLine, "import './guard';", 'el primer import es la guarda');
  assert.ok(first);
  assert.match(GUARD, /import \{ installWriteGuard \} from '@\/lib\/writeGuard';/, 'la misma guarda de las vistas previas');
  assert.match(GUARD, /if \(typeof window !== 'undefined' && !devTemplate\) \{ const direct = window\.fetch\.bind\(window\); installWriteGuard\(recipeBlockedRequests, '\[recetas\]'\);/, 'siempre, salvo que ya la haya instalado la vista previa de desarrollo');
  // LEG (15/12/2026): la guarda deja LEER las RPC legales en la vista previa; se congela con LEG (BASE_LEG).
  // Contra LEG sólo se admiten las dos lecturas booleanas del diseño y la
  // verificación de ruta completa. El resto sigue congelado byte por byte.
  const base = gitShow(BASE_LEG, 'src/lib/writeGuard.ts');
  const after = "  'get_company_colors',\n";
  const legacy = "  const rpc = url.match(/\\/rest\\/v1\\/rpc\\/([a-z0-9_]+)/i);";
  const exact = "  // Una coincidencia dentro de un parámetro no identifica la operación.\n  let path: string;\n  try {\n    path = new URL(url, 'https://preview.invalid/').pathname;\n  } catch {\n    return 'URL inválida';\n  }\n  const rpc = path.match(/^\\/rest\\/v1\\/rpc\\/([a-z0-9_]+)$/i);";
  assert.equal(base.split(after).length, 2);
  assert.equal(base.split(legacy).length, 2);
  const expected = base.replace(after, after + "  'storefront_design_galeria',\n  'storefront_design_enabled',\n")
    .replace(legacy, exact)
    .replace("  if (m !== 'GET'", "  if (/\\/rest\\/v1\\/rpc\\//i.test(path)) return 'rpc inválida';\n  if (m !== 'GET'");
  const guard = read('src/lib/writeGuard.ts').replace(/\r\n/g, '\n');
  assert.equal(guard, expected);
  const {code} = transformSync(guard, {loader:'ts',format:'esm'});
  const {blockedReason} = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  for (const rpc of ['storefront_design_galeria','storefront_design_enabled']) {
    const path = '/rest/v1/rpc/' + rpc;
    assert.equal(blockedReason('POST',path+'?select=*'),null);
    for (const method of ['GET','HEAD']) assert.notEqual(blockedReason(method,path+'/write'),null);
    for (const bad of ['/?rpc='+path,'/rest/v1/orders?url='+path,path+'/write',path+'_suffix','/prefix'+path]) {
      assert.notEqual(blockedReason('POST',bad),null,bad);
    }
  }
  for (const bad of ['http://[', '/rest/v1/rpc/storefront_design_write', '/functions/v1/checkout']) {
    assert.notEqual(blockedReason('POST',bad),null,bad);
  }
  // Única salvedad: la consulta de Clarity (lectura) llega a la red sólo si lo pide el arnés, con una marca previa a la página.
  assert.match(GUARD, /const CLARITY_CONFIG = \/\\\/rest\\\/v1\\\/rpc\\\/clarity_config_tienda\(\\\?\|\$\)\/;/, 'sólo esa RPC, con el nombre completo');
  assert.match(GUARD, /__pcRecipeArnes\?\.clarity === true/);
  assert.match(GUARD, /if \(arnesPruebaClarity\(\)\) \{ const guarded = window\.fetch;/, 'sin la marca del arnés no pasa nada');
  assert.match(GUARD, /return method\.toUpperCase\(\) === 'POST' && CLARITY_CONFIG\.test\(url\) \? direct\(input, init\) : guarded\(input, init\);/, 'todo lo demás sigue por la guarda');
  assert.equal(count(GUARD, 'direct('), 1, 'un solo camino sin guarda');
  assert.equal(count(GUARD, 'window.fetch ='), 1);
  assert.match(read('src/lib/devTemplate.ts'), /if \(import\.meta\.env\.DEV && devTemplate\) installWriteGuard\(/, 'con ?pc_dev_tpl la instala lib/devTemplate');
  for (const f of files('dev/recipe', /\.tsx?$/)) {
    const src = stripComments(read(f));
    assert.doesNotMatch(src, /URLSearchParams|location\.search|location\.hash|sessionStorage|localStorage/, `${f}: nada se prende por URL ni queda guardado`);
    assert.doesNotMatch(src, /@\/lib\/supabase|\.rpc\(|\.from\(/, `${f}: sin acceso a datos`);
  }
  assert.match(MOUNT, /devPreview=\{!comoTiendaActivada\(\)\}/);
  assert.match(MOUNT, /__pcRecipeArnes\?\.activada === true/, 'sólo una marca puesta antes de cargar la página');
  assert.equal(count(MOUNT, '__pcRecipeArnes'), 2);
  assert.equal(count(ENTRY, '__pcRecipeArnes') + count(ENTRY, 'devPreview'), 0, 'la entrada no decide nada del montaje');
});

test('C15 · EN-5: la salvedad de Clarity del arnés no se prende por URL, por algo guardado ni por configuración, y no llega a producción', () => {
  // 1. La marca sólo se lee en la entrada de desarrollo: nada de lo que entra al build de producción la nombra.
  const produccion = [...files('src', /\.(tsx?|css|html|json)$/), 'index.html', 'vite.config.ts', 'vercel.json', ...files('api', /\.(ts|js|mjs)$/)];
  for (const f of produccion) {
    const src = read(f);
    assert.equal(count(src, '__pcRecipeArnes'), 0, `${f}: nombra la marca del arnés`);
    assert.doesNotMatch(stripComments(src), /['"`][^'"`\n]*\bdev\/recipe\b/, `${f}: apunta a la entrada de desarrollo`);
  }
  // 2. El build de producción no conoce la entrada: su configuración es la de la base y la de recetas es otro archivo.
  // STOREFRONT-PERF-01 (16/12/2026, con OK de Agus): salvo sus bloques exactos (PERF01, EN-1).
  assert.equal(sinPerf01('vite.config.ts', read('vite.config.ts')), gitShow(BASE, 'vite.config.ts'));
  const cfg = stripComments(read('vite.recipe.config.ts'));
  assert.doesNotMatch(cfg, /\bdefine\b|__pcRecipeArnes|process\.env|loadEnv/, 'la configuración de recetas no define marcas ni lee el entorno');
  const pkg = JSON.parse(read('package.json'));
  assert.doesNotMatch(pkg.scripts.build, /recipe/, 'el build no usa la configuración de recetas');
  assert.equal(pkg.scripts['dev:recipe'], 'vite --config vite.recipe.config.ts', 'la entrada sólo se levanta como servidor de desarrollo');
  assert.equal(Object.values(pkg.scripts).filter((s) => /vite build[^&|]*recipe/.test(s)).length, 0, 'ningún script compila la entrada de recetas');
  // 3. La marca se lee de window, una vez, al cargar el módulo, y sólo vale `true` estricto.
  assert.equal(count(GUARD, '__pcRecipeArnes'), 2, 'una sola lectura (tipo y acceso)');
  assert.equal(count(GUARD, 'arnesPruebaClarity()'), 2, 'se define y se consulta una vez');
  assert.match(GUARD, /if \(typeof window !== 'undefined' && !devTemplate\) \{[^}]*if \(arnesPruebaClarity\(\)\) \{/, 'se consulta al instalar la guarda, no en cada pedido');
  // 4. Ninguna fuente que controle un visitante o un despliegue: URL, almacenamiento, cookies, mensajes, entorno.
  const PUBLICAS = /URLSearchParams|\blocation\b|\bhistory\b|sessionStorage|localStorage|indexedDB|document\.cookie|\.cookie\b|postMessage|addEventListener|window\.name|\breferrer\b|\bnavigator\b|import\.meta\.env|process\.env|document\.querySelector|getAttribute|dataset/;
  assert.doesNotMatch(GUARD, PUBLICAS, 'la guarda de la entrada no lee nada que venga de afuera');
  const marcaDelMontaje = MOUNT.slice(MOUNT.indexOf('function comoTiendaActivada'), MOUNT.indexOf('export '));
  assert.ok(marcaDelMontaje.includes('__pcRecipeArnes'), 'no encontré la lectura de la marca en el montaje');
  assert.doesNotMatch(marcaDelMontaje, PUBLICAS, 'la marca del montaje tampoco');
  // 5. Lo único de la URL que mira la entrada es ?pc_dev_tpl (lib/devTemplate, sólo en desarrollo), y con eso NO hay salvedad.
  assert.match(GUARD, /import \{ blockedRequests, devTemplate \} from '@\/lib\/devTemplate';/);
  assert.match(GUARD, /if \(typeof window !== 'undefined' && !devTemplate\) \{/, 'con ?pc_dev_tpl ni se instala la salvedad');
  // 6. La guarda compartida no ganó la lectura de Clarity.
  assert.doesNotMatch(read('src/lib/writeGuard.ts'), /clarity/i, 'lib/writeGuard no nombra Clarity');
});

test('C15 · EN-3: las pantallas previas de la entrada son las de Classic, con los mismos estados', () => {
  const gate = (text) => {
    const body = text.slice(text.indexOf('function Gate()'));
    return [...body.matchAll(/if \(status === '([\w-]+)'\) return (?:\( )?<(\w+)/g)].map((m) => `${m[1]} → ${m[2]}`);
  };
  const classic = gate(APP);
  assert.equal(classic.length, 5, 'el Gate de Classic tiene cinco pantallas previas');
  assert.deepEqual(gate(ENTRY), classic);
  for (const name of ['LoadingScreen', 'ErrorScreen', 'ErrorBoundary', 'StoreNotFound', 'WholesalePasswordGate', 'PaginaEnConstruccion', 'StoreProvider']) {
    const from = (text) => (text.match(new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '([^']+)'`)) || [])[1];
    assert.equal(from(ENTRY), from(APP), `${name}: el mismo módulo que App.tsx`);
  }
  assert.match(ENTRY, /<ErrorBoundary> <StoreProvider> <Gate \/> <\/StoreProvider> <\/ErrorBoundary>/);
});

test('C15 · EN-4: la entrada carga el montaje en diferido, como App carga TemplateApp (los estilos de la plantilla van después que los de Classic)', () => {
  assert.match(APP, /lazy\(\(\) => import\('@\/templates\/TemplateApp'\)/, 'Classic: TemplateApp en diferido');
  assert.match(ENTRY, /const RecipeMount = lazy\(\(\) => import\('\.\/RecipeMount'\)\);/);
  assert.match(ENTRY, /<Suspense fallback=\{<LoadingScreen \/>\}> <RecipeMount \/> <\/Suspense>/, 'con la misma pantalla de espera que App');
  // Nada de src/templates entra de forma directa: ni el host, ni la receta, ni sus estilos.
  const statics = importsOf(read(ENTRY_FILE)).filter((x) => x !== './RecipeMount');
  assert.ok(statics.length >= 8, 'leí los imports de la entrada');
  assert.deepEqual(statics.filter((x) => /templates\/|\.css$/.test(x)), [], 'imports directos de la entrada');
  assert.equal(count(ENTRY, 'RecipeMount'), 3, 'el montaje sólo aparece en la carga diferida y en su uso');
  // El montaje trae el host (estilos compartidos) de forma directa y la receta (estilos del kit) baja después, por el
  // registro (A.8): el orden de TemplateApp. Ni el montaje ni el catálogo de prueba importan una plantilla de forma directa.
  const order = importsOf(read(MOUNT_FILE));
  assert.ok(order.includes('@/templates/host/RecipeApp'), 'el montaje importa el host');
  const kitImport = /^\s*import\s[^;]*?from\s+'@\/templates\/(?!host\/|shared\/|registry\/)[^']+'/m;
  assert.doesNotMatch(stripComments(read(MOUNT_FILE)), kitImport, 'el montaje no importa la receta de forma directa');
  assert.doesNotMatch(stripComments(read('dev/recipe/devCatalog.ts')), kitImport, 'el catálogo de prueba tampoco');
  assert.match(norm(read('dev/recipe/devCatalog.ts')), /atelier2: \(\) => import\('@\/templates\/atelier2\/recipe'\)/, 'la receta baja en diferido');
  assert.match(MOUNT, /const recipe = use\(recipePromise\);/, 'el montaje espera la receta con la pantalla de carga de la entrada');
  assert.match(MOUNT, /export default function RecipeMount\(\)/);
});

test('C15 · el host es genérico: no nombra ninguna plantilla', () => {
  for (const f of files('src/templates/host')) {
    assert.doesNotMatch(stripComments(read(f)), /atelier|distrito|momentum|mostrador|\ba2-|\.at-|\.di-|\.mo-/i, f);
  }
});
