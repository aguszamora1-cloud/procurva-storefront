// CLARITY · tienda SINTÉTICA para el laboratorio y GitHub Actions.
//
// Reemplaza las grabaciones (HAR) de tiendas reales: todos los datos de este
// archivo son inventados. No hay comercios, clientes, precios, textos, fotos
// ni respuestas de APIs reales. Lo único que coincide con producción son los
// nombres de host y el company_id del piloto, que ya están en el código
// (comun.mjs, config del build) y hacen falta para que la lista de permitidos del build
// coincida.
//
// Responde por PATRÓN (tabla + filtros), no por pedido exacto: así sigue
// funcionando aunque la tienda cambie el orden o los campos de sus consultas.
// Lo que no reconoce devuelve [] (la tienda lo trata como «sin datos») y
// queda registrado como faltante en el log del simulador.
//
// Uso: en cualquier prueba, pasar como <dir HAR> la carpeta
// scripts/clarity-e2e/sintetica (tiene el marcador tienda-sintetica.json y los
// rsw-producto.txt / vr-producto.txt con las rutas de las fichas sintéticas).
import fs from 'node:fs';
import path from 'node:path';

export const MARCADOR = 'tienda-sintetica.json';
export const esSintetica = (dir) => !!dir && fs.existsSync(path.join(dir, MARCADOR));

const RSW = '71ee0d15-57c6-4f9d-9f3e-0585e2479d71';
const OTRA = '00000000-0000-4000-8000-00000000b0b2';
const FOTOS = 'https://supabase.lab.test:8460/storage/v1/object/public/sintetica';
const pid = (empresa, n) => `${empresa === RSW ? '5e000000' : '5e00b0b2'}-0000-4000-8000-${String(n).padStart(12, '0')}`;

const COLORES = ['#2f4858', '#86bbd8', '#f6ae2d', '#f26419', '#33658a', '#55dde0', '#9a031e', '#5f0f40'];
const NOMBRES = ['Remera Prueba', 'Buzo Laboratorio', 'Campera Ensayo', 'Jogger Muestra', 'Short Simulado', 'Musculosa Test', 'Camisa Ficticia', 'Pantalón Demo'];
const CATEGORIAS = ['Remeras', 'Buzos', 'Camperas', 'Pantalones'];
const TALLES = ['S', 'M', 'L', 'XL'];

function producto(empresa, n) {
  const id = pid(empresa, n);
  const precio = 18000 + n * 1500;
  const foto = `${FOTOS}/p${n}.svg`;
  return {
    id,
    company_id: empresa,
    name: `${NOMBRES[(n - 1) % NOMBRES.length]} ${n}`,
    description: 'Prenda sintética del laboratorio. Texto inventado para pruebas automáticas.',
    status: 'active',
    retail_price: precio,
    retail_price_transfer: Math.round(precio * 0.9),
    retail_price_card: precio,
    compare_at_price: n % 3 === 0 ? precio + 4000 : null,
    wholesale_price: Math.round(precio * 0.6),
    image_url: foto,
    images: [foto],
    categories: [CATEGORIAS[(n - 1) % CATEGORIAS.length]],
    catalog_visible: true,
    catalog_badge_text: null,
    catalog_badge_color: null,
    catalog_badge_visible: false,
    pack_only_sale: false,
    created_at: new Date(Date.UTC(2026, 9, 1 + n)).toISOString(),
    is_featured: n <= 4,
    is_new_arrival: n > 4,
    display_variants_separately: false,
    curva_surtida_enabled: false,
    free_shipping: false,
    brand: 'Marca Sintética',
    segment: null,
    track_stock: true,
    size_price_adjustments: null,
    product_layout: null,
    product_media: [],
    product_variants: TALLES.map((t, i) => ({
      id: `${id.slice(0, 24)}${String(n * 10 + i).padStart(12, '0')}`,
      product_id: id,
      company_id: empresa,
      size: t,
      color: null,
      stock: 12,
      price: null,
      sku: `SINT-${n}-${t}`,
      image_url: null,
    })),
  };
}

const PRODUCTOS = {
  [RSW]: Array.from({ length: 8 }, (_, i) => producto(RSW, i + 1)),
  [OTRA]: Array.from({ length: 6 }, (_, i) => producto(OTRA, i + 1)),
};

function ajustes(nombre) {
  return {
    theme: 'classic',
    color_primary: '#1f2937',
    color_background: '#ffffff',
    color_text: '#111827',
    accent_color: '#2563eb',
    tagline: 'Tienda sintética del laboratorio',
    meta_title: nombre,
    meta_description: 'Datos inventados para pruebas automáticas.',
    price_mode: 'retail',
    sale_mode: 'unit',
    country: 'AR',
    whatsapp: '',
    transfer_enabled: true,
    transfer_account: { cbu: '0000000000000000000000', cuit: '00-00000000-0', name: 'Cuenta sintética', alias: 'ALIAS.SINTETICO', holder: 'Titular Sintético', details: '' },
    mercadopago_enabled: false,
    newsletter_popup: { enabled: false },
    section_categories: true,
    section_newsletter: false,
    section_trust_badges: false,
    section_product_reviews: false,
    section_virtual_tryon: false,
    section_probador: false,
    promo_banner: { enabled: false, text: '' },
  };
}

const TIENDAS = {
  rosariosportwear: { company_id: RSW, name: 'Tienda Sintética', store_type: 'retail', store_key: 'retail' },
  mayoristarosario: { company_id: RSW, name: 'Tienda Sintética Mayorista', store_type: 'wholesale', store_key: 'wholesale' },
  'indumentaria-vr': { company_id: OTRA, name: 'Otra Tienda Sintética', store_type: 'retail', store_key: 'retail' },
};
const DOMINIOS = { 'www.rosariosportwear.com': 'rosariosportwear', 'rosariosportwear.com': 'rosariosportwear' };

function payload(slug) {
  const t = TIENDAS[slug];
  if (!t) return null;
  const s = ajustes(t.name);
  if (t.store_type === 'wholesale') { s.price_mode = 'wholesale'; s.min_order_mode = 'none'; }
  return {
    mode: t.store_type, name: t.name, plan: 'pro', slug, active: true, message: null, logo_url: '',
    settings: s, store_key: t.store_key, company_id: t.company_id, store_type: t.store_type,
    product_filter: {}, shipping_message: '', requires_password: false,
  };
}

const ENVIOS = [
  { id: 'sint-retiro', cost: 0, name: 'Retiro en el local (sintético)', type: 'pickup', isActive: true, isPickup: true, allowsCash: true, postalCodes: '', allowedCities: [], estimatedTime: 'En el día', pickupAddress: 'Dirección sintética 100', wholesaleCost: 0, coversAllPostalCodes: true },
  { id: 'sint-domicilio', cost: 3500, name: 'Envío a domicilio (sintético)', type: 'shipping', isActive: true, isPickup: false, allowsCash: false, postalCodes: '', allowedCities: [], estimatedTime: '3 a 5 días', pickupAddress: '', wholesaleCost: 3500, coversAllPostalCodes: true },
];

/** Filtros PostgREST simples: eq., in.(…), gt. — lo que la tienda usa sobre products. */
function filtrar(filas, q) {
  let r = filas;
  for (const [k, v] of q) {
    if (k === 'select' || k === 'order' || k === 'offset' || k === 'limit' || k === 'or') continue;
    if (v.startsWith('eq.')) {
      const x = v.slice(3);
      r = r.filter((f) => String(f[k]) === x);
    } else if (v.startsWith('in.(')) {
      const xs = v.slice(4, -1).split(',').map((s) => s.replace(/^"|"$/g, ''));
      r = r.filter((f) => xs.includes(String(f[k])));
    } else if (v.startsWith('gt.')) {
      r = r.filter((f) => Number(f[k]) > Number(v.slice(3)));
    }
  }
  return r;
}

function foto(n) {
  const c = COLORES[(Number(n) - 1) % COLORES.length] || '#888';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000"><rect width="800" height="1000" fill="${c}"/><text x="400" y="520" font-family="sans-serif" font-size="64" fill="#fff" text-anchor="middle">Sintética ${Number(n)}</text></svg>`;
}

const json = (v, status = 200) => ({ status, content: { text: JSON.stringify(v), mimeType: 'application/json' } });

/** Responde un pedido al Supabase simulado. Devuelve null si no lo reconoce. */
export function responder(metodo, url, cuerpo) {
  const u = new URL(url, 'https://supabase.lab.test');
  const ruta = u.pathname;
  let b = {};
  try { b = cuerpo ? JSON.parse(cuerpo) : {}; } catch { b = {}; }

  const f = ruta.match(/^\/storage\/v1\/object\/public\/sintetica\/p(\d+)\.svg$/);
  if (f && metodo === 'GET') return { status: 200, content: { text: foto(f[1]), mimeType: 'image/svg+xml' } };

  const rpc = ruta.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
  if (rpc && metodo === 'POST') {
    switch (rpc[1]) {
      case 'get_storefront_by_slug': return json(payload(String(b.p_slug || '').toLowerCase()));
      case 'get_storefront_by_custom_domain': return json(payload(DOMINIOS[String(b.p_domain || '').toLowerCase()]));
      case 'get_catalog_shipping_methods': return json(ENVIOS);
      case 'tryon_available': return json(false);
      case 'get_company_colors':
      case 'get_home_section_pins':
      case 'get_top_selling_products':
      case 'get_product_rating_summary':
      case 'get_product_reviews':
        return json([]);
      default: return null;
    }
  }

  const tabla = ruta.match(/^\/rest\/v1\/([a-z_]+)$/);
  if (tabla && metodo === 'GET') {
    if (tabla[1] === 'products') {
      const emp = (u.searchParams.get('company_id') || '').replace(/^eq\./, '');
      const base = emp ? PRODUCTOS[emp] || [] : [...PRODUCTOS[RSW], ...PRODUCTOS[OTRA]];
      return json(filtrar(base, [...u.searchParams].filter(([k]) => k !== 'company_id')));
    }
    if (tabla[1] === 'catalog_category_order') {
      const emp = (u.searchParams.get('company_id') || '').replace(/^eq\./, '');
      return json(PRODUCTOS[emp] ? CATEGORIAS.map((name, i) => ({ company_id: emp, category_name: name, name, position: i, sort_order: i })) : []);
    }
    // Banners, promos, curvas, reels, testimonios, outfits, sedes, etc.: vacío.
    return json([]);
  }
  return null;
}

/**
 * Objeto compatible con el Map de indiceHar/cargarHars: la clave es
 * «MÉTODO URL CUERPO». `log` (opcional) recibe lo que no se reconoce.
 */
export function tiendaSintetica() {
  return {
    sintetica: true,
    get(clave) {
      const i = clave.indexOf(' ');
      const j = clave.indexOf(' ', i + 1);
      const metodo = clave.slice(0, i);
      const url = j === -1 ? clave.slice(i + 1) : clave.slice(i + 1, j);
      const cuerpo = j === -1 ? '' : clave.slice(j + 1);
      return responder(metodo, url, cuerpo) ?? undefined;
    },
    has(clave) { return this.get(clave) !== undefined; },
  };
}

export const PRODUCTO_RSW = `/producto/${pid(RSW, 1)}`;
export const PRODUCTO_OTRA = `/producto/${pid(OTRA, 1)}`;
