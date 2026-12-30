// Tipos del dominio leídos del Supabase de ProCurva. Sólo lectura.

import type { ProductLayout } from './productLayout';
import type { StoreTemplateRef } from './storeTemplates';

/** Imagen de producto: en `products.images` puede venir string o {url}. */
export type ProductImage = string | { url?: string };

/** Fila de product_media (galería mixta). Fase 1: sólo type='video'. */
export interface ProductMediaRow {
  id: string;
  type: 'image' | 'video';
  url: string;
  thumbnail_url: string | null;
  sort_order: number;
  // Encuadre del video (CSS object-position, ej '50% 30%'). NULL = centrado.
  object_position?: string | null;
}

/** Fila cruda de product_variants. */
export interface Variant {
  id: string;
  product_id: string;
  company_id: string;
  size: string | null;
  color: string | null;
  stock: number | null;
  price: number | null;
  sku: string | null;
  image_url: string | null;
}

/** Secciones personalizadas (catalog_custom_sections). Sólo lectura. */
export type CustomSectionType =
  | 'banner'
  | 'text'
  | 'marquee'
  | 'products'
  | 'countdown'
  | 'cta'
  | 'split'
  | 'video'
  | 'faq'
  | 'divider'
  | 'categories'
  | 'locations'
  // Bloques ricos para la ficha (20260920): los arma Claude o el comercio.
  | 'features'
  | 'table'
  | 'gallery'
  | 'spotlight'
  // Un producto en grande con compra directa desde el inicio (solo home).
  | 'featured_product';
export type CustomSectionPageContext = 'home' | 'product_detail';
export type ProductDetailSlot =
  | 'above_description'
  | 'below_description'
  | 'below_gallery'
  | 'below_product'
  // Columna derecha de la ficha (al lado de la foto). A diferencia del resto,
  // este slot cae en un contenedor ANGOSTO: 466px en desktop grande y 267px a
  // 768px, contra el ancho completo de los otros cuatro. Por eso las secciones
  // que caen acá se renderizan con `variant="column"` (ver CustomSectionNode).
  | 'right_column';

/**
 * Cómo se renderiza una sección custom según dónde cae.
 *  - 'default': ancho completo (home y los cuatro slots de ancho completo del detalle).
 *  - 'column':  columna derecha de la ficha — sin ritmo vertical propio (lo pone
 *               el `space-y-6` del contenedor) y sin modos que necesiten espacio
 *               horizontal (carrusel con flechas, mockup de celular).
 */
export type CustomSectionVariant = 'default' | 'column';

export interface CustomSectionBannerSlide {
  image_url?: string;
  mobile_image_url?: string;
  link_url?: string;
  alt_text?: string;
}

export type BannerDisplayMode = 'carousel' | 'scroll' | 'phone_mockup';

/**
 * Esquinas de toda la tienda: cards, banners, inputs, chips y badges.
 *
 *  - 'square'  → 0. Look editorial/streetwear, el que piden las marcas de ropa.
 *  - 'rounded' → la escala default de Tailwind. Es lo que la tienda mostraba
 *                antes de que existiera esta opción, así que es el default y
 *                ninguna tienda existente cambia de aspecto.
 *  - 'soft'    → escala ampliada, look más amable/mobile.
 *
 * NO afecta a `rounded-full`, que es una intención absoluta (círculos: swatches
 * de color, avatares, dots del carrusel). Las pastillas decorativas que SÍ deben
 * enderezarse usan `rounded-pill`.
 */
export type CornerStyle = 'square' | 'rounded' | 'soft';

/**
 * Esquinas de los botones, aparte de las cards. Existe para permitir el combo
 * clásico de indumentaria: tarjetas rectas con botón cápsula. 'pill' acá SÍ es
 * una cápsula real, porque los botones son anchos y bajos (a diferencia de las
 * cards de categoría, que son cuadradas y saldrían círculos).
 */
export type ButtonCornerStyle = 'square' | 'rounded' | 'pill';

/** Encuadre del hero en escritorio: llenar la pantalla o mostrar la imagen entera. */
export type HeroFit = 'cover' | 'contain';
/** Aspecto del botón (CTA) del hero, elegido por el comercio en el editor. */
export type HeroCtaShape = 'rounded' | 'square' | 'pill';
export type HeroCtaSize = 'sm' | 'md' | 'lg';
export type HeroCtaVariant = 'accent' | 'light' | 'dark' | 'outline';
export interface HeroCtaStyle {
  shape: HeroCtaShape;
  size: HeroCtaSize;
  variant: HeroCtaVariant;
}

export interface CustomSectionBannerContent {
  images?: CustomSectionBannerSlide[];
  autoplay?: boolean;
  interval_seconds?: number;
  display_mode?: BannerDisplayMode;
  title?: string;
  slot?: ProductDetailSlot;
  // Legacy (banners de 1 imagen previos al carrusel).
  image_url?: string;
  mobile_image_url?: string;
  link_url?: string;
  alt_text?: string;
}

export interface CustomSectionTextContent {
  heading?: string;
  body?: string;
  text_align?: 'left' | 'center' | 'right';
  background_color?: string;
  slot?: ProductDetailSlot;
}

/**
 * Barra de anuncios (marquee) como sección custom: la misma franja de la barra
 * superior, pero ubicable en cualquier posición del home y repetible.
 *
 * `messages` es un solo string con una línea por ítem (igual que
 * `storefront_announcement`): el comercio ya conoce esa forma de cargarlo desde
 * la barra superior, y evita un editor de lista para tres frases.
 */
export interface CustomSectionMarqueeContent {
  messages?: string;
  background_color?: string;
  text_color?: string;
  /** false = texto estático centrado (sin scroll). Default true. */
  animated?: boolean;
  /** Segundos de una vuelta completa. Más alto = más lento. Default 35. */
  speed_seconds?: number;
  slot?: ProductDetailSlot;
}

/**
 * Grilla de productos armada por el comercio. A diferencia de las tres secciones
 * fijas del home (Destacados / Nuevos / Ofertas), acá la membresía la elige él:
 * por categoría, marca o segmento. Es lo que permite tener "Camperas de
 * invierno" y "Solo Nike" al mismo tiempo, cada una en su posición.
 *
 * El filtro corre sobre el catálogo que ya está en memoria (useProducts trae
 * todo), así que no agrega ninguna query.
 */
export interface CustomSectionProductsContent {
  heading?: string;
  /** Volanta chica arriba del titular. */
  label?: string;
  source?: 'all' | 'category' | 'brand' | 'segment';
  /** Nombre de la categoría / marca / segmento según `source`. */
  value?: string;
  max_items?: number;
  sort?: 'default' | 'newest' | 'price_asc' | 'price_desc';
  /** Grilla o carrusel. Ausente = lo que esté configurado para todo el home. */
  display_mode?: 'grid' | 'carousel';
  slot?: ProductDetailSlot;
}

/** Cuenta regresiva a una fecha (fin de una promo, lanzamiento). */
export interface CustomSectionCountdownContent {
  heading?: string;
  subheading?: string;
  /** Fecha/hora de fin en ISO. Vencida = la sección no se muestra. */
  ends_at?: string;
  background_color?: string;
  text_color?: string;
  button_text?: string;
  button_link?: string;
  slot?: ProductDetailSlot;
}

/** Bloque de llamada a la acción: título, bajada y un botón. */
export interface CustomSectionCtaContent {
  heading?: string;
  body?: string;
  button_text?: string;
  /** URL externa, ruta interna (/productos) o wa.me. */
  button_link?: string;
  background_color?: string;
  text_color?: string;
  text_align?: 'left' | 'center' | 'right';
  slot?: ProductDetailSlot;
}

/** Imagen y texto lado a lado ("Sobre nosotros", "Cómo comprar"). */
export interface CustomSectionSplitContent {
  heading?: string;
  body?: string;
  image_url?: string;
  /** De qué lado va la imagen en desktop. En mobile siempre va arriba. */
  image_side?: 'left' | 'right';
  button_text?: string;
  button_link?: string;
  background_color?: string;
  text_color?: string;
  slot?: ProductDetailSlot;
}

/** Beneficios con íconos: "No destiñe · Talle real · Envío en 24 h". */
export interface CustomSectionFeaturesContent {
  heading?: string;
  subheading?: string;
  /** icon = clave de FEATURE_ICONS (lib/featureIcons). Desconocida = sin ícono. */
  items?: { icon?: string; title?: string; text?: string }[];
  columns?: 2 | 3 | 4;
  background_color?: string;
  slot?: ProductDetailSlot;
}

/** Tabla simple (medidas por talle, comparativa). Todo texto plano. */
export interface CustomSectionTableContent {
  heading?: string;
  subheading?: string;
  columns?: string[];
  rows?: string[][];
  note?: string;
  slot?: ProductDetailSlot;
}

/** Galería / lookbook: fotos con epígrafe. */
export interface CustomSectionGalleryContent {
  heading?: string;
  images?: { image_url?: string; caption?: string }[];
  columns?: 2 | 3 | 4;
  slot?: ProductDetailSlot;
}

/** Un producto de la sección "Producto destacado", con lo que le suma el comercio. */
export interface FeaturedProductItem {
  product_id: string;
  /** Volanta chica arriba del nombre ("Nuevo", "Lo más pedido"). */
  label?: string;
  /** Texto corto debajo del nombre. Texto plano. */
  body?: string;
}

/**
 * Producto destacado: uno o varios productos en grande en el inicio, con su compra
 * ahí mismo (en mayorista, el mismo panel de la ficha: packs, curvas, talles
 * sueltos). Con varios, carrusel. Foto, nombre y precio salen del producto; acá
 * solo va lo que agrega el comercio.
 *
 * `items` es la forma actual; `product_id`/`label`/`body` sueltos, la de la
 * primera versión (un solo producto). Ver featuredProductItems.
 */
export interface CustomSectionFeaturedProductContent {
  items?: FeaturedProductItem[];
  product_id?: string;
  label?: string;
  body?: string;
  /** Aspecto de la volanta: texto de color o bloque con movimiento. Sin esto, el texto chico de siempre. */
  label_effect?: 'texto' | 'cinta' | 'letras' | 'barrido';
  /** Color de la volanta con aspecto propio; vacío = acento de la tienda. */
  label_color?: string;
  image_side?: 'left' | 'right';
  background_color?: string;
  text_color?: string;
}

/** Foto grande con puntos destacados al costado. */
export interface CustomSectionSpotlightContent {
  heading?: string;
  body?: string;
  image_url?: string;
  image_side?: 'left' | 'right';
  points?: { title?: string; text?: string }[];
  background_color?: string;
  text_color?: string;
  slot?: ProductDetailSlot;
}

/** Video de YouTube, Vimeo o un archivo propio (mp4/webm). */
export interface CustomSectionVideoContent {
  url?: string;
  heading?: string;
  aspect?: '16:9' | '9:16' | '1:1';
  /** Sólo para archivos propios: arranca solo y en silencio (los embeds no). */
  autoplay?: boolean;
  background_color?: string;
  slot?: ProductDetailSlot;
}

/** Preguntas frecuentes en acordeón. */
export interface CustomSectionFaqContent {
  heading?: string;
  /** Bajada debajo del título ("Todo lo que necesitás saber antes de comprar"). */
  subheading?: string;
  items?: { q?: string; a?: string }[];
  /** Tarjeta de cierre con link a WhatsApp. Sin número configurado no se muestra. */
  contact_enabled?: boolean;
  contact_title?: string;
  contact_description?: string;
  contact_button_text?: string;
  background_color?: string;
  slot?: ProductDetailSlot;
}

/** Separador: una línea o simplemente aire entre dos secciones. */
export interface CustomSectionDividerContent {
  style?: 'line' | 'space';
  /** Alto total en px (el aire de arriba y abajo de la línea). */
  height?: number;
  color?: string;
  slot?: ProductDetailSlot;
}

/**
 * Grilla de categorías elegidas a mano. La sección fija de Categorías se arma
 * sola con todas las visibles; ésta muestra sólo las que el comercio elige, en
 * el orden que las pone.
 */
export interface CustomSectionCategoriesContent {
  heading?: string;
  label?: string;
  /** Nombres de categoría, en orden. Vacío = todas las visibles. */
  items?: string[];
  columns?: 2 | 3 | 4;
  card_style?: 'overlay' | 'below' | 'full' | 'circle';
  /**
   * Diseño de la sección (lib/categoryLayouts). Ausente o desconocido = 'grid',
   * la grilla de siempre; 'stripes' y 'editorial' no usan columns ni card_style.
   */
  layout?: 'grid' | 'stripes' | 'editorial';
  slot?: ProductDetailSlot;
}

/**
 * Contenido del tipo 'locations' ("Dónde encontrarnos").
 *
 * Guarda REFERENCIAS, no ubicaciones: los datos viven en `storefront_locations`
 * y los trae `useLocations`. Si estuvieran embebidos acá, cambiar una dirección
 * obligaría a editar cada sección que la muestre.
 *
 * `location_ids` ausente o vacío = todas las ubicaciones activas del tenant.
 */
export interface CustomSectionLocationsContent {
  /** Pisa el título derivado del tipo de ubicaciones. */
  title?: string;
  location_ids?: string[] | null;
  slot?: ProductDetailSlot;
}

/** Tipo de ubicación física: define el CTA y qué se muestra de cada una. */
export type StorefrontLocationType = 'local' | 'showroom' | 'pickup' | 'warehouse';

/** Franja horaria de un día (0 = domingo). */
export interface StorefrontLocationHourRange {
  day: number;
  open: string;
  close: string;
}

/**
 * Horarios de una ubicación. `ranges` es lo que permite el pill "Abierto ahora";
 * `note` es texto libre. NULL es el caso NORMAL (1 de 8 comercios los carga),
 * no un dato faltante: sin horarios, esa línea simplemente no se pinta.
 */
export interface StorefrontLocationHours {
  ranges?: StorefrontLocationHourRange[];
  note?: string;
}

/** Fila de `storefront_locations` (sólo lectura desde el storefront). */
export interface StorefrontLocation {
  id: string;
  location_type: StorefrontLocationType;
  name: string;
  /** Dirección tal cual la escribió el comercio. NO se parsea ni se usa para armar un mapa. */
  address_line: string;
  city: string | null;
  province: string | null;
  lat: number | null;
  lng: number | null;
  /**
   * De dónde salieron lat/lng cuando el comercio pegó el link:
   *  - 'place':  el punto del local. Es el único caso en que se embebe el mapa.
   *  - 'camera': el encuadre del mapa, que puede estar a cuadras del negocio.
   *  - null:     fila anterior a la migración 20260772, origen desconocido.
   * Con 'camera' o null se muestra la dirección y el botón, sin mapa: del lado
   * del visitante nadie puede darse cuenta de que el pin está corrido.
   */
  coords_source: 'place' | 'camera' | null;
  maps_url: string | null;
  phone: string | null;
  whatsapp: string | null;
  hours: StorefrontLocationHours | null;
  by_appointment: boolean;
  photo_url: string | null;
  notes: string | null;
  position: number;
}

export interface CustomSection {
  id: string;
  company_id: string;
  catalog_type: 'retail' | 'wholesale';
  section_type: CustomSectionType;
  label: string;
  content:
    | CustomSectionBannerContent
    | CustomSectionTextContent
    | CustomSectionMarqueeContent
    | CustomSectionProductsContent
    | CustomSectionCountdownContent
    | CustomSectionCtaContent
    | CustomSectionSplitContent
    | CustomSectionVideoContent
    | CustomSectionFaqContent
    | CustomSectionDividerContent
    | CustomSectionCategoriesContent
    | CustomSectionLocationsContent
    | CustomSectionFeaturesContent
    | CustomSectionTableContent
    | CustomSectionGalleryContent
    | CustomSectionSpotlightContent
    | CustomSectionFeaturedProductContent;
  is_visible: boolean;
  page_context: CustomSectionPageContext;
  position: number;
}

/**
 * Video vertical del storefront (fila de catalog_reels).
 *
 * Dos pools que NUNCA se mezclan, garantizado por un CHECK en la DB:
 *   placement='home'    -> videos de la tienda (product_id NULL)
 *   placement='product' -> videos de UN producto (product_id obligatorio)
 * No tiene nada que ver con product_media: eso son las fotos de la galería.
 */
export interface Reel {
  id: string;
  url: string;
  poster_url: string;
  caption: string | null;
  duration_ms: number | null;
  product_id: string | null;
  /**
   * Producto COMPRABLE desde el visor (card con quick-add). Distinto de
   * product_id, que define el pool/placement y lo custodia un CHECK: un video
   * del home tiene product_id NULL y puede tener linked_product_id. Ver la
   * migración 20260773. `undefined` = la columna todavía no existe en esa base.
   */
  linked_product_id?: string | null;
  sort_order: number;
}

/** Fila cruda de products (+ variants anidadas). */
export interface Product {
  id: string;
  company_id: string;
  name: string;
  description: string | null;
  // Diseño PROPIO de la ficha de este producto (products.product_layout,
  // migración 20260919). null/ausente = usa el de la tienda. Lo arma Claude
  // por MCP. Mismo formato que catalog_settings.product_layout.
  product_layout?: { right_column?: string[]; below_product?: string[] } | null;
  retail_price: number | null;
  retail_price_transfer: number | null;
  retail_price_card: number | null;
  compare_at_price: number | null;
  // Ajuste de precio por TALLE (products.size_price_adjustments, migración
  // 20260907). NO es un precio: es { "XXL": { type: 'percent', value: 10 } }, y
  // se aplica sobre el precio ya resuelto por medio de pago. Sólo minorista.
  // Opcional: va en el grupo de columnas OPCIONALES de los SELECT, así que si la
  // migración no está aplicada llega undefined = sin ajustes. Ver lib/sizePrice.
  size_price_adjustments?: Record<string, { type: 'amount' | 'percent'; value: number }> | null;
  // Precio mayorista base ("por talle" / suelto). Solo se usa cuando storeType==='wholesale'.
  wholesale_price: number | null;
  image_url: string | null;
  images: ProductImage[] | null;
  // Videos del producto (product_media, type='video'). Puede no venir si la
  // migración aún no se aplicó (useProduct cae a un SELECT sin este embed).
  product_media?: ProductMediaRow[] | null;
  categories: string[] | null;
  // Marca del producto. OJO: acá se usa SOLO products.brand explícito. El ERP
  // cae al nombre del proveedor cuando está vacío, pero eso NO puede salir a la
  // tienda: publicaría la lista de proveedores del comercio.
  brand?: string | null;
  // Segmento / público (Masculino, Femenino, Unisex, Kids…). products.segment,
  // migración 20260761. Es la dimensión que reemplaza a tener "Campera - Kids"
  // y "Campera - Masculino" como dos categorías distintas.
  segment?: string | null;
  catalog_visible: boolean | null;
  // Estado del producto en el ERP: 'Activo' | 'Inactivo' | 'Agotado' (texto
  // libre en la DB). La tienda lo aplica en lib/productStatus: Inactivo no se
  // publica y Agotado llega con stock 0. Opcional: hay SELECTs que no lo traen.
  status?: string | null;
  // products.track_stock. false = el producto NO controla inventario (stock
  // infinito): la tienda lo muestra siempre disponible y el servidor no valida
  // ni descuenta stock al comprarlo. Opcional igual que status: hay SELECTs que
  // no lo traen, y sin el dato el producto controla stock como siempre.
  track_stock?: boolean | null;
  catalog_badge_text: string | null;
  catalog_badge_color: string | null;
  catalog_badge_visible: boolean | null;
  pack_only_sale: boolean | null;
  // Habilita la "curva surtida" (color por talle según stock) en el detalle
  // mayorista. Default false; si no viene en el SELECT se trata como apagada.
  curva_surtida_enabled?: boolean | null;
  // Marca de producto destacado (sección "Destacados" del home).
  is_featured: boolean | null;
  // Marca de "Nuevo Ingreso" (sección "Nuevos Ingresos" del home).
  is_new_arrival?: boolean | null;
  // Si true, el storefront muestra cada color como una card separada en el catálogo.
  display_variants_separately?: boolean | null;
  // Envío gratis manual por producto (lo marca el comercio en la ficha). Si el
  // badge global "Envío gratis" está activo y esto es true, la card lo muestra.
  free_shipping?: boolean | null;
  created_at: string | null;
  product_variants: Variant[];
  // ── Campos sintéticos de una "virtual card" por color (los agrega
  // toCatalogCards cuando display_variants_separately está activo). En un
  // producto normal vienen undefined. El `id` sigue siendo el real (para el
  // link y los lookups por id); estos campos sólo afectan el render de la card. ──
  /** Color de esta virtual card. */
  variant_color?: string | null;
  /** Otros colores del mismo producto, para los swatches de la card. */
  sibling_colors?: string[] | null;
  /** key estable para el grid (id real + color), evita colisión de keys. */
  card_key?: string;
}

/** Precio por cantidad de curvas (mayorista). product_curve_price_tiers. */
export interface CurvePriceTier {
  product_id: string;
  curve_quantity: number;
  price_per_unit: number;
}

/** Composición de una curva: cuántas unidades de cada talle. product_curves. */
export interface CurveDist {
  product_id: string;
  size: string;
  quantity: number;
}

/**
 * Modo de armado del pack (product_packs.pack_type):
 *  - single_color: todos los items comparten color.
 *  - assorted: colores surtidos.
 *  - free_color: color a definir por el comprador (items con color vacío).
 *  - no_distribution: sin distribución de talles (solo total_units).
 *  - mixed_models: pack de modelos surtidos. El producto es una vitrina: las prendas
 *    salen de OTROS productos y las arma el servidor al confirmar. Items con color
 *    vacío = talles fijos; sin items = talles libres (solo total_units).
 */
export type PackType = 'single_color' | 'assorted' | 'free_color' | 'no_distribution' | 'mixed_models';

/** Item de distribución de un pack (color + talle). product_pack_items. */
export interface PackItem {
  color: string;
  size: string;
  quantity: number;
}

/** Escalón de precio por cantidad de packs. product_pack_price_tiers. */
export interface PackPriceTier {
  min_packs: number;
  max_packs: number | null;
  price_per_unit: number;
}

/**
 * Pack de venta (media docena / docena / bulto) con su distribución de talles y
 * sus escalones de precio por volumen. La categoría (media docena / docena /
 * bulto) se infiere de total_units. product_packs + items + price_tiers.
 */
export interface ProductPack {
  id: string;
  product_id: string;
  pack_type: PackType;
  name: string;
  total_units: number;
  is_active: boolean;
  items: PackItem[];
  price_tiers: PackPriceTier[];
}

/** Banner del catálogo. */
export interface Banner {
  id: string;
  company_id: string;
  image_url: string;
  image_url_mobile: string | null;
  link_url: string | null;
  sort_order: number | null;
  active: boolean | null;
}

/** Story destacada del home (Extra PRO). */
export interface Story {
  id: string;
  company_id: string;
  title: string;
  image_url: string;
  link_url: string | null;
  order: number | null;
  active: boolean | null;
}

/** Testimonio de cliente (Social Proof, Extra PRO). */
export interface Testimonial {
  id: string;
  company_id: string;
  catalog_type: 'retail' | 'wholesale';
  customer_name: string;
  customer_photo_url: string | null;
  text: string;
  rating: number | null;
  order: number | null;
  active: boolean | null;
}

/** Reseña asociada a un producto puntual (Extra PRO), mostrada en su detalle. */
export interface ProductReview {
  id: string;
  product_id: string;
  customer_name: string;
  customer_photo_url: string | null;
  text: string;
  rating: number | null;
  order: number | null;
  active: boolean | null;
}

/** Item de un outfit (referencia a un producto). */
export interface OutfitItem {
  product_id: string;
  order: number | null;
  // Color fijado de la prenda dentro del look. null = el cliente elige.
  variant_color?: string | null;
}

/** Outfit / look (Extra PRO): combinación de productos. */
export interface Outfit {
  id: string;
  company_id: string;
  name: string;
  description: string | null;
  // Primera foto (dual-write de image_urls[0]); retrocompat.
  image_url: string | null;
  // Galería de fotos del look (carrusel).
  image_urls?: string[] | null;
  order: number | null;
  active: boolean | null;
  // Precio de combo (efectivo/contado) del look completo. NULL = sin combo: se
  // usa la suma de las prendas. El precio tarjeta se deriva con el ratio real
  // tarjeta/efectivo de las prendas del outfit.
  combo_price?: number | null;
  items: OutfitItem[];
}

/** Un paso del flujo de compra ("Así funciona tu compra"). */
export interface PurchaseFlowStep {
  name: string;
  detail: string;
  /** Estado visual: completado (check verde), actual (oscuro) o pendiente (gris). */
  state: 'done' | 'current' | 'pending';
}

/** catalog_settings crudo (JSONB). Todas las claves son opcionales. */
export interface RawCatalogSettings {
  logo_url?: string;
  logo_height?: number;
  favicon_url?: string;
  accent_color?: string;
  color_primary?: string;
  color_secondary?: string;
  color_accent?: string;
  color_background?: string;
  color_text?: string;
  /** Fondo propio del encabezado (hex). Ausente = el de la página. */
  header_background?: string;
  font_heading?: string;
  font_body?: string;
  /** Multiplicador global del tamaño de texto. Ausente = 1 (sin cambios). */
  font_scale?: number;
  /** Versión tipográfica. Ausente (o cualquier cosa que no sea 'v2') = v1, los estilos de siempre. */
  typography_version?: string;
  /** Sólo v2: 'original' respeta cómo se escribieron los títulos. Ausente = mayúsculas. */
  typography_title_case?: string;
  /** Plantilla aplicada (lib/storeTemplates). Sin validar: la valida normalizeStoreConfig. */
  template?: unknown;
  theme?: 'dark' | 'light';
  // Alineación de los títulos de todas las secciones del home.
  section_title_align?: 'left' | 'center' | 'right';
  // Legacy: nombre viejo de la misma config. Se usa como fallback.
  category_title_align?: 'left' | 'center' | 'right';
  // Modo de visualización de la sección de categorías en el home.
  categories_display_mode?: 'grid' | 'carousel';
  /** Círculos de color de las variantes en las cards del listado. Default true. */
  show_variant_colors?: boolean;
  // Diseño de la sección de categorías: columnas (en desktop) y estilo de card.
  // Las imágenes por categoría NO viven acá: se guardan en
  // catalog_category_order.image_url (las lee useCategories como cat.imageUrl).
  categories_section?: {
    columns?: 2 | 3 | 4;
    card_style?: 'overlay' | 'below' | 'full' | 'circle';
    // Franjas o Editorial reemplazan la grilla (y el bloque propio de cada
    // plantilla). Ausente o desconocido = 'grid': todo como hasta ahora.
    layout?: 'grid' | 'stripes' | 'editorial';
  };
  // Esquinas de toda la tienda. `corners` manda sobre cards, banners, inputs y
  // chips; `button_corners` es aparte para permitir el combo más pedido en
  // indumentaria (cards rectas + botón cápsula). Ausentes = 'rounded'/'rounded',
  // que es exactamente el look que la tienda tenía antes del token.
  corners?: CornerStyle;
  button_corners?: ButtonCornerStyle;
  tagline?: string;
  whatsapp?: string;
  // Modo de venta de la tienda (seam para la fase de render mayorista).
  sale_mode?: 'retail' | 'wholesale' | 'both';
  // Mínimo de compra para la tienda mayorista. Tres criterios posibles:
  //  - 'units'  → mínimo por cantidad de unidades (min_order_quantity)
  //  - 'amount' → mínimo por monto del carrito (min_order_amount)
  //  - 'both'   → deben cumplirse ambos a la vez
  // min_order_quantity se conserva con su semántica histórica (default 'units').
  min_order_quantity?: number;
  min_order_amount?: number;
  min_order_mode?: 'units' | 'amount' | 'both';
  // Envío gratis a partir de este monto de mercadería (sin envío ni packaging).
  // 0 / ausente = la promoción está apagada y el envío se cobra siempre. Vive en
  // el `settings` de CADA tienda, así que la minorista y la mayorista pueden
  // tener umbrales distintos (o una sola tenerla prendida).
  free_shipping_from?: number;
  // Si el checkout exige el horario para recibir/retirar el pedido.
  // Ausente/true → obligatorio (comportamiento histórico); false → opcional.
  require_delivery_time?: boolean;
  // Packaging de regalo opcional en el checkout (mono/papel). Lo elige el cliente.
  gift_wrap_enabled?: boolean;
  gift_wrap_label?: string;
  gift_wrap_description?: string;
  gift_wrap_price?: number;
  /** Cómo se muestran las reseñas de la ficha. Ausente = según la zona. */
  product_reviews_display_mode?: 'carousel' | 'stack';
  // Políticas de la tienda (acordeones en el detalle).
  envio_politica?: string;
  cambios_politica?: string;
  pagos_politica?: string;
  /** Ítems extra del menú lateral (crudo, tal como lo guarda el editor del ERP). */
  menu_items?: unknown;
  top_bar_text?: string;
  top_bar_animated?: boolean;
  // Pagos / cuotas
  card_payment_text?: string;
  card_installments?: number;
  /** Qué precios muestra la tienda. Ver StoreConfig.priceDisplay. */
  price_display?: 'all' | 'contado' | 'card';
  /** Cómo se llama el precio de contado: 'both' (default) | 'cash' | 'transfer'. */
  cash_label?: 'both' | 'cash' | 'transfer';
  /** Qué precio va grande cuando se muestran los dos: 'cash' (default) | 'card'. */
  price_emphasis?: 'cash' | 'card';
  banner_url?: string;
  banner_url_mobile?: string;
  banner_text?: string;
  // Texto de la barra superior EXCLUSIVO del storefront minorista. Si no está,
  // no se muestra la barra (no usamos top_bar_text, que es del catálogo mayorista).
  storefront_announcement?: string;
  // Hero (nuevas claves del storefront)
  hero_enabled?: boolean;
  hero_image_url?: string;
  hero_image_url_mobile?: string;
  hero_title?: string;
  hero_subtitle?: string;
  hero_cta_text?: string;
  hero_cta_link?: string;
  /** Aspecto del botón del hero (forma / tamaño / color). Ver HeroCtaStyle. */
  hero_cta_style?: { shape?: string; size?: string; variant?: string };
  /**
   * 'image_only' esconde título, subtítulo y botón sobre la imagen;
   * 'image_with_text' los muestra. Ausente = tiendas anteriores al selector: se
   * decide por si hay textos cargados (ver resolveHeroMode).
   */
  hero_mode?: string;
  /**
   * Encuadre del hero en ESCRITORIO: 'cover' (alto de pantalla, la imagen se
   * recorta para llenarlo) o 'contain' (el alto sigue la proporción real de la
   * imagen, sin recorte). Ausente = 'cover', el comportamiento histórico.
   */
  hero_fit?: string;
  // Secciones
  section_categories?: boolean;
  section_featured?: boolean;
  section_new_arrivals?: boolean;
  // Ausente en las tiendas creadas antes del flag → se lee con default true.
  section_offers?: boolean;
  section_outfits?: boolean;
  section_upsell?: boolean;
  section_probador?: boolean;
  section_virtual_tryon?: boolean;
  section_stories?: boolean;
  section_reels?: boolean;
  /** Títulos/subtítulos por sección que edita el comercio en el admin. */
  section_titles?: Record<string, { title?: string; subtitle?: string }>;
  section_social_proof?: boolean;
  section_product_reviews?: boolean;
  section_newsletter?: boolean;
  section_trust_badges?: boolean;
  // Orden de las secciones del home (keys), configurado en el admin (drag & drop).
  sections_order?: string[];
  // Máximo de CARDS visibles por sección de productos del home (Destacados,
  // Nuevos ingresos, Ofertas). Se cuenta sobre las cards ya expandidas por color,
  // no sobre productos. Ausente = 12 (el límite histórico). Rango válido: 4-24.
  section_max_items?: number;
  // Cómo se muestran las secciones de productos del home (Destacados, Nuevos
  // ingresos, Ofertas y las personalizadas que no elijan lo suyo): grilla o fila
  // horizontal scrolleable. Ausente = 'grid' (lo que venían mostrando todas).
  products_display_mode?: 'grid' | 'carousel';
  // Override POR SECCIÓN del modo de arriba, ej: { new_arrivals: 'carousel' }.
  // Clave ausente para una sección = usa products_display_mode. Mismo formato
  // que section_titles (mapa por key de sección).
  section_display_modes?: Record<string, 'grid' | 'carousel'>;
  // Layout personalizable de la ficha de producto (drag & drop del admin). Cada
  // token es un id de bloque predefinido o una referencia `custom:<uuid>` a una
  // sección custom del detalle. Ausente/null = layout por defecto (render legacy).
  // Ver src/lib/productLayout.ts.
  product_layout?: { right_column?: string[]; below_product?: string[] } | null;
  // Bloque "Complementarios" (cross-selling) de la ficha. Config por modo
  // (retail/wholesale) porque `settings` ya es por canal. La visibilidad on/off
  // sale de section_upsell; acá van sólo los parámetros del bloque.
  complementary_block?: {
    titulo?: string;
    maximo_visible?: number;
    ocultar_sin_stock?: boolean;
    mostrar_otros_colores?: boolean;
    mostrar_outfit?: boolean;
    outfit_presentacion?: 'card_destacada' | 'en_lista';
    outfit_desempate?: 'orden_manual' | 'mas_vendido';
  } | null;
  // "Oferta antes de pagar" (order bump): UN producto fijo que el checkout ofrece
  // con un tilde, a un precio especial que sólo existe ahí. Por canal, como todo
  // `settings`.
  order_bump?: {
    enabled?: boolean;
    product_id?: string | null;
    // Precio especial POR UNIDAD.
    price?: number | null;
    // Unidades fijas que suma el tilde (pack de medias en la mayorista). Ausente = 1.
    quantity?: number | null;
  } | null;
  // Presentación del bloque "Escalones por cantidad" ("Lleva N") de la ficha.
  // Los escalones en sí salen de category_volume_tiers (por categoría); esto es
  // sólo cómo se muestran. Por canal, como todo `settings`. Ausencia = default
  // (ver QUANTITY_TIERS_DEFAULTS en src/components/QuantityTierSelector.tsx).
  quantityTiersLayout?: 'cards' | 'list';   // default 'cards'
  quantityTiersShowSavings?: boolean;       // default false
  quantityTiersShowCardPrice?: boolean;     // default true
  // «Elegí cómo comprar» en el producto. En false no se muestran; el carrito descuenta igual.
  show_quantity_on_product?: boolean;       // default true: 2 remeras, 3 remeras…
  show_combos_on_product?: boolean;         // default true
  // Shipping promise
  shipping_promise_enabled?: boolean;
  shipping_promise_title?: string;
  shipping_promise_subtitle?: string;
  shipping_promise_color?: string;
  // Trust badges (etiquetas configurables; 4 textos).
  // Legacy: string[]. Nuevo (panel ProCurva): [{icon, text}].
  trust_badges?: Array<string | { icon?: string; text?: string }>;
  // Color de fondo de la barra de trust badges. Vacío = transparente.
  trust_badges_bg_color?: string;
  // Color del texto e íconos de la barra de trust badges. Default #000000.
  trust_badges_text_color?: string;
  // Ocultar de la tienda los productos sin stock (en vez de mostrarlos con el
  // cartel "Sin stock" al final de la grilla). Default false. Lo escribe el
  // panel Productos del editor. Ver lib/productStatus.
  hide_out_of_stock?: boolean;
  // Ocultar los talles y colores sin stock en la ficha y en los quick-add
  // (reels, complementarios) en vez de mostrarlos tachados. Solo venta suelta:
  // las curvas y packs mayoristas necesitan ver la curva completa. Default false.
  hide_out_of_stock_variants?: boolean;
  show_shipping_calculator?: boolean;
  // Medio de pago que viene marcado al entrar al checkout. Ausente = 'transferencia'
  // (lo de siempre). Si la tienda no ofrece ese medio, se usa el primero disponible.
  default_pay_method?: string;
  // A qué precio cobra "Dinero en cuenta" (saldo de Mercado Pago): 'cash' = precio
  // de contado, igual que transferencia (lo de siempre); 'card' = precio de tarjeta,
  // para el comercio que da el descuento solo por transferencia. Ausente = 'cash'.
  mp_cuenta_price_mode?: string;
  // Precio de transferencia, efectivo, dinero en cuenta y GoCuotas en la tienda
  // online: 'cash' = precio de contado, con su descuento (lo de siempre); 'card' =
  // precio de lista, para el comercio que da el descuento solo en el local.
  // Ausente = 'cash'. Ver lib/onlineCash.ts.
  online_cash_price_mode?: string;
  // true = el checkout online no ofrece "Transferencia" (si queda Mercado Pago o
  // GoCuotas). Ausente = se ofrece como siempre. Sin interruptor en el ERP: se
  // prende por SQL a pedido. Ver storePayMethods (lib/payMethods.ts).
  hide_transfer_online?: boolean;
  // Badges de las product cards (Últimas unidades / Nuevo / Envío gratis /
  // Descuento). Cada uno: on/off, color de fondo (texto por contraste) y label;
  // low_stock/new con su parámetro propio. Lo escribe el panel Diseño → Badges.
  badges?: {
    // Globales (aplican a todos los badges por igual).
    style?: 'solid' | 'glass' | 'outline';
    position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'above-name';
    show_icons?: boolean;
    // Por badge.
    low_stock?: { enabled?: boolean; color?: string; label?: string; threshold?: number };
    new?: { enabled?: boolean; color?: string; label?: string; window_days?: number };
    free_shipping?: { enabled?: boolean; color?: string; label?: string };
    discount?: { enabled?: boolean; color?: string; label?: string };
    // Color global de la "Etiqueta del catálogo" (badge de texto por producto,
    // products.catalog_badge_text). El color ya no es por producto: se define una
    // vez acá y aplica a todas las etiquetas.
    custom?: { color?: string };
  };
  // Flujo de compra ("Así funciona tu compra") en el detalle de producto.
  purchase_flow_enabled?: boolean;
  purchase_flow_steps?: PurchaseFlowStep[];
  // Social
  social_instagram?: string;
  instagram_url?: string;
  facebook_url?: string;
  social_tiktok?: string;
  tiktok_url?: string;
  contact_email?: string;
  // Footer
  footer_text?: string;
  show_powered_by?: boolean;
  christmas_snow?: boolean;
  christmas_snow_until?: string;
  // SEO
  meta_title?: string;
  meta_description?: string;
  og_image_url?: string;
  // Analytics (slots: si están, se inyectan los scripts)
  ga_id?: string;
  meta_pixel_id?: string;
  // Pagos
  payment_methods_icons?: string[];
  mercadopago_enabled?: boolean;
  // Habilita GoCuotas (cuotas sin interés con débito) en el checkout del storefront.
  gocuotas_enabled?: boolean;
  // Transferencia bancaria directa: snapshot de la cuenta destino del ecommerce
  // (lo escribe el admin de ProCurva). Si transfer_enabled y hay datos, el
  // checkout muestra alias/CBU/titular + CUIT con botones de copiar/comprobante.
  transfer_enabled?: boolean;
  transfer_account?: {
    name?: string;
    alias?: string;
    cbu?: string;
    holder?: string;
    cuit?: string;
    details?: string;
  } | null;
  // Newsletter (Extra PRO): textos del formulario.
  newsletter_config?: {
    title?: string;
    subtitle?: string;
    button_text?: string;
    success_message?: string;
  };
  // Newsletter — popup de captura (Extra PRO).
  newsletter_popup?: {
    enabled?: boolean;
    title?: string;
    subtitle?: string;
    button_text?: string;
    success_message?: string;
    ask_name?: boolean;
    delay_seconds?: number;
    once?: boolean;
    bg_color?: string;
    button_color?: string;
    footer_text?: string;
    coupon_code?: string;
  };
  // Franja promocional (PRO) con countdown.
  promo_banner?: {
    enabled?: boolean;
    text?: string;
    bg_color?: string;
    text_color?: string;
    countdown_enabled?: boolean;
    countdown_end?: string;
    ended_text?: string;
    position?: 'top' | 'below_navbar';
    text_size?: 'sm' | 'md' | 'lg';
  };
}

/** Fila cruda de companies (campos que leemos). */
export interface CompanyRow {
  id: string;
  name: string;
  plan: string | null;
  catalog_enabled: boolean | null;
  catalog_slug: string | null;
  catalog_settings: RawCatalogSettings | null;
  catalog_shipping_message: string | null;
}

/** Tipo de tienda resuelta por slug. */
export type StoreType = 'retail' | 'wholesale';

/**
 * Payload saneado que devuelve la RPC `get_storefront_by_slug` (o
 * `verify_storefront_password`). NUNCA incluye el password de la tienda.
 * Para una tienda mayorista protegida sin desbloquear, `settings` viene null
 * y sólo trae branding mínimo (`name`, `logo_url`) para pintar el gate.
 */
export interface ResolvedStorefront {
  company_id: string;
  name: string | null;
  plan: string | null;
  store_type: StoreType;
  slug: string;
  requires_password: boolean;
  /**
   * Disponibilidad de la tienda (toggle "página en construcción" del admin).
   * `false` ⇒ la tienda está publicada pero el comercio la desactivó
   * temporalmente: el storefront muestra la página de aviso en vez del catálogo.
   * Optativo / default true: payloads viejos o `verify_storefront_password` no lo traen.
   */
  active?: boolean;
  /**
   * Mensaje personalizado para la página "en construcción" (cuando active=false).
   * Si es null/vacío, el storefront usa el texto genérico.
   */
  message?: string | null;
  shipping_message: string | null;
  logo_url?: string | null;
  settings: RawCatalogSettings | null;
  /**
   * QUÉ tienda es, dentro de companies.storefront_config. `store_type` sigue
   * siendo el MODO (retail/wholesale) para no romper el contrato viejo, pero con
   * multi-tienda dos tiendas de la misma empresa pueden compartir modo — la
   * identidad es ésta. Optativo: un payload viejo o cacheado no lo trae.
   */
  store_key?: string | null;
  /** Igual a `store_type`; nombre nuevo, más explícito. */
  mode?: StoreType | null;
  /**
   * Qué productos muestra esta tienda (ver lib/productFilter). Es lo que permite
   * que dos marcas compartan depósito y stock pero no catálogo.
   */
  product_filter?: { mode?: string; values?: string[] } | null;
}

/** Presentación del outfit dentro del bloque de complementarios. */
export type ComplementaryOutfitPresentation = 'card_destacada' | 'en_lista';
/** Desempate cuando el producto pertenece a varios outfits. */
export type ComplementaryOutfitTiebreak = 'orden_manual' | 'mas_vendido';

/** Config resuelta del bloque "Complementarios" (cross-selling). */
export interface ComplementaryBlockConfig {
  titulo: string;
  maximoVisible: 2 | 3 | 4;
  ocultarSinStock: boolean;
  mostrarOtrosColores: boolean;
  mostrarOutfit: boolean;
  outfitPresentacion: ComplementaryOutfitPresentation;
  outfitDesempate: ComplementaryOutfitTiebreak;
}

/** Config normalizada que consume toda la UI. */
/**
 * Ítem extra del menú lateral, configurado por el comercio en el editor visual.
 * Los fijos (Inicio / Productos / Categorías / Outfits) NO salen de acá.
 */
export type StoreMenuItem =
  | { kind: 'link'; id: string; label: string; url: string; external: boolean; newTab: boolean }
  | {
      kind: 'tracking';
      id: string;
      label: string;
      help: string;
      carriers: Array<{ name: string; url: string }>;
    }
  | { kind: 'page'; id: string; label: string; slug: string; body: string; imageUrl: string };

/** Medios de pago del checkout (mismo orden en que se muestran). */
export const CHECKOUT_PAY_METHODS = ['transferencia', 'efectivo', 'mp_cuenta', 'tarjeta', 'gocuotas'] as const;
export type CheckoutPayMethod = (typeof CHECKOUT_PAY_METHODS)[number];

export interface StoreConfig {
  companyId: string;
  /** Pais de la empresa: define la moneda de los precios. Ver lib/regional.ts.
   *  Llega en settings.country (migracion 20260818_storefront_country). Default AR. */
  country: string;
  name: string;
  plan: string;
  isPro: boolean;
  /** Plan pago (TIENDA o PROFESIONAL) — habilita features de plan TIENDA en adelante. */
  isPaid: boolean;
  slug: string;
  // Tipo de tienda resuelta + modo de venta (seam para la fase de render mayorista).
  storeType: StoreType;
  saleMode: 'retail' | 'wholesale' | 'both';
  // Mínimo de compra en mayorista. 0 = sin mínimo. El modo define qué criterio
  // se exige (unidades, monto, o ambos). Retail ignora estos valores.
  minOrderQuantity: number;
  minOrderAmount: number;
  minOrderMode: 'units' | 'amount' | 'both';
  // Monto de mercadería a partir del cual el envío pasa a costar 0. 0 = apagado.
  // Qué subtotal se compara contra este número está definido en un solo lugar
  // (`evalFreeShipping`, lib/shipping.ts) y lo usan el carrito y el checkout.
  freeShippingFrom: number;
  // El checkout exige el horario de entrega/retiro. Default true (obligatorio).
  requireDeliveryTime: boolean;
  /**
   * Packaging de regalo opcional del checkout. `price: 0` = gratis (se muestra
   * como "Gratis", no como "$ 0"). Siempre presente: si el comercio no lo
   * configuró viene con enabled:false, así el render no depende de un opcional
   * (la config cacheada de una build vieja no tiene la clave — ver el bump de
   * `procurva_store_config_vN` en StoreProvider).
   */
  giftWrap: { enabled: boolean; label: string; name: string; description: string; price: number };
  /**
   * Reseñas de la ficha: carrusel o una abajo de la otra. `null` = automático
   * según la zona (carrusel a ancho completo, apiladas en la columna). Los tres
   * estados son necesarios: sin el null, elegir "automático" tendría que
   * guardar un valor concreto y la zona dejaría de decidir.
   */
  reviewsDisplayMode: 'carousel' | 'stack' | null;
  // Políticas de la tienda (acordeones del detalle). '' = no mostrar.
  policyShipping: string;
  policyReturns: string;
  policyPayments: string;
  /**
   * Ítems extra del menú lateral, ya saneados y en orden. Siempre presente
   * (array vacío si el comercio no configuró ninguno): el render los recorre
   * sin guarda, y la config cacheada de una build vieja no trae la clave — por
   * eso se bumpea `procurva_store_config_vN` en StoreProvider.
   */
  menuItems: StoreMenuItem[];
  // Branding
  logoUrl: string;
  logoHeight: number;
  faviconUrl: string;
  // Colores
  colorPrimary: string;
  colorSecondary: string;
  colorAccent: string;
  colorBackground: string;
  colorText: string;
  /**
   * Fondo propio del encabezado (hex). null/ausente = el de la página, como
   * siempre. Existe por los logos claros: una marca con logo blanco sobre fondo
   * de página blanco no tenía forma de que el logo se viera. El color del texto
   * y los íconos del encabezado NO se elige: sale del contraste con este fondo.
   */
  headerBackground?: string | null;
  // Tipografía
  fontHeading: string;
  fontBody: string;
  /**
   * Multiplicador global del tamaño de texto (1 = el de siempre). Se inyecta
   * como `--font-scale` y lo consumen todos los tamaños de la tienda.
   */
  fontScale: number;
  /**
   * Versión tipográfica GUARDADA (lib/typography). Lo que se pinta puede
   * diferir por la vista previa del ERP: usar `typographyFor()` o
   * `useTypography()`, nunca este campo directo.
   */
  typographyVersion: 'v1' | 'v2';
  /** Capitalización de los títulos en v2 (en v1 no tiene efecto). */
  titleCase: 'upper' | 'original';
  /**
   * Plantilla que existe en el registro (lib/storeTemplates), o null = el
   * aspecto de siempre. Una referencia guardada inválida o desconocida da null.
   * Puede faltar en una entrada de caché anterior (v22 sin la clave): leer con guarda.
   */
  template: StoreTemplateRef | null;
  /**
   * H9: la referencia guardada {id, version} tal cual, validada sólo en su forma,
   * para el catálogo nuevo de plantillas (templates/registry). `template` sigue
   * siendo sólo de las v1 y no cambia. Puede faltar en una entrada de caché
   * anterior: leer con guarda.
   */
  templateRef?: StoreTemplateRef | null;
  // Alineación de los títulos de todas las secciones del home.
  sectionTitleAlign: 'left' | 'center' | 'right';
  // Modo de visualización de la sección de categorías del home.
  categoriesDisplayMode: 'grid' | 'carousel';
  /**
   * Círculos de color de las variantes debajo del precio, en las cards del
   * listado. Se apagan para las tiendas cuyas variantes no son colores reales.
   * No afecta al selector de color de la ficha: ahí hay que poder elegir.
   */
  showVariantColors: boolean;
  // Diseño de la sección de categorías: columnas (desktop, 2 fijas en mobile) y
  // estilo de card. Las imágenes por categoría viven en catalog_category_order.
  categoriesSection: {
    columns: 2 | 3 | 4;
    cardStyle: 'overlay' | 'below' | 'full' | 'circle';
    // Sólo presente con Franjas o Editorial: en Grilla la config queda idéntica
    // a la de siempre (el golden de store-templates lo verifica).
    layout?: 'stripes' | 'editorial';
  };
  // Esquinas globales (ver CornerStyle). Las consume applyTheme, que las traduce
  // a las CSS variables --radius-*; ningún componente las lee directo.
  corners: CornerStyle;
  buttonCorners: ButtonCornerStyle;
  // Top bar
  topBarAnimated: boolean;
  tagline: string;
  // Barra de anuncio: storefront_announcement, o top_bar_text si el primero está
  // vacío. '' = no mostrar. Ya no existe un `topBarText` aparte: era un campo sin
  // un solo consumidor, y tener las dos claves sueltas es lo que dejó el texto de
  // 5 comercios sin renderizar. Acá entra resuelto o no entra.
  announcement: string;
  // Pagos / cuotas
  cardPaymentText: string;
  installmentsCount: number;
  /**
   * true sólo si el comercio guardó `card_installments` (un número válido, 0
   * incluido). Con la clave ausente, `installmentsCount` es el 3 por defecto:
   * nadie escribía la clave antes del campo del editor (21/08/2026) y el editor
   * sólo la escribe cuando el comercio teclea. Classic no lo lee; lo usan las
   * plantillas para no anunciar cuotas que el comercio nunca confirmó.
   * Opcional: una configuración en caché de antes no lo trae (= no confirmado).
   */
  installmentsExplicit?: boolean;
  /**
   * Qué precios muestra la tienda en productos, carrito y combos:
   *  'all'     → contado protagonista + "$X con tarjeta" + cuotas (default, lo de siempre)
   *  'contado' → SOLO el precio de contado. Sin renglón de tarjeta, sin cuotas, sin badge %
   *  'card'    → SOLO el precio de tarjeta + cuotas
   * NO afecta al checkout: ahí el total tiene que reflejar el medio que eligió
   * el cliente, se muestre lo que se muestre en la vidriera.
   */
  priceDisplay: 'all' | 'contado' | 'card';
  /** Ya resuelto a texto: "efectivo o transferencia" | "efectivo" | "transferencia". */
  cashLabel: string;
  /**
   * Con los dos precios visibles (`priceDisplay: 'all'`), cuál va GRANDE:
   *  'cash' → contado grande, "$X con tarjeta" chico debajo (default, lo de siempre)
   *  'card' → tarjeta (precio de lista) grande + cuotas, y el contado chico debajo
   * Sólo cambia el orden visual: los montos y el checkout no cambian.
   */
  priceEmphasis: 'cash' | 'card';
  // Hero
  heroEnabled: boolean;
  heroImageUrl: string;
  /** Versión mobile opcional del hero. Si está vacía, mobile usa heroImageUrl. */
  heroImageMobileUrl: string;
  heroTitle: string;
  heroSubtitle: string;
  heroCtaText: string;
  heroCtaLink: string;
  /** Aspecto del botón del hero, ya normalizado (el render sólo mapea a clases). */
  heroCta: HeroCtaStyle;
  /**
   * 'image_only' = la imagen sola, sin textos ni botón encima.
   * 'auto' = tiendas que nunca tocaron el selector: se muestra lo que haya cargado.
   */
  heroMode: 'image_only' | 'image_with_text' | 'auto';
  /**
   * Encuadre del hero en escritorio (en mobile siempre manda la imagen mobile).
   *  - 'cover'   → alto de pantalla, la imagen se recorta para llenarlo.
   *  - 'contain' → el alto sale de la proporción real de la imagen: entera.
   */
  heroFit: HeroFit;
  // Secciones
  sections: {
    categories: boolean;
    featured: boolean;
    newArrivals: boolean;
    offers: boolean;
    outfits: boolean;
    upsell: boolean;
    probador: boolean;
    virtualTryon: boolean;
    stories: boolean;
    reels: boolean;
    socialProof: boolean;
    productReviews: boolean;
    newsletter: boolean;
    trustBadges: boolean;
  };
  // Orden de las secciones del home (keys del admin). Vacío = orden por defecto.
  sectionsOrder: string[];
  // Máximo de cards por sección de productos del home. Siempre resuelto (default
  // 12, clamp 4-24) — ver normalizeStoreConfig.
  sectionMaxItems: number;
  /**
   * Modo POR DEFECTO de las secciones de productos: grilla o fila horizontal
   * scrolleable. Es el que usan las secciones personalizadas que no eligen el
   * suyo; para las tres fijas del home usá `sectionDisplayModes`.
   */
  productsDisplayMode: 'grid' | 'carousel';
  /**
   * Modo YA RESUELTO de cada sección fija de productos (featured / new_arrivals
   * / offers): el override de la sección, o el modo por defecto si no tiene.
   */
  sectionDisplayModes: Record<string, 'grid' | 'carousel'>;
  /** Título de la sección de videos del home. Lo escribe el comercio. */
  reelsTitle: string;
  /**
   * Encabezados de las secciones del home, YA RESUELTOS (lo que cargó el
   * comercio en `section_titles`, o el default histórico de la sección).
   * `label` es el volanta chico y `title` el titular grande.
   */
  sectionHeadings: Record<string, { label: string; title: string }>;
  // Layout de la ficha de producto resuelto (o null si el tenant no configuró
  // uno). null = render legacy fijo (idéntico a antes). Ver productLayout.ts.
  productLayout: ProductLayout | null;
  // Bloque "Complementarios" (cross-selling) de la ficha, resuelto con defaults.
  // La visibilidad on/off es sections.upsell (no vive acá).
  complementaryBlock: ComplementaryBlockConfig;
  // "Oferta antes de pagar" del checkout, resuelta. null = apagada o incompleta.
  orderBump: { productId: string; price: number; quantity: number } | null;
  // Presentación del bloque de escalones por cantidad ("Lleva N") de la ficha.
  // Defaults en QUANTITY_TIERS_DEFAULTS (components/QuantityTierSelector.tsx).
  quantityTiersLayout: 'cards' | 'list';
  quantityTiersShowSavings: boolean;
  quantityTiersShowCardPrice: boolean;
  /** Mostrar en el producto las promos por cantidad / los combos. El carrito los aplica igual. */
  showQuantityOnProduct: boolean;
  showCombosOnProduct: boolean;
  // Shipping
  shippingPromiseEnabled: boolean;
  shippingPromiseTitle: string;
  /**
   * true sólo si el comercio guardó `shipping_promise_title` (un texto, aunque
   * esté vacío). Sin la clave, `shippingPromiseTitle` es «Envío rápido» por
   * defecto. Lo escriben sólo los campos del editor del ERP al teclear (no hay
   * valor por defecto que se guarde solo). No cambia lo que muestra Classic.
   */
  shippingPromiseTitleExplicit?: boolean;
  shippingPromiseSubtitle: string;
  shippingPromiseColor: string;
  shippingMessage: string;
  // Trust badges (4 etiquetas)
  trustBadgeLabels: string[];
  // Color de fondo de la barra de trust badges ('' = transparente).
  trustBadgesBgColor: string;
  // Color del texto e íconos de la barra de trust badges (independiente de --color-text).
  trustBadgesTextColor: string;
  // El que cargó el comercio, sin el negro por defecto ('' = no eligió). Lo usa v2.
  trustBadgesTextColorCustom: string;
  // Los productos sin stock no se muestran en la tienda (listados, búsqueda,
  // menú, outfits). La ficha por link directo sigue abriendo, no comprable.
  hideOutOfStock: boolean;
  // Los talles/colores sin stock no se muestran al elegir (venta suelta). Si el
  // producto está agotado entero se muestran igual, tachados, para que la ficha
  // por link directo no quede sin opciones.
  hideOutOfStockVariants: boolean;
  // "Calculá tu envío" en la ficha de producto. Default true (lo de siempre);
  // el comercio lo apaga desde el editor (Promesa de envío). LAS POPAS, 20/11/2026.
  showShippingCalculator: boolean;
  // Medio de pago marcado de entrada en el checkout. Default 'transferencia'
  // (sin comisión para el comercio); el comercio lo cambia desde el editor
  // (Checkout). LAS POPAS, 20/11/2026.
  defaultPayMethod: CheckoutPayMethod;
  // Precio que cobra "Dinero en cuenta". Default 'cash' (contado, como siempre);
  // 'card' = precio de tarjeta, sin el descuento por pago. El comercio lo cambia
  // desde el editor (Checkout). Indumentaria VR, 24/11/2026.
  mpCuentaPriceMode: 'cash' | 'card';
  // Precio de los medios de contado en la tienda online. Default 'cash' (con el
  // descuento de contado, como siempre); 'card' = todos los medios cobran precio de
  // lista y la tienda no muestra el de contado. Lo cambia el comercio desde el ERP
  // (Tienda → Diseño → Precios). LAS POPAS, 14/12/2026. Ver lib/onlineCash.ts.
  onlineCashPriceMode: 'cash' | 'card';
  // Ocultar "Transferencia" en el checkout online (setting hide_transfer_online).
  // LAS POPAS, 14/12/2026. Ver storePayMethods.
  hideTransferOnline: boolean;
  // Badges de las product cards, normalizados con defaults. El texto se resuelve
  // por contraste sobre `color`. `discount.color` vacío = usa el color de acento.
  badges: {
    // Globales (estilo, esquina de anclaje y si se muestran los íconos).
    style: 'solid' | 'glass' | 'outline';
    position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'above-name';
    showIcons: boolean;
    // Por badge.
    lowStock: { enabled: boolean; color: string; label: string; threshold: number };
    new: { enabled: boolean; color: string; label: string; windowDays: number };
    freeShipping: { enabled: boolean; color: string; label: string };
    discount: { enabled: boolean; color: string; label: string };
    // Color global de la "Etiqueta del catálogo" (badge de texto por producto).
    custom: { color: string };
  };
  // Flujo de compra ("Así funciona tu compra") en el detalle de producto.
  purchaseFlowEnabled: boolean;
  purchaseFlowSteps: PurchaseFlowStep[];
  // Social / contacto
  whatsapp: string;
  instagramUrl: string;
  facebookUrl: string;
  tiktokUrl: string;
  contactEmail: string;
  // Footer
  footerText: string;
  showPoweredBy: boolean;
  christmasSnowUntil?: number | null;
  paymentMethods: string[];
  // Pagos online (MercadoPago Checkout Pro). true si el comercio conectó su MP.
  mercadopagoEnabled: boolean;
  // Pagos en cuotas con GoCuotas. true si el comercio lo habilitó en el editor.
  gocuotasEnabled: boolean;
  // Cuenta para transferencia bancaria directa (snapshot del admin). null si el
  // comercio no asignó cuenta destino o no cargó ningún dato (alias/CBU/details):
  // en ese caso el checkout cae al flujo de Transferencia anterior (MP/WhatsApp).
  transferAccount: {
    name: string;
    alias: string;
    cbu: string;
    holder: string;
    cuit: string;
    details: string;
  } | null;
  // SEO
  metaTitle: string;
  metaDescription: string;
  ogImageUrl: string;
  // Analytics (vacío = no inyectar nada)
  gaId: string;
  metaPixelId: string;
  // Newsletter (Extra PRO): textos del formulario, con defaults aplicados.
  newsletterConfig: {
    title: string;
    subtitle: string;
    buttonText: string;
    successMessage: string;
  };
  // Newsletter — popup de captura (Extra PRO), con defaults aplicados.
  newsletterPopup: {
    enabled: boolean;
    title: string;
    subtitle: string;
    buttonText: string;
    successMessage: string;
    askName: boolean;
    delaySeconds: number;
    once: boolean;
    bgColor: string;
    buttonColor: string;
    footerText: string;
    couponCode: string;
  };
  // Franja promocional (PRO) con countdown.
  promoBanner: {
    enabled: boolean;
    text: string;
    bgColor: string;
    textColor: string;
    countdownEnabled: boolean;
    countdownEnd: string;
    endedText: string;
    position: 'top' | 'below_navbar';
    textSize: 'sm' | 'md' | 'lg';
  };
}

/** Item del carrito (persistido en localStorage). */
export interface CartItem {
  product_id: string;
  variant_id: string;
  name: string;
  // Categorías del producto (para promos por cantidad con scope categoría).
  // Opcional: carritos viejos no la tienen -> no cuentan para promos por categoría.
  categories?: string[] | null;
  size: string | null;
  color: string | null;
  unit_price: number;
  // Precio unitario de contado (efectivo/transferencia) cuando es más barato que
  // `unit_price` (que en retail es el de tarjeta). Solo lo setea retail suelto si
  // hay descuento por contado. Si falta (carritos viejos, mayorista) se usa
  // `unit_price` para todos los métodos.
  unit_price_cash?: number;
  qty: number;
  image_url: string | null;
  // Modo de compra mayorista. 'suelto' (default), 'curva', 'curva_surtida' o 'pack'.
  // Retail no lo setea (salvo 'tier', ver abajo). 'curva_surtida' = curva con color
  // por talle asignado server-side al confirmar (NO trae variant_id; el cliente
  // solo elige cantidad).
  source?: 'suelto' | 'curva' | 'curva_surtida' | 'pack' | 'tier';
  // Cantidad de curvas elegida (source==='curva' o 'curva_surtida'), para agrupar/mostrar.
  curves?: number;
  // Precio por unidad del tier (solo source==='curva_surtida'). Viaja al staging
  // para que el server lo use al explotar las variantes surtidas.
  curve_price_per_unit?: number;
  // Id único de línea (solo source==='curva_surtida'): cada curva surtida es una
  // línea propia que NO se fusiona con otras (no tiene variant_id para distinguirlas).
  lineId?: string;
  // Datos del pack (solo source==='pack'), para agrupar/mostrar y recalcular precio.
  packId?: string;
  packLabel?: string;
  // Cantidad de packs elegida (solo source==='pack').
  packs?: number;
  // Pack de modelos surtidos (pack_type 'mixed_models'): la línea viaja SIN variante
  // (variant_id null en el pedido) y el servidor arma las prendas al confirmar. En el
  // carrito usa un variant_id sintético `mix-<packId>` solo para la clave de la línea.
  packMixed?: boolean;
  // ── Promoción automática aplicada a este item (si la hubo). El `unit_price`
  // (y `unit_price_cash`) YA vienen con el descuento de la promo restado; estos
  // campos son para mostrar el ahorro en el carrito y trackear la venta por
  // promo (se serializan dentro de catalog_orders.items, sin migración). ──
  promo_id?: string;
  promo_name?: string;
  // Precio unitario ORIGINAL (antes de la promo), para mostrar el tachado/ahorro.
  unit_price_original?: number;
  // Precio de CONTADO de lista (antes de la promo automática). Sólo en sueltos con
  // promo y contado. Es la base de la promo por cantidad en contado, para que no
  // se acumule con la automática (lib/cart.ts priceCartItems). No viaja al pedido.
  unit_price_cash_original?: number;
  // Si la promo NO es acumulable con cupones (gatea el cupón en el checkout).
  promo_stackable?: boolean;
  // ── PROTOTIPO volume tiers (retail, source='tier') ──────────────────────────
  // Las N unidades de un escalón ("Lleva 3") se agregan como N líneas que comparten
  // este `tierGroupId`, y se muestran agrupadas en una sola fila no editable del
  // carrito (mismo patrón que curva/pack). El descuento del escalón ya viene
  // aplicado en `unit_price` (con `unit_price_original` para el tachado). Mock
  // hardcodeado en la ficha; el modelo real vivirá en product_volume_tiers.
  tierGroupId?: string;
  // Etiqueta legible del escalón ("Lleva 3 — 15% OFF"), para la fila del carrito.
  tierLabel?: string;
  // ── Outfit combo ────────────────────────────────────────────────────────────
  // Id del outfit del que proviene esta línea (para trazabilidad). Cuando el
  // outfit tiene combo_price, `unit_price`/`unit_price_cash` YA vienen con el
  // combo prorrateado por prenda (Σ = combo_price), y `unit_price_original` trae
  // el precio suelto para el tachado.
  outfit_id?: string;
  // ── Oferta antes de pagar (order bump) ──────────────────────────────────────
  // La línea la agrega el checkout (nunca vive en el carrito guardado) con el
  // precio especial ya en unit_price/unit_price_cash y el de lista en
  // unit_price_original. Queda afuera de cupones y promos por cantidad.
  order_bump?: boolean;
  // ── Combo de productos (ecommerce_combos) ───────────────────────────────────
  // NUNCA vive en el carrito guardado: es estado derivado (lib/cartCombos.ts). La
  // línea que entra en un combo se parte en tramos y cada tramo lleva esto, con su
  // precio final ya en unit_price / unit_price_cash.
  combo?: CartItemCombo;
}

/** Datos del combo en un tramo de línea (ver lib/cartCombos.ts). */
export interface CartItemCombo {
  /** uuid del combo (ecommerce_combos.id). */
  id: string;
  name: string;
  /** Grupo del combo que ocupa este tramo. */
  group: string;
  /** Unidades del tramo por juego: `s` = índice del juego dentro del combo. Σq = qty. */
  sets: { s: number; q: number }[];
  /** Precio unitario sobre el que se calculó el combo, por modo de pago. */
  base_card: number;
  base_cash: number;
  /** ¿El combo descuenta pagando con tarjeta / de contado? */
  card: boolean;
  cash: boolean;
  /** false = el combo no se combina con cupones. */
  coupons: boolean;
}
