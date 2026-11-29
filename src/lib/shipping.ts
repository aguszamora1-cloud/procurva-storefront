import { supabase } from './supabase';

/** Identificador del ícono (lucide-react) con que se ilustra el método. */
export type ShippingIconName = 'truck' | 'store' | 'bike' | 'package';

/**
 * Naturaleza del método, para agrupar y rotular en el checkout sin adivinar por el id:
 * - 'local-pickup': retiro en el local del negocio (gratis, presencial, sin CP).
 * - 'home': envío a domicilio (el paquete viaja hasta el cliente).
 * - 'branch': retiro en sucursal de la transportadora (el paquete viaja hasta una sucursal).
 */
export type ShippingKind = 'local-pickup' | 'home' | 'branch';

/** Canal de la tienda donde se ofrece un método (espejo de `StoreChannel` en procurva2). */
export type StoreChannel = 'minorista' | 'mayorista';

/**
 * Canales en los que se ofrece el método. `undefined` = ambos (comportamiento
 * histórico: los métodos cargados antes de existir este campo no cambian).
 */
export function parseChannels(raw: unknown): StoreChannel[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw.filter((c): c is StoreChannel => c === 'minorista' || c === 'mayorista');
  // Vacío o los dos = sin restricción, mismo criterio con el que lo guarda el panel.
  return valid.length === 0 || valid.length === 2 ? undefined : valid;
}

/** ¿El método se ofrece en el canal dado? Sin `channels` definido → sí (ambos). */
export function methodAvailableForChannel(m: ShippingOption, channel: StoreChannel): boolean {
  if (!m.channels) return true;
  return m.channels.includes(channel);
}

/** Método de envío normalizado, derivado de companies.settings.shippingMethods. */
export interface ShippingOption {
  id: string;
  name: string;
  /** Canales donde se ofrece. undefined = ambos. */
  channels?: StoreChannel[];
  /** Naturaleza del método (agrupación y copy en el checkout). */
  kind: ShippingKind;
  /** true si el método necesita dirección (no es retiro en local). */
  requiresAddress: boolean;
  /** Dirección del local (sólo retiro en local). */
  pickupAddress?: string;
  /** Horarios de atención del local (sólo retiro en local; opcional). */
  openingHours?: string;
  /** "Listo para retirar" del local (sólo retiro en local; opcional). */
  readyTime?: string;
  /** Costo: 0 = gratis, >0 = fijo, null = a coordinar con la tienda. */
  cost: number | null;
  /** Tiempo estimado de entrega (opcional). */
  eta?: string;
  /** Ícono ilustrativo del método (clave de lucide-react). */
  icon: ShippingIconName;
  /** Descripción corta para mostrar bajo el nombre. */
  description: string;
  /** Cubre todo el país: disponible para cualquier CP (transportadoras nacionales). */
  coversAllPostalCodes: boolean;
  /** Rangos de CP cubiertos [desde, hasta]. Vacío = sin restricción (disponible para cualquier CP). */
  postalCodeRanges: [number, number][];
  /**
   * ¿Se puede pagar EN EFECTIVO con esta entrega? El efectivo se cobra en mano,
   * así que sólo tiene sentido cuando la entrega es presencial del negocio
   * (retiro en el local, reparto propio). Si el paquete lo despacha una
   * transportadora nadie está ahí para cobrarlo. Lo configura el panel del ERP
   * por método (`allowsCash`); ver `parseAllowsCash` para el default.
   */
  allowsCash: boolean;
  /**
   * ¿Queda AFUERA de la promo "envío gratis a partir de $X"? Lo decide el panel
   * por método (Configuración → Envíos): un cadete de zona se regala sin drama,
   * pero un despacho nacional de $18.000 se come la ganancia del pedido entero.
   * Ausente (todos los métodos cargados antes de la feature) = participa: como
   * el umbral arranca apagado, prenderlo tiene que alcanzar a los envíos que el
   * comercio ya tenía cargados sin obligarlo a reeditarlos uno por uno.
   */
  excludeFromFreeShipping: boolean;
  /**
   * Transportadora que cotiza EN VIVO el costo de esta opción. Hoy sólo Correo
   * Argentino vía MiCorreo, prendido por defecto (el comercio lo apaga con
   * `liveRates: false`): la tienda reemplaza `cost`/`eta` por la tarifa real
   * para el CP y el carrito del cliente (ver `lib/micorreo.ts`). Ausente = el
   * costo es el que cargó el comercio, como siempre. Si la cotización falla, el
   * `cost` configurado queda de respaldo.
   */
  liveCarrier?: LiveCarrier;
  /**
   * El comercio la marcó como "Más elegido" en el panel (`featured`). En una
   * transportadora se elige en cuál de las dos modalidades (`featuredModality`,
   * ausente = domicilio).
   */
  featured: boolean;
  /**
   * El paquete lo despacha una EMPRESA DE TRANSPORTE (Correo Argentino, Andreani,
   * Vía Cargo, OCA…: `type === 'empresa'` en el panel, o un Correo cargado como
   * método simple). El negocio no maneja la hora en que llega, así que el checkout
   * no pide "horario para recibir": prometerlo era prometer algo que la empresa
   * no cumple. Cadete propio y retiro en el local quedan en false.
   */
  carrier: boolean;
}

/** Transportadoras con cotización en vivo soportadas. */
export type LiveCarrier = 'correo-argentino';

/**
 * ¿Es un método de Correo Argentino? Por la empresa elegida en el panel o, en los
 * métodos cargados antes de que existiera ese campo (casi todos), por el nombre.
 */
export function isCorreoArgentinoMethod(m: any): boolean {
  if (m?.companyName === 'correo-argentino') return true;
  return /correo\s*argentino|micorreo/i.test(String(m?.name ?? ''));
}

/**
 * ¿El método cotiza en vivo? Todo envío de Correo Argentino cotiza con la tarifa
 * real POR DEFECTO: los precios fijos existían porque no había integración. El
 * comercio lo apaga con `liveRates === false` (ej. para bonificar el envío).
 * Si la tienda no tiene MiCorreo conectado, la cotización falla y queda el
 * precio fijo de respaldo (ver `isCorreoLiveDisabled` en lib/micorreo.ts).
 */
function liveCarrierFor(m: any): LiveCarrier | undefined {
  const isPickup = m?.isPickup === true || m?.type === 'retiro';
  if (isPickup) return undefined;
  return isCorreoArgentinoMethod(m) && m.liveRates !== false ? 'correo-argentino' : undefined;
}

/**
 * Lee el flag `allowsCash` del método crudo. Si el negocio nunca lo tocó (todos
 * los métodos cargados antes de la feature) lo DERIVAMOS en vez de asumir que sí:
 * el retiro en local y la logística propia cobran en mano, las transportadoras y
 * cualquier método de cobertura nacional no. Así una tienda de Rosario deja de
 * ofrecerle "Efectivo" a un pedido que sale por Correo a Entre Ríos sin tener que
 * configurar nada, y el que quiera lo destilda igual desde el panel.
 */
export function parseAllowsCash(m: any, isPickup: boolean): boolean {
  if (typeof m.allowsCash === 'boolean') return m.allowsCash;
  if (isPickup) return true;
  return !(m.type === 'empresa' || m.coversAllPostalCodes === true);
}

/**
 * Estado de la promo "envío gratis a partir de $X" para un carrito dado.
 * Se calcula una sola vez y lo consumen el carrito, el checkout y la ficha de
 * producto: el número que promete la tienda y el que termina cobrando el
 * checkout salen del mismo lugar.
 */
export interface FreeShippingStatus {
  /** El comercio configuró un umbral (> 0). En false, el resto no aplica. */
  active: boolean;
  /** Monto a partir del cual el envío es gratis (0 = apagado). */
  threshold: number;
  /** El subtotal de mercadería ya llegó al umbral. */
  reached: boolean;
  /** Cuánto falta para llegar. 0 si ya llegó o si está apagada. */
  missing: number;
}

/**
 * Evalúa la promo contra el SUBTOTAL DE MERCADERÍA: el mismo número que la
 * tienda muestra como "Subtotal" (con promos por cantidad ya aplicadas, sin
 * envío, sin packaging y SIN restarle el cupón).
 *
 * Que el cupón no cuente es deliberado: el carrito no calcula el descuento (se
 * resuelve recién en el checkout y depende del medio de pago), así que medir el
 * umbral post-cupón haría que el carrito prometa envío gratis y el checkout se
 * lo cobre. La promesa se hace sobre el número que el cliente tiene a la vista.
 *
 * `allProductsFree`: todos los productos del pedido tienen "Envío gratis"
 * marcado en la ficha (ver useFreeShippingProducts). Cuenta como promo ya
 * alcanzada, así pasa por el mismo camino que bonifica el umbral.
 */
export function evalFreeShipping(threshold: number, goodsSubtotal: number, allProductsFree = false): FreeShippingStatus {
  const min = Math.max(0, Math.round(threshold || 0));
  if (allProductsFree) return { active: true, threshold: min, reached: true, missing: 0 };
  if (min <= 0) return { active: false, threshold: 0, reached: false, missing: 0 };
  const reached = goodsSubtotal >= min;
  return { active: true, threshold: min, reached, missing: reached ? 0 : min - goodsSubtotal };
}

/**
 * Costo final del método para este cliente: el que configuró el comercio, o 0
 * si la promo ya está alcanzada y el método participa.
 *
 * Bonificamos SÓLO envíos con precio conocido y mayor a cero: el retiro en el
 * local ya es gratis, y "a coordinar" (null) tiene que seguir siendo null —
 * poner 0 ahí sería prometer gratis un envío cuyo costo todavía no conoce ni el
 * comercio. Todo lo que muestra o cobra un envío pasa por acá.
 */
export function effectiveShippingCost(o: ShippingOption, promo: FreeShippingStatus): number | null {
  if (!promo.active || !promo.reached) return o.cost;
  if (o.excludeFromFreeShipping) return o.cost;
  // La promo es sobre el ENVÍO. Un punto de retiro con costo (raro, pero
  // existe) no es un envío y no se bonifica.
  if (!o.requiresAddress) return o.cost;
  if (typeof o.cost !== 'number' || o.cost <= 0) return o.cost;
  return 0;
}

/** ¿El método está bonificado por la promo (para tachar el precio de lista)? */
export function isFreeByPromo(o: ShippingOption, promo: FreeShippingStatus): boolean {
  return effectiveShippingCost(o, promo) === 0 && typeof o.cost === 'number' && o.cost > 0;
}

/**
 * Parsea el texto de cobertura CP cargado por el negocio ("1000-1499, 1601, 1700-1900")
 * a rangos numéricos. Acepta CPs de 3-4 dígitos. Tokens inválidos se ignoran.
 * El campo del panel es un textarea, así que separamos por comas, saltos de línea
 * y punto y coma indistintamente (muchos negocios cargan un CP por línea).
 */
export function parsePostalCodeRanges(raw: unknown): [number, number][] {
  if (typeof raw !== 'string') return [];
  return raw
    .split(/[\n\r;,]+/)
    .map((tok) => tok.trim())
    .filter(Boolean)
    .flatMap((tok): [number, number][] => {
      const range = tok.match(/(\d{3,4})\s*-\s*(\d{3,4})/);
      if (range) {
        const a = Number(range[1]);
        const b = Number(range[2]);
        return [[Math.min(a, b), Math.max(a, b)]];
      }
      const single = tok.match(/\d{3,4}/);
      if (single) {
        const n = Number(single[0]);
        return [[n, n]];
      }
      return [];
    });
}

/** Extrae el CP numérico de lo ingresado por el cliente (acepta CPA tipo "A4400XYZ" → 4400). */
export function normalizePostalCode(raw: string): number | null {
  const digits = (raw.match(/\d+/g) || []).join('');
  if (!digits) return null;
  const n = Number(digits.slice(0, 4)); // CPA: la zona son los primeros 4 dígitos
  return isNaN(n) ? null : n;
}

/**
 * ¿El método está disponible para el CP dado?
 * Retiro en local y métodos sin restricción → siempre disponibles (compat. hacia atrás).
 */
export function methodCoversPostalCode(m: ShippingOption, cp: number | null): boolean {
  if (!m.requiresAddress) return true; // retiro en local: siempre
  if (m.coversAllPostalCodes) return true; // cubre todo el país
  if (m.postalCodeRanges.length === 0) return true; // sin restricción configurada
  if (cp == null) return false;
  return m.postalCodeRanges.some(([a, b]) => cp >= a && cp <= b);
}

/**
 * ¿El CP cae dentro de una zona de REPARTO PROPIO? = existe un método a domicilio
 * con cobertura restringida (no nacional, no retiro) cuyos rangos incluyen el CP.
 * Ej.: "Cadete / Logística Propia" cubriendo los CP de Rosario.
 */
export function hasOwnZoneCoverage(options: ShippingOption[], cp: number | null): boolean {
  if (cp == null) return false;
  return options.some(
    (o) =>
      o.requiresAddress &&
      !o.coversAllPostalCodes &&
      o.postalCodeRanges.length > 0 &&
      o.postalCodeRanges.some(([a, b]) => cp >= a && cp <= b),
  );
}

/**
 * ¿Mostrar este método para el CP dado? Igual que methodCoversPostalCode, pero si
 * el CP está en una zona de reparto propio (`ownZone`) OCULTA las transportadoras
 * nacionales (las que cubren todo el país): si el negocio llega con su propio cadete
 * a esa zona, no ofrece Correo Argentino / Vía Cargo ahí. El retiro en local y el
 * propio cadete no se tocan.
 */
export function methodAvailableForPostalCode(
  m: ShippingOption,
  cp: number | null,
  ownZone: boolean,
): boolean {
  if (!methodCoversPostalCode(m, cp)) return false;
  // En zona propia ocultamos cualquier envío de cobertura NO zonal (nacional): el
  // que cubre todo el país o el que no tiene rangos configurados. El cadete (con
  // rangos que incluyen el CP) y el retiro en local no se tocan.
  const coversEverywhere = m.coversAllPostalCodes || m.postalCodeRanges.length === 0;
  if (ownZone && m.requiresAddress && coversEverywhere) return false;
  return true;
}

function iconFor(isPickup: boolean, type: unknown): ShippingIconName {
  if (isPickup) return 'store'; // retiro en local
  if (type === 'cadete') return 'bike'; // logística propia
  return 'package';
}

function descriptionFor(isPickup: boolean, allowedCities: unknown): string {
  if (isPickup) return 'Retirá sin esperas en nuestro local';
  const cities = Array.isArray(allowedCities) ? allowedCities.filter(Boolean) : [];
  if (cities.length > 0) return cities.join(', ');
  return 'Envío a todo el país';
}

/** Tiempo estimado declarado por el negocio; para retiro cae a "Disponible hoy". */
function etaFor(m: any, isPickup: boolean): string | undefined {
  const rawEta = m.estimatedTime ?? m.eta ?? m.delivery_time ?? m.deliveryTime;
  if (typeof rawEta === 'string' && rawEta.trim()) return rawEta.trim();
  return isPickup ? 'Disponible hoy' : undefined;
}

/** Lee un costo de variante; si no está definido hereda del costo base. Devuelve null = a coordinar. */
function variantCost(variant: unknown, fallback: unknown): number | null {
  const v = variant !== undefined ? variant : fallback;
  return typeof v === 'number' ? v : null;
}

/** Clave "espejo" del precio mayorista para cada costo del método. */
const WHOLESALE_KEY = {
  cost: 'wholesaleCost',
  branchCost: 'wholesaleBranchCost',
  homeDeliveryCost: 'wholesaleHomeDeliveryCost',
} as const;

/**
 * Costo del método para el canal en el que está parado el cliente. En la tienda
 * mayorista, si el negocio cargó un precio propio manda ése; si no, hereda el
 * minorista — que es lo que hacían TODOS los métodos antes de que el panel
 * pudiera diferenciarlos, así que ninguna tienda cambia de precio sola.
 *
 * Se resuelve acá, al parsear, y no en cada lugar que muestra un precio: el
 * `cost` que sale de este módulo ya es el que va a pagar este cliente. Un
 * override que hubiera que acordarse de aplicar en el calculador, en el listado
 * del checkout Y en el total es la receta del flete que se cobra distinto del
 * que se mostró.
 */
function costFor(m: any, key: keyof typeof WHOLESALE_KEY, channel: StoreChannel | undefined): unknown {
  if (channel === 'mayorista') {
    const ws = m[WHOLESALE_KEY[key]];
    if (typeof ws === 'number') return ws;
  }
  return m[key];
}

/** Mapea un método crudo (JSONB) a ShippingOption, leyendo costo/tiempo de forma defensiva. */
export function toShippingOption(m: any, channel?: StoreChannel): ShippingOption {
  const isPickup = m.isPickup === true || m.type === 'retiro';
  const rawCost = costFor(m, 'cost', channel) ?? m.price ?? m.shipping_cost;
  const cost = isPickup
    ? typeof rawCost === 'number' ? rawCost : 0
    : typeof rawCost === 'number' ? rawCost : null;
  // Para retiro en local: "listo para retirar" (readyTime) con fallback a estimatedTime
  // por compatibilidad con métodos cargados antes de existir el campo.
  const readyTime = isPickup
    ? (typeof m.readyTime === 'string' && m.readyTime.trim() ? m.readyTime.trim() : etaFor(m, true))
    : undefined;
  return {
    id: String(m.id ?? m.name),
    name: String(m.name ?? 'Envío'),
    channels: parseChannels(m.channels),
    kind: isPickup ? 'local-pickup' : 'home',
    requiresAddress: !isPickup,
    pickupAddress: typeof m.pickupAddress === 'string' && m.pickupAddress.trim() ? m.pickupAddress.trim() : undefined,
    openingHours: isPickup && typeof m.openingHours === 'string' && m.openingHours.trim() ? m.openingHours.trim() : undefined,
    readyTime,
    cost,
    eta: etaFor(m, isPickup),
    icon: iconFor(isPickup, m.type),
    description: descriptionFor(isPickup, m.allowedCities),
    coversAllPostalCodes: m.coversAllPostalCodes === true,
    postalCodeRanges: parsePostalCodeRanges(m.postalCodes),
    allowsCash: parseAllowsCash(m, isPickup),
    excludeFromFreeShipping: m.excludeFromFreeShipping === true,
    featured: m.featured === true,
    // Empresa de transporte sin expandir (llega acá si expandMethod no aplicó) o un
    // Correo cargado como método simple: el horario de entrega no lo maneja el negocio.
    carrier: !isPickup && (m.type === 'empresa' || !!liveCarrierFor(m)),
    // Un "Correo Argentino" cargado como método simple (no tipo empresa) también
    // cotiza en vivo: a domicilio, que es la opción única que muestra.
    ...(liveCarrierFor(m) ? { liveCarrier: 'correo-argentino' as const } : {}),
  };
}

/**
 * Expande un método crudo a una o dos ShippingOption.
 * Empresa de transporte (Correo Argentino, Andreani, Vía Cargo, OCA…) → dos
 * modalidades seleccionables con precio independiente: envío a domicilio y retiro
 * en sucursal. El resto de los métodos devuelve una sola opción.
 */
export function expandMethod(m: any, channel?: StoreChannel): ShippingOption[] {
  const isPickup = m.isPickup === true || m.type === 'retiro';
  if (!isPickup && m.type === 'empresa') {
    const baseId = String(m.id ?? m.name);
    const baseName = String(m.name ?? 'Envío');
    const eta = etaFor(m, false);
    const coversAllPostalCodes = m.coversAllPostalCodes === true;
    const postalCodeRanges = parsePostalCodeRanges(m.postalCodes);
    const channels = parseChannels(m.channels);
    // Las dos modalidades (domicilio / sucursal) heredan el mismo criterio de
    // efectivo: es el mismo despacho, sólo cambia dónde termina el paquete.
    const allowsCash = parseAllowsCash(m, false);
    // Si el comercio dejó a la transportadora afuera del envío gratis, las dos
    // modalidades quedan afuera. Si participa, puede acotarlo a una sola
    // (`freeShippingModality`): típico, gratis el retiro en sucursal y a
    // domicilio se cobra. Ausente o cualquier otro valor = las dos (histórico).
    const excluded = m.excludeFromFreeShipping === true;
    const freeIn = m.freeShippingModality === 'home' || m.freeShippingModality === 'branch' ? m.freeShippingModality : 'both';
    const excludeHome = excluded || freeIn === 'branch';
    const excludeBranch = excluded || freeIn === 'home';
    // Cotización en vivo: aplica a las dos modalidades (MiCorreo cotiza domicilio
    // y sucursal por separado). La clave sólo se agrega cuando corresponde, así
    // las opciones de siempre quedan idénticas.
    const liveCarrier = liveCarrierFor(m);
    const live = liveCarrier ? { liveCarrier } : {};
    const featuredIn = m.featured === true ? (m.featuredModality ?? 'home') : null;
    return [
      {
        id: `${baseId}:domicilio`,
        name: `${baseName} (Envío a domicilio)`,
        channels,
        kind: 'home',
        requiresAddress: true,
        cost: variantCost(costFor(m, 'homeDeliveryCost', channel), costFor(m, 'cost', channel)),
        eta,
        icon: 'truck',
        description: '',
        coversAllPostalCodes,
        postalCodeRanges,
        allowsCash,
        excludeFromFreeShipping: excludeHome,
        featured: featuredIn === 'home' || featuredIn === 'both',
        carrier: true,
        ...live,
      },
      {
        id: `${baseId}:sucursal`,
        name: `${baseName} (Retiro en sucursal)`,
        channels,
        kind: 'branch',
        requiresAddress: true,
        cost: variantCost(costFor(m, 'branchCost', channel), costFor(m, 'cost', channel)),
        eta,
        icon: 'store',
        description: '',
        coversAllPostalCodes,
        postalCodeRanges,
        allowsCash,
        excludeFromFreeShipping: excludeBranch,
        featured: featuredIn === 'branch' || featuredIn === 'both',
        carrier: true,
        ...live,
      },
    ];
  }
  return [toShippingOption(m, channel)];
}

/**
 * Trae los métodos de envío activos del negocio vía la RPC anon-segura
 * `get_catalog_shipping_methods` (lee companies.settings.shippingMethods sanitizado).
 * Lanza si la RPC falla; el caller decide cómo mostrar el error.
 */
export async function fetchShippingOptions(
  companyId: string,
  channel?: StoreChannel,
): Promise<ShippingOption[]> {
  const { data, error } = await supabase.rpc('get_catalog_shipping_methods', {
    p_company_id: companyId,
  });
  if (error) throw error;
  const raw = Array.isArray(data) ? data : [];
  // La lista es única para las dos tiendas, así que la acotamos al canal: sin
  // esto el calculador puede prometer un método que después el checkout esconde.
  return raw
    .filter((m: any) => m && m.isActive !== false)
    .flatMap((m: any) => expandMethod(m, channel))
    .filter((o) => (channel ? methodAvailableForChannel(o, channel) : true));
}

// Método por defecto si el negocio no configuró ninguno: SÓLO envío a domicilio.
// No incluimos "Retiro en local" como fallback: el retiro debe aparecer
// únicamente si el negocio lo configuró explícitamente y activo
// (isPickup: true). Mostrarlo por defecto hacía que llegaran pedidos como
// "Retiro" sin dirección en tiendas que no ofrecen retiro.
// `allowsCash: true` a propósito: este fallback es de tienda SIN configurar, donde
// el envío es "a coordinar" y todo se arregla por WhatsApp; no le sacamos el
// efectivo a nadie por no haber cargado los métodos.
// Lo usan el checkout y el pie (medios de pago, CLASSIC-FIX-01): los dos tienen
// que ver la misma lista de entregas para decir lo mismo sobre el efectivo.
export const FALLBACK_SHIPPING_OPTIONS: ShippingOption[] = [
  { id: 'envio', name: 'Envío a domicilio', kind: 'home', requiresAddress: true, cost: null, icon: 'truck', description: 'Envío a todo el país', coversAllPostalCodes: true, postalCodeRanges: [], allowsCash: true, excludeFromFreeShipping: false, featured: false, carrier: false },
];

/**
 * Entregas del canal tal como las ve el checkout: activas, acotadas al canal y,
 * si no queda ninguna, el método «a coordinar» de respaldo. Misma secuencia que
 * Checkout.tsx (carga + `channelMethods`).
 */
export async function fetchCheckoutShippingOptions(companyId: string, channel: StoreChannel): Promise<ShippingOption[]> {
  const list = await fetchShippingOptions(companyId, channel);
  return list.length > 0 ? list : FALLBACK_SHIPPING_OPTIONS;
}

/** Colores del badge de rapidez según el texto del tiempo estimado. */
export function etaBadgeColors(eta: string): { bg: string; color: string } {
  const t = eta.toLowerCase();
  const green = { bg: '#e8f5e9', color: '#2e7d32' };
  const blue = { bg: '#e3f2fd', color: '#1565c0' };
  const gray = { bg: '#f5f5f5', color: '#666' };
  if (t.includes('hoy') || /\b24\s?hs?\b/.test(t) || t.includes('24h')) return green;
  if (t.includes('48') || t.includes('2-3') || t.includes('2 a 3')) return blue;
  return gray;
}
