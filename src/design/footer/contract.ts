export const layouts = ['Minimalista', 'Comercial', 'Editorial', 'Premium'] as const;
export type Layout = (typeof layouts)[number];
export const zones = [
  'Diseño y distribución',
  'Identidad de marca',
  'Barra de beneficios',
  'Imagen y contenido',
  'Columnas y enlaces',
  'Datos de contacto',
  'Redes sociales',
  'Locales y horarios',
  'Medios de pago',
  'Medios de envío',
  'Información legal',
  'Colores y apariencia',
  'Marca ProCurva',
];
export const icons = ['Envío', 'Tarjeta', 'Cambio', 'Local', 'Atención', 'Beneficio', 'Cuotas', 'Pago'];
export const inks = [
  'paper',
  'ink',
  'titles',
  'links',
  'icons',
  'lines',
  'band',
  'cream',
  'letter',
  'brand',
] as const;
export const blockNames = [
  'identity',
  'benefits',
  'campaign',
  'columns',
  'contact',
  'social',
  'shops',
  'payments',
  'shipping',
] as const;
type Block = (typeof blockNames)[number];
export type Item = { label: string; target: string; hidden?: boolean };
export type Column = { title: string; links: Item[]; hidden?: boolean };
export const screens = ['Ambos', 'Escritorio', 'Celular'] as const;
export type ZoneKey = (typeof blockNames)[number];
export const bounds = {
  opacity: [10, 100, 100],
  bottom: [0, 90, 0],
  bottomPhone: [0, 72, 0],
  inset: [0, 12, 4],
  columns: [1, 3, 2],
  x: [0, 100, 50],
  xPhone: [0, 100, 50],
  photoShare: [30, 65, 50],
  height: [140, 720, 330],
  heightPhone: [100, 600, 218],
  titleSize: [18, 76, 44],
  brandWidth: [30, 100, 100],
  brandWidthPhone: [30, 100, 100],
  sizePhone: [18, 160, 72],
  brandGap: [0, 90, 20],
  brandGapPhone: [0, 72, 14],
  logoHeight: [24, 360, 114],
  logoHeightPhone: [24, 180, 72],
  trackPhone: [-5, 40, 0],
  weightPhone: [300, 800, 400],
  socialSize: [18, 34, 23],
} as const;
export const choices = {
  benefitPhone: ['Grilla', 'Carrusel', 'Lista compacta'],
  style: ['Sólida', 'Contorno'],
  arrangement: ['Columnas', 'Centrados', 'Acordeones'],
  mobilePhoto: ['Arriba', 'Abajo', 'Oculta'],
  benefits: ['Personalizados', 'Automáticos'],
  fit: ['Cubrir', 'Contener'],
  position: ['Integrada', 'Antes', 'Después'],
  alignPhone: ['center', 'left', 'right'],
  textAlign: ['left', 'center', 'right'],
  titleFont: ['Heredar', 'Serif', 'Sans'],
} as const;
export function controls() {
  const out = {} as { -readonly [K in keyof typeof bounds]: number } & {
    -readonly [K in keyof typeof choices]: (typeof choices)[K][number];
  } & {
    screens: Partial<Record<ZoneKey, (typeof screens)[number]>>;
    alt: string;
    hours: string;
    map: string;
    separate: boolean;
    opened: string[];
    region: boolean;
  };
  for (const k of Object.keys(bounds) as (keyof typeof bounds)[]) out[k] = bounds[k][2];
  for (const k of Object.keys(choices) as (keyof typeof choices)[])
    Object.assign(out, { [k]: choices[k][0] });
  Object.assign(out, {
    screens: {},
    opened: [],
    region: false,
    alt: '',
    hours: '',
    map: '',
    separate: false,
  });
  return out;
}
export type FooterDesign = {
  ui: ReturnType<typeof controls>;
  version: 2;
  active: boolean;
  layout: Layout;
  blocks: Record<Block, boolean>;
  colors: Partial<Record<(typeof inks)[number], string>>;
  brand: string;
  description: string;
  logo: string;
  logoDark: string;
  address: string;
  payOnly?: string[];
  shipOnly?: string[];
  payExcluded?: string[];
  shipExcluded?: string[];
  logoMode: 'Texto' | 'Original' | 'Alternativo' | 'Monocromo';
  font: 'Heredar' | 'Serif' | 'Sans';
  align: 'center' | 'left' | 'right';
  size: number;
  weight: number;
  tracking: number;
  width: number;
  space: number;
  benefits: { hidden?: boolean; label: string; detail: string; icon: string; destination?: string }[];
  columns: Column[];
  socials: Item[];
  branchIds: string[];
  phone: string;
  email: string;
  whats: string;
  mode: 'Texto' | 'Iconos';
  delivery: 'Texto' | 'Iconos';
  excluded: string[];
  newsletter: boolean;
  caption: string;
  title: string;
  copy: string;
  placeholder: string;
  action: string;
  success: string;
  link: string;
  campaignTarget: string;
  photo: string;
  mobile: string;
  focus: number;
  focusMobile: number;
  side: 'Izquierda' | 'Derecha' | 'Sin imagen';
  light: boolean;
};
export function defaults(layout: Layout): FooterDesign {
  const mini = layout === 'Minimalista',
    premium = layout === 'Premium',
    business = layout === 'Comercial';
  return {
    version: 2,
    ui: { ...controls(), benefitPhone: 'Carrusel' },
    layout,
    active: true,
    blocks: {
      identity: true,
      benefits: business,
      campaign: premium || layout === 'Editorial',
      columns: true,
      contact: !mini,
      social: true,
      shops: false,
      payments: business,
      shipping: false,
    },
    colors: {},
    brand: '',
    description: '',
    logo: '',
    logoDark: '',
    address: '',
    logoMode: 'Texto',
    font: premium || layout === 'Editorial' ? 'Serif' : 'Heredar',
    align: mini || premium ? 'center' : 'left',
    size: premium ? 136 : mini ? 32 : 28,
    weight: business ? 600 : 400,
    tracking: mini ? 22 : 0,
    width: 1440,
    space: 42,
    benefits: [],
    columns: [
      {
        title: 'Tienda',
        links: [
          { label: 'Todos los productos', target: 'catalog' },
          { label: 'Categorías', target: 'categories' },
          { label: 'Conjuntos', target: 'outfits' },
          { label: 'Inicio', target: 'home' },
        ],
      },
      {
        title: 'Ayuda',
        links: [
          { label: 'Envíos', target: 'ship' },
          { label: 'Cambios y devoluciones', target: 'returns' },
          { label: 'Medios de pago', target: 'pay' },
          { label: 'Carrito', target: 'cart' },
        ],
      },
    ],
    socials: [
      { label: 'Instagram', target: 'instagram' },
      { label: 'TikTok', target: 'tiktok' },
      { label: 'Facebook', target: 'facebook' },
      { label: 'WhatsApp', target: 'whatsapp' },
    ],
    branchIds: [],
    phone: '',
    email: '',
    whats: '',
    mode: 'Texto',
    delivery: 'Texto',
    excluded: [],
    newsletter: false,
    caption: '',
    title: '',
    copy: '',
    placeholder: 'Tu correo electrónico',
    action: '',
    success: '',
    link: '/productos',
    campaignTarget: '',
    photo: '',
    mobile: '',
    focus: 50,
    focusMobile: 50,
    side: layout === 'Editorial' ? 'Izquierda' : 'Sin imagen',
    light: false,
  };
}
const object = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x);
export function safeLink(value: string) {
  if (!/^https:\/\/[^\s\\]+$/i.test(value) || value.length > 1800) return '';
  try {
    const u = new URL(value);
    return u.username || u.password || !u.hostname.includes('.') ? '' : u.href;
  } catch {
    return '';
  }
}
export function readFooter(raw: unknown): FooterDesign | undefined {
  if (
    !object(raw) ||
    raw.version !== 2 ||
    typeof raw.active !== 'boolean' ||
    !layouts.some((l) => l === raw.layout) ||
    !object(raw.blocks)
  )
    return;
  const blocks = raw.blocks;
  if (!blockNames.every((k) => typeof blocks[k] === 'boolean')) return;
  const out = defaults(raw.layout as Layout);
  const clean = (v: unknown, max = 160) => (typeof v === 'string' ? v.slice(0, max) : '');
  const strings = (xs: unknown, n: number) =>
    Array.isArray(xs)
      ? xs
          .slice(0, n)
          .map((x) => clean(x))
          .filter(Boolean)
      : [];
  const flag = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  const items = (xs: unknown, n: number) =>
    Array.isArray(xs)
      ? xs
          .filter(object)
          .slice(0, n)
          .map((x) => ({ label: clean(x.label), target: clean(x.target, 1800), hidden: x.hidden === true }))
      : [];
  if (!object(raw.ui) || !raw.ui.benefitPhone) out.ui.benefitPhone = 'Grilla';
  for (const k of ['active', 'newsletter', 'light'] as const) out[k] = flag(raw[k], out[k]);
  for (const k of blockNames) out.blocks[k] = flag(raw.blocks[k], out.blocks[k]);
  if (object(raw.colors))
    for (const k of inks) {
      const c = clean(raw.colors[k]);
      if (/^#[\da-f]{6}$/i.test(c)) out.colors[k] = c;
    }
  for (const k of [
    'brand',
    'description',
    'logo',
    'logoDark',
    'address',
    'phone',
    'email',
    'whats',
    'caption',
    'title',
    'copy',
    'placeholder',
    'action',
    'success',
    'link',
    'photo',
    'mobile',
  ] as const)
    if (typeof raw[k] === 'string')
      out[k] = clean(raw[k], ['logo', 'logoDark', 'photo', 'mobile', 'link'].includes(k) ? 1800 : 500);
  if (typeof raw.campaignTarget === 'string' && /^(category|menu|product|page):.+/.test(raw.campaignTarget))
    out.campaignTarget = clean(raw.campaignTarget, 1800);
  for (const [k, lo, hi] of [
    ['size', 18, 200],
    ['tracking', -5, 40],
    ['width', 720, 2000],
    ['space', 16, 96],
    ['weight', 300, 800],
    ['focus', 0, 100],
    ['focusMobile', 0, 100],
  ] as const) {
    const v = raw[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(hi, Math.max(lo, v));
  }
  const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
    list.find((x) => x === v) ?? fallback;
  if (object(raw.ui)) {
    const v = raw.ui;
    for (const k of Object.keys(bounds) as (keyof typeof bounds)[]) {
      const [lo, hi] = bounds[k],
        n = v[k];
      if (typeof n === 'number' && Number.isFinite(n)) out.ui[k] = Math.min(hi, Math.max(lo, Math.round(n)));
    }
    for (const k of Object.keys(choices) as (keyof typeof choices)[])
      if ((choices[k] as readonly unknown[]).includes(v[k])) Object.assign(out.ui, { [k]: v[k] });
    for (const k of blockNames)
      if (object(v.screens) && v.screens[k] !== undefined)
        out.ui.screens[k] = pick(v.screens[k], screens, 'Ambos');
    out.ui.region = v.region === true;
    out.ui.opened = strings(v.opened, 7).filter((k) => /^(col[0-4]|contact|shops)$/.test(k));
    out.ui.alt = clean(v.alt, 240);
    out.ui.hours = clean(v.hours, 240);
    out.ui.map = clean(v.map, 1800);
    out.ui.separate = v.separate === true;
  }
  out.logoMode = pick(raw.logoMode, ['Texto', 'Original', 'Alternativo', 'Monocromo'], out.logoMode);
  out.align = pick(raw.align, ['left', 'right', 'center'], out.align);
  out.side = pick(raw.side, ['Izquierda', 'Derecha', 'Sin imagen'], out.side);
  out.font = pick(raw.font, ['Serif', 'Sans', 'Heredar'], out.font);
  out.mode = pick(raw.mode, ['Texto', 'Iconos'], out.mode);
  out.delivery = pick(raw.delivery, ['Texto', 'Iconos'], out.delivery);
  out.branchIds = strings(raw.branchIds, 24);
  for (const k of ['payExcluded', 'shipExcluded', 'payOnly', 'shipOnly'] as const)
    if (Array.isArray(raw[k])) out[k] = raw[k].slice(0, 32).map((v) => clean(v));
  out.excluded = strings(raw.excluded, 32);
  if (Array.isArray(raw.socials)) out.socials = items(raw.socials, 10);
  if (Array.isArray(raw.columns))
    out.columns = raw.columns
      .filter(object)
      .slice(0, 5)
      .map((c) => ({ title: clean(c.title), hidden: c.hidden === true, links: items(c.links, 12) }));
  if (Array.isArray(raw.benefits))
    out.benefits = raw.benefits
      .filter(object)
      .slice(0, 8)
      .map((b) => ({
        hidden: b.hidden === true,
        label: clean(b.label),
        detail: clean(b.detail),
        destination: clean(b.destination, 1800),
        icon: pick(b.icon, icons, icons[0]),
      }));
  return out;
}

/** Intersección con los nombres vigentes del checkout, nunca crea proveedores. */
export function permitsMethod(d: FooterDesign, kind: 'pay' | 'ship', name: string) {
  const only = d[kind === 'pay' ? 'payOnly' : 'shipOnly'];
  const exclude = d[kind === 'pay' ? 'payExcluded' : 'shipExcluded'] ?? d.excluded;
  const norm = (s: string) => s.trim().toLowerCase();
  return (
    !!name.trim() &&
    (only ? only.some((v) => norm(v) === norm(name)) : !exclude.some((v) => norm(v) === norm(name)))
  );
}
