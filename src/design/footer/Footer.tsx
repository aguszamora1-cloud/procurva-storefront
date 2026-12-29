import {
  useState,
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import {
  ArrowRight,
  Instagram,
  Facebook,
  MessageCircle,
  Truck,
  Store,
  CreditCard,
  Wallet,
  CalendarDays,
  RotateCcw,
  Headphones,
  Tag,
  Music2,
  Globe,
} from 'lucide-react';
import type { StoreConfig, StorefrontLocation } from '@/lib/types';
import { productCategories, formatPrice } from '@/lib/utils';
import { catalogoTienda } from '@/lib/catalogoTienda';
import { usePoliticasDelPie } from '@/lib/legal/fuente';
import { footerPolicyLinks } from '@/lib/footerPolicies';
import { supabase } from '@/lib/supabase';
import {
  effectiveShippingCost,
  evalFreeShipping,
  fetchCheckoutShippingOptions,
  type ShippingOption,
} from '@/lib/shipping';
import { storeScopeValues } from '@/lib/storeScope';
import {
  DEFAULT_SHIPPING_PROMISE_TITLE,
  trustBadgeBacked,
  installmentsOffer,
  transferViaMercadoPago,
  storePayMethods,
  cashScope,
  footerPayments,
} from '@/lib/payMethods';
import { permitsMethod, safeLink, icons, blockNames, type FooterDesign, type Item } from './contract';
import mercadoPago from './mercado-pago.svg';
import './styles.css';
import { Group, Band } from './Blocks';
import mark from './isotipo.png';
import { instagramHref } from '@/lib/storeConfig';
import { getStoreCountry, currencyCode } from '@/lib/regional';
import { TrackingForm } from '@/components/header/TrackingForm';

function photo(value: string, company: string) {
  try {
    const url = new URL(value, location.origin);
    if (!value) return '';
    if (url.origin === location.origin && /^\/(fotos|plantillas|assets)\/[\w./-]+$/i.test(url.pathname))
      return url.href;
    const storage = new URL(import.meta.env.VITE_SUPABASE_URL);
    if (
      url.protocol === 'https:' &&
      url.origin === storage.origin &&
      url.pathname.startsWith('/storage/v1/object/public/') &&
      url.pathname.split('/').includes(company) &&
      !url.username &&
      !url.password
    )
      return url.href;
  } catch {
    return '';
  }
  return '';
}
function contrast(bg: string, color: string) {
  function light(hex: string) {
    if (!/^#[\da-f]{6}$/i.test(hex)) return 1;
    const v = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  const a = light(bg),
    b = light(color);
  return /^#[\da-f]{6}$/i.test(color) && (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5
    ? color
    : a > 0.179
      ? '#000000'
      : '#ffffff';
}
function linksFor(raw: string) {
  if (/^\+?[\d\s()-]{6,24}$/.test(raw)) return 'tel:' + raw.replace(/[^\d+]/g, '');
  if (/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(raw)) return 'mailto:' + raw;
  return safeLink(raw);
}
function wa(raw: string) {
  const digits = raw.replace(/\D/g, '');
  return /^\d{7,16}$/.test(digits) ? 'https://wa.me/' + digits : '';
}
function Campaign({
  d,
  c,
  inline,
  phone,
  href,
}: {
  phone: boolean;
  href: string;
  d: FooterDesign;
  c: StoreConfig;
  inline: boolean;
}) {
  const [broken, fail] = useState('');

  const image = photo(d.photo, c.companyId) || photo(d.mobile, c.companyId),
    mobile = photo(d.mobile, c.companyId);

  const hidden = phone && d.ui.mobilePhoto === 'Oculta';
  if (d.newsletter) return null;
  if (
    !d.caption &&
    !d.title &&
    !d.copy &&
    (!d.action || !href) &&
    (hidden || !image || broken === image + mobile || d.side === 'Sin imagen')
  )
    return null;
  return (
    <div data-footer-zone="3" className={'fv-campaign' + (inline ? ' fv-inline' : '')} data-side={d.side}>
      {!hidden && image && broken !== image + mobile && d.side !== 'Sin imagen' && (
        <picture>
          <source media="(max-width:700px)" srcSet={mobile || image} />
          <img
            alt={d.ui.alt}
            loading="lazy"
            width="820"
            height="520"
            src={image}
            onError={() => fail(image + mobile)}
          />
        </picture>
      )}
      {(d.title || d.copy || d.caption || (d.action && href)) && (
        <div className="fv-copy">
          {d.caption && <small>{d.caption}</small>}
          <div className="fv-title">{d.title}</div>
          {d.copy && <p>{d.copy}</p>}
          {href && d.action && (
            <a href={href} rel="noopener noreferrer">
              {d.action} <ArrowRight />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
export function Footer({
  config: c,
  d,
  catalogKey,
  categories,
  storeKey,
}: {
  config: StoreConfig;
  d: FooterDesign;
  catalogKey: string;
  storeKey: string;
  categories?: import('../visual').CategoryDraft[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [broken, fail] = useState('');
  const [branches, setBranches] = useState<StorefrontLocation[]>([]);
  const [options, setOptions] = useState<ShippingOption[]>([]);
  const { colors: p, ui: u } = d;
  const viewport = useMemo(() => window.matchMedia('(max-width:700px)'), []);
  const phone = useSyncExternalStore(
    useMemo(
      () => (change: () => void) => {
        viewport.addEventListener('change', change);
        return () => viewport.removeEventListener('change', change);
      },
      [viewport],
    ),
    () => viewport.matches,
  );
  const b = { ...d.blocks };
  for (const k of blockNames) if (u.screens[k] === (phone ? 'Escritorio' : 'Celular')) b[k] = false;
  const premium = d.layout === 'Premium',
    dark = premium && !d.light,
    mini = d.layout === 'Minimalista';
  const small = phone && u.separate;
  const atTop = premium && u.position === 'Antes';
  const below = premium && u.position === 'Después';
  const compact = mini && !(phone && u.arrangement === 'Acordeones');
  const auto = b.benefits && u.benefits === 'Automáticos' && !c.sections.trustBadges;
  const paper = p.paper || (dark ? '#281f1c' : c.colorBackground || '#fffdfa'),
    ink = contrast(paper, p.ink || (dark ? '#f5ecdb' : c.colorText));
  const band = p.band || '#58202b',
    cream = p.cream || '#ede4d6';
  const name = d.brand.trim() || c.name;
  const src = photo(
    d.logoMode === 'Original' ? c.logoUrl : (dark && d.logoDark) || d.logo || c.logoUrl,
    c.companyId,
  );
  const hasLogo = d.logoMode !== 'Texto' && src && broken !== src;
  const policies = usePoliticasDelPie(footerPolicyLinks(c));
  const [notice, setNotice] = useState<{ label: string; text: string }>();
  const [carrier, track] = useState('');
  const tracking = c.menuItems.find((x) => x.id === carrier && x.kind === 'tracking');
  const [outfits, enableOutfits] = useState(false);
  const [promos, updatePromos] = useState<Item[]>([]);
  useEffect(() => {
    const el = ref.current?.closest('footer');
    if (!el || !b.columns) return;
    const nav = el.querySelector('.ms-ft__g');
    const sync = () => {
      enableOutfits(c.sections.outfits && !!document.getElementById('outfits'));
      const next = Array.from(nav?.querySelectorAll<HTMLAnchorElement>('a[href^="/promo/"]') ?? []).map(
        (a) => ({ label: a.textContent || '', target: a.pathname }),
      );
      updatePromos((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    sync();
    const ob = new MutationObserver(sync);
    if (nav) ob.observe(nav, { childList: true, subtree: true });
    if (c.sections.outfits)
      ob.observe(document.querySelector('main') ?? document.body, { childList: true, subtree: true });
    return () => ob.disconnect();
  }, [c.companyId, c.sections.outfits, b.columns]);
  const [policy, show] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const current = policies.find((x) => x.key === policy);
  const data = useSyncExternalStore(
    useMemo(() => (cb: () => void) => catalogoTienda.subscribe(catalogKey, cb), [catalogKey]),
    () => catalogoTienda.getSnapshot(catalogKey),
  ).data;
  const available = useMemo(
    () => ({
      products: new Set(data?.map((x) => x.id)),
      categories: new Set(data?.flatMap(productCategories)),
    }),
    [data],
  );
  const destination = d.campaignTarget || d.link;
  const needsCategories =
    (b.columns &&
      d.columns.some((col) => col.links.some((x) => !x.hidden && x.target.startsWith('category:')))) ||
    (b.campaign && destination.startsWith('category:'));
  const [order, setOrder] = useState<{ visible: boolean; category_name: string }[]>();
  useEffect(() => {
    if (categories || !needsCategories) return;
    let live = true;
    void supabase
      .from('catalog_category_order')
      .select('category_name,visible')
      .eq('company_id', c.companyId)
      .in('store_key', storeScopeValues(storeKey, ''))
      .then(({ data, error }) => {
        if (live) setOrder(error ? undefined : (data ?? []));
      });
    return () => {
      live = false;
    };
  }, [c.companyId, storeKey, !!categories, needsCategories]);
  const rows = categories ?? order;
  const visibleCategory = (name: string) =>
    !!rows &&
    available.categories.has(name) &&
    !rows.some((row) => row.category_name === name && row.visible === false);
  const channel = c.storeType === 'wholesale' ? 'mayorista' : 'minorista';
  const methods = storePayMethods(c);
  const needShipping =
    auto ||
    b.shipping ||
    (b.payments && methods.includes('efectivo')) ||
    (b.benefits &&
      u.benefits === 'Personalizados' &&
      d.benefits.some(
        (item) =>
          !item.hidden &&
          /env[ií]o|retiro|efectivo|contra entrega|pago/i.test(item.label + ' ' + item.detail),
      ));
  useEffect(() => {
    let live = true;
    if (needShipping)
      void fetchCheckoutShippingOptions(c.companyId, channel)
        .then((rows) => {
          if (live) setOptions(rows);
        })
        .catch(() => {
          if (live) setOptions([]);
        });
    return () => {
      live = false;
    };
  }, [c.companyId, channel, needShipping]);
  const ids = d.branchIds.join(',');
  useEffect(() => {
    let live = true;
    if (b.shops && ids)
      void supabase
        .from('storefront_locations')
        .select('id,name,address_line,city,province,hours,phone,whatsapp,maps_url,location_type')
        .eq('company_id', c.companyId)
        .eq('is_active', true)
        .in('id', ids.split(','))
        .in('location_type', ['showroom', 'local', 'pickup'])
        .order('position')
        .then(({ data }) => {
          if (live) setBranches((data ?? []) as StorefrontLocation[]);
        });
    return () => {
      live = false;
    };
  }, [ids, c.companyId, b.shops]);
  const shops = branches.filter(
    (x) => d.branchIds.includes(x.id) && ['showroom', 'local', 'pickup'].includes(x.location_type),
  );
  const payments = b.payments
    ? footerPayments(methods, cashScope(options), c.paymentMethods).filter((x) => permitsMethod(d, 'pay', x))
    : [];
  const shipping = b.shipping ? options.filter((x) => permitsMethod(d, 'ship', x.name)) : [];
  const contact = [d.phone, d.email || c.contactEmail, wa(d.whats || c.whatsapp)].filter(
    (x) => x && linksFor(x),
  );
  const social: Record<string, string> = {
    instagram: instagramHref(c.instagramUrl),
    tiktok: c.tiktokUrl,
    facebook: c.facebookUrl,
    whatsapp: wa(d.whats || c.whatsapp),
  };
  const plain: Record<string, string> = {
    outfits: outfits ? '#outfits' : '',
    home: '/',
    catalog: '/productos',
    categories: [...available.categories].some(
      (name) => !rows?.some((row) => row.category_name === name && row.visible === false),
    )
      ? '/categorias'
      : '',
    cart: '/carrito',
    whatsapp: social.whatsapp,
    email: linksFor(d.email || c.contactEmail),
    shops: b.shops && shops.length ? '#fv-shops' : '',
    contact: b.contact && (contact.length || d.address || u.hours || safeLink(u.map)) ? '#fv-contact' : '',
  };
  function resolve(t: string) {
    if (promos.some((p) => p.target === t)) return t;
    if (t === 'shops' && shops.length && b.shops) return '#fv-shops';
    if (Object.hasOwn(plain, t)) return plain[t];
    if (t.startsWith('menu:')) {
      const x = c.menuItems.find((x) => x.id === t.slice(5));
      if (x?.kind === 'link')
        return /^\/(?:productos|categorias|carrito|(?:pagina|producto|categoria|promo|combo)\/[\w%~-]+)?$/.test(
          x.url,
        )
          ? x.url
          : safeLink(x.url);
    }
    if (t.startsWith('product:') && available.products.has(t.slice(8)))
      return '/producto/' + encodeURIComponent(t.slice(8));
    if (t.startsWith('category:') && visibleCategory(t.slice(9)))
      return '/categoria/' + encodeURIComponent(t.slice(9));
    const page = c.menuItems.find((x) => 'page:' + x.id === t);
    if (page?.kind === 'page' && /^[\w-]+$/.test(page.slug)) return '/pagina/' + page.slug;
    return safeLink(Object.hasOwn(social, t) ? social[t] : t);
  }
  function link(x: Item, i: number) {
    if (x.hidden || !x.label.trim()) return null;
    const tracker = c.menuItems.find((y) => 'menu:' + y.id === x.target);
    if (tracker?.kind === 'tracking' && tracker.carriers.some((a) => safeLink(a.url)))
      return (
        <button
          key={i}
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            track(tracker.id);
            dialog.current?.showModal();
          }}
        >
          {x.label}
        </button>
      );
    const pol = policies.find(
      (y) =>
        (({ ship: 'envios', returns: 'cambios', pay: 'pagos' }) as Record<string, string>)[x.target] ===
        y.key,
    );
    if (pol)
      return (
        <button
          data-footer-zone="10"
          key={i}
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            show(pol.key);
            dialog.current?.showModal();
          }}
        >
          {x.label}
        </button>
      );
    const href = resolve(x.target);
    return href ? (
      <a
        key={i}
        onClick={
          href.startsWith('#fv-')
            ? () => document.querySelector<HTMLButtonElement>(href + ' button[aria-expanded=false]')?.click()
            : undefined
        }
        href={href}
        rel="noopener noreferrer"
      >
        {x.label}
      </a>
    ) : null;
  }
  const networks = b.social
    ? d.socials
        .map(({ label, target, hidden }, i) => {
          const href = resolve(target);
          if (!label || hidden || !href || !safeLink(href)) return null;
          const Icon =
            target === 'instagram'
              ? Instagram
              : target === 'facebook'
                ? Facebook
                : target === 'whatsapp'
                  ? MessageCircle
                  : target === 'tiktok'
                    ? Music2
                    : Globe;
          return (
            <a
              key={i}
              rel="noopener noreferrer"
              href={href}
              data-footer-zone={target === 'whatsapp' ? 5 : 6}
              aria-label={label}
              title={label}
            >
              <Icon />
            </a>
          );
        })
        .filter(Boolean)
    : [];
  const socials = networks.length ? (
    <div className="fv-social" data-footer-zone="6">
      {networks}
    </div>
  ) : null;
  const brand = b.identity && (
    <div
      className="fv-brand"
      data-stroke={premium && !hasLogo && u.style === 'Contorno'}
      data-footer-zone="1"
    >
      <a href="/" aria-label={name}>
        {hasLogo ? (
          <img
            className={d.logoMode === 'Monocromo' ? 'fv-mono' : ''}
            width="400"
            height="120"
            src={src}
            alt={name}
            loading="lazy"
            onError={() => fail(src)}
          />
        ) : (
          name
        )}
      </a>
      {d.description && <p>{d.description}</p>}
    </div>
  );
  const automatic: FooterDesign['benefits'] = [];
  if (auto) {
    const list = footerPayments(methods, cashScope(options), c.paymentMethods).filter((x) =>
      permitsMethod(d, 'pay', x),
    );
    const offer = installmentsOffer(c);
    if (
      offer &&
      list.length &&
      methods.includes('tarjeta') &&
      !d.payOnly &&
      !(d.payExcluded ?? d.excluded).some((v) => v.trim())
    )
      automatic.push({
        label: offer.text ? 'Cuotas' : offer.count + ' cuotas',
        detail: offer.text || 'Con tarjeta',
        icon: 'Cuotas',
      });
    if (list.length) automatic.push({ label: 'Medios de pago', detail: list.join(' · '), icon: 'Pago' });
    const pickup = options.find((x) => !x.requiresAddress && permitsMethod(d, 'ship', x.name));
    if (pickup)
      automatic.push({
        label: pickup.cost === 0 ? 'Retiro sin cargo' : 'Retiro',
        detail: [pickup.name, pickup.readyTime].filter(Boolean).join(' · '),
        icon: 'Local',
      });
    const free = evalFreeShipping(c.freeShippingFrom, c.freeShippingFrom);
    const eligible = options.filter(
      (x) => x.cost !== 0 && effectiveShippingCost(x, free) === 0 && permitsMethod(d, 'ship', x.name),
    );
    if (free.active && eligible.length)
      automatic.push({
        label: 'Envío gratis desde ' + formatPrice(free.threshold),
        detail: eligible.map((x) => x.name).join(' · ') + ' · Según destino y forma de pago',
        icon: 'Envío',
      });
    else if (options.some((x) => x.requiresAddress && permitsMethod(d, 'ship', x.name)))
      automatic.push({
        label: 'Envíos según destino',
        detail: options
          .filter((x) => x.requiresAddress && permitsMethod(d, 'ship', x.name))
          .map((x) => x.name)
          .join(' · '),
        icon: 'Envío',
      });
    if (policies.some((x) => x.key === 'cambios'))
      automatic.push({ label: 'Cambios y devoluciones', detail: 'Ver condiciones', icon: 'Cambio' });
    if (!pickup && b.shops && shops.length)
      automatic.push({
        label: 'Locales',
        detail: shops.map((x) => x.name).join(' · '),
        icon: 'Local',
        destination: '#fv-shops',
      });
  }
  const facts = {
    methods,
    cash: cashScope(options),
    transferViaMp: transferViaMercadoPago(c),
    installments: !!installmentsOffer(c),
    shippingPromiseExplicit: c.shippingPromiseTitleExplicit === true,
    defaultShippingTitle: DEFAULT_SHIPPING_PROMISE_TITLE,
  };
  function backed(item: FooterDesign['benefits'][number]) {
    if (!item.label.trim() || item.hidden) return false;
    if (u.benefits === 'Automáticos') return true;
    const text = item.label + ' ' + item.detail;
    if (
      /gratis|gratuit|sin (?:cargo|inter[eé]s)|%|\$|descuento|promoci[oó]n|oferta|\d+\s*(?:cuotas?|horas?|d[ií]as?)/i.test(
        text,
      )
    )
      return false;
    if (
      /env[ií]os?/i.test(text) &&
      !options.some((x) => x.requiresAddress && permitsMethod(d, 'ship', x.name))
    )
      return false;
    if (/retiro/i.test(text) && !options.some((x) => !x.requiresAddress && permitsMethod(d, 'ship', x.name)))
      return false;
    if (/cambios?|devoluci/i.test(text) && !policies.some((x) => x.key === 'cambios')) return false;
    if (/pagos?/i.test(text) && !footerPayments(methods, facts.cash, c.paymentMethods).length) return false;
    if (
      /\b(visa|amex|mastercard|naranja|gocuotas)\b/i.test(text) &&
      !footerPayments(methods, facts.cash, c.paymentMethods).some((v) =>
        text.toLowerCase().includes(v.toLowerCase()),
      )
    )
      return false;
    return trustBadgeBacked(text, facts) === true;
  }
  const benefits =
    b.benefits &&
    (u.benefits === 'Automáticos' ? automatic : d.benefits)
      .filter(backed)
      .map(({ label, detail, icon, destination }, i) => {
        const Icon =
          [Truck, CreditCard, RotateCcw, Store, Headphones, Tag, CalendarDays, Wallet][icons.indexOf(icon)] ??
          Tag;
        const info = policies.find(
          (x) =>
            x.key ===
            (
              {
                Envío: 'envios',
                Tarjeta: 'pagos',
                Pago: 'pagos',
                Cuotas: 'pagos',
                Cambio: 'cambios',
              } as Record<string, string>
            )[icon],
        );
        return (
          <div key={i}>
            <Icon />
            <div>
              {destination && (safeLink(destination) || destination === '#fv-shops') ? (
                <a href={destination} rel="noopener noreferrer">
                  {label}
                </a>
              ) : info || detail ? (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => {
                    setNotice({ label, text: [detail, info?.text].filter(Boolean).join('\n\n') });
                    dialog.current?.showModal();
                  }}
                >
                  {label}
                </button>
              ) : (
                label
              )}
              {detail && <span>{detail}</span>}
            </div>
          </div>
        );
      });
  const cols = d.columns.map((col, i) =>
    i !== 0
      ? col
      : {
          ...col,
          links: [
            ...col.links,
            ...promos.filter((p) => !d.columns.some((x) => x.links.some((l) => l.target === p.target))),
          ],
        },
  );
  const flat =
    compact && phone
      ? cols
          .filter((x) => !x.hidden)
          .flatMap((col) => col.links)
          .map(link)
          .filter(Boolean)
      : [];
  const columns =
    b.columns &&
    (compact && phone
      ? flat.length > 0 && (
          <div className="fv-links" data-footer-zone="4">
            {flat}
          </div>
        )
      : cols.map((col, i) => {
          const links = col.links.map(link).filter(Boolean);
          if (col.hidden || !links.length) return null;
          return (
            <div key={i} data-footer-zone="4">
              {compact ? (
                links
              ) : (
                <Group start={u.opened.includes('col' + i)} title={col.title || 'Enlaces'}>
                  {links}
                </Group>
              )}
            </div>
          );
        }));
  const visual: CSSProperties = {
    '--paper': paper,
    '--ink': ink,
    '--heads': contrast(paper, p.titles || ink),
    '--links': contrast(paper, p.links || ink),
    '--icons': contrast(paper, p.icons || ink),
    '--line': p.lines || 'color-mix(in srgb, currentColor 18%, transparent)',
    '--band': band,
    '--band-ink': contrast(band, '#ffffff'),
    '--cream': cream,
    '--letter': contrast(cream, p.letter || '#261d18'),
    '--face':
      d.font === 'Serif'
        ? 'Bodoni MT, Didot, Georgia, serif'
        : d.font === 'Sans'
          ? 'Arial, sans-serif'
          : 'var(--font-heading,inherit)',
    '--inset': u.inset + '%',
    '--cols': u.columns,
    '--soc': u.socialSize + 'px',
    '--cover': u.fit === 'Cubrir' ? 'cover' : 'contain',
    '--share': u.photoShare + '%',
    '--position-x': (phone ? u.xPhone : u.x) + '%',
    '--position-y': (phone ? d.focusMobile : d.focus) + '%',
    '--pic-h': (phone ? u.heightPhone : u.height) + 'px',
    '--title-size': u.titleSize + 'px',
    '--title-font':
      u.titleFont === 'Heredar'
        ? 'var(--face)'
        : u.titleFont === 'Serif'
          ? 'Georgia,serif'
          : 'Arial,sans-serif',
    '--copy-align': u.textAlign,
    '--mark-color': premium && p.brand ? contrast(paper, p.brand) : contrast(paper, p.titles || ink),
    '--mark-opacity': premium ? u.opacity / 100 : 1,
    '--mark-bottom': (small ? u.bottomPhone : u.bottom) + 'px',
    '--brand-width': (small ? u.brandWidthPhone : u.brandWidth) + '%',
    '--brand-gap': (small ? u.brandGapPhone : u.brandGap) + 'px',
    '--logo-h': (small ? u.logoHeightPhone : u.logoHeight) + 'px',
    '--align': small ? u.alignPhone : d.align,
    '--weight': small ? u.weightPhone : d.weight,
    '--size': d.size + 'px',
    '--tracking': (small ? u.trackPhone : d.tracking) / 100 + 'em',
    '--width': d.width + 'px',
    '--space': d.space + 'px',
    '--focus': d.focus + '%',
    '--mobile': d.focusMobile + '%',
  } as CSSProperties;
  useLayoutEffect(() => {
    const el = ref.current?.closest('footer');
    if (!el) return;
    el.dataset.enhanced = 'footer-v2';
    el.style.setProperty('--fv-paper', paper);
    el.style.setProperty('--fv-ink', ink);
    return () => {
      delete el.dataset.enhanced;
      el.style.removeProperty('--fv-paper');
      el.style.removeProperty('--fv-ink');
    };
  }, [paper, ink]);
  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('.fv-brand a');
    if (!el || hasLogo) return;
    const fit = () => {
      const base = small ? u.sizePhone : premium ? Math.min(360, d.size * 2.65) : d.size;
      el.style.whiteSpace = 'nowrap';
      el.style.fontSize = base + 'px';
      if (el.clientWidth && el.scrollWidth > el.clientWidth)
        el.style.fontSize = Math.max(18, ((base * el.clientWidth) / el.scrollWidth) * 0.984) + 'px';
      if (premium && !phone) el.style.fontSize = Math.max(18, parseFloat(el.style.fontSize) * 0.8) + 'px';
      // Nunca conservar nowrap entre dos anchos mientras llega el próximo cuadro.
      el.style.whiteSpace = 'normal';
    };
    let raf = 0;
    let last = -1;
    const ob = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width === last) return;
      last = entry.contentRect.width;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fit);
    });
    ob.observe(el);
    fit();
    document.fonts.addEventListener('loadingdone', fit);
    return () => {
      ob.disconnect();
      cancelAnimationFrame(raf);
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [
    small,
    u.sizePhone,
    name,
    hasLogo,
    d.size,
    d.font,
    d.weight,
    d.tracking,
    b.identity,
    premium,
    phone,
    u.trackPhone,
    u.weightPhone,
  ]);
  const letter = b.campaign ? (
    <Campaign
      d={d}
      c={c}
      inline={premium && !atTop && !below}
      phone={phone}
      href={destination === '/productos' ? destination : resolve(destination)}
    />
  ) : null;
  return (
    <div
      ref={ref}
      style={visual}
      className="fv"
      data-layout={d.layout}
      data-cols={u.columns}
      data-phone={u.arrangement}
      data-mobile-photo={u.mobilePhoto}
      data-align={small ? u.alignPhone : d.align}
      data-footer-zone="0"
    >
      {benefits && benefits.length > 0 && <Band phone={phone} mode={u.benefitPhone} items={benefits} />}
      {(!premium || atTop) && letter}
      <div className="fv-body">
        <div className="fv-grid">
          {(!mini || brand) && (
            <div className="fv-first">
              {premium ? !atTop && !below && letter : brand}
              {!mini && socials}
            </div>
          )}
          {columns}
          {b.contact && !!(contact.length || d.address || u.hours || safeLink(u.map)) && (
            <div data-footer-zone="5" id="fv-contact">
              <Group start={u.opened.includes('contact')} title="Contacto">
                {d.address && <p>{d.address}</p>}
                {u.hours && <p>{u.hours}</p>}
                {safeLink(u.map) && (
                  <a href={safeLink(u.map)} rel="noopener noreferrer">
                    Cómo llegar
                  </a>
                )}
                {contact.map((x, i) => (
                  <a key={i} href={linksFor(x)} rel="noopener noreferrer">
                    {x.startsWith('https://wa.me/') ? 'WhatsApp' : x}
                  </a>
                ))}
              </Group>
            </div>
          )}
          {b.shops && shops.length > 0 && (
            <div data-footer-zone="7" id="fv-shops">
              <Group start={u.opened.includes('shops')} title="Locales">
                {shops.map((x) => (
                  <div className="fv-shop" key={x.id}>
                    <b>{x.name}</b>
                    <p>{[x.address_line, x.city, x.province].filter(Boolean).join(', ')}</p>
                    {x.hours?.ranges?.map((r, i) => (
                      <p key={i}>
                        {['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][r.day]} {r.open} – {r.close}
                      </p>
                    ))}
                    {x.hours?.note && <p>{x.hours.note}</p>}
                    {x.phone && linksFor(x.phone) && <a href={linksFor(x.phone)}>{x.phone}</a>}
                    {x.whatsapp && wa(x.whatsapp) && <a href={wa(x.whatsapp)}>WhatsApp</a>}
                    {x.maps_url && safeLink(x.maps_url) && (
                      <a href={safeLink(x.maps_url)} rel="noopener noreferrer">
                        Cómo llegar
                      </a>
                    )}
                  </div>
                ))}
              </Group>
            </div>
          )}
        </div>
        {mini && socials}
        {premium && brand}
        {(payments.length > 0 || shipping.length > 0) && (
          <div className="fv-methods">
            {payments.length > 0 && (
              <div data-footer-zone="8">
                {payments.map((x) => (
                  <span key={x}>
                    {d.mode === 'Iconos' && x === 'Mercado Pago' ? (
                      <img
                        className="fv-mp"
                        src={mercadoPago}
                        width="84"
                        height="34"
                        alt={x}
                        loading="lazy"
                      />
                    ) : (
                      <>
                        {d.mode === 'Iconos' && <CreditCard />}
                        {x}
                      </>
                    )}
                  </span>
                ))}
              </div>
            )}
            {shipping.length > 0 && (
              <div data-footer-zone="9">
                {shipping.map((x) => (
                  <span key={x.id}>
                    {d.delivery === 'Iconos' && <Truck />}
                    {x.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {below && letter}
      <div className="fv-return">
        <span className="fv-rights">
          © {new Date().getFullYear()} {c.name}
          {u.region && (
            <small>
              {' '}
              · {getStoreCountry() === 'PY' ? 'Paraguay' : 'Argentina'} · {currencyCode()}
            </small>
          )}
        </span>
        {c.showPoweredBy && (
          <a
            className="fv-sign"
            data-footer-zone="12"
            href="https://procurva.app"
            target="_blank"
            rel="noreferrer"
          >
            <img alt="" width="18" height="18" src={mark} />
            Creado con <b>ProCurva</b>
          </a>
        )}
        <button
          type="button"
          onClick={() => {
            window.scrollTo({
              top: 0,
              behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
            });
            const first = document.querySelector<HTMLElement>('header a,header button');
            first?.focus({ preventScroll: true });
          }}
        >
          Volver arriba <span aria-hidden>↑</span>
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-label={tracking?.label || notice?.label || current?.label || 'Información'}
        onClose={() => {
          show('');
          setNotice(undefined);
        }}
      >
        <button type="button" onClick={() => dialog.current?.close()}>
          Cerrar
        </button>
        {tracking?.kind === 'tracking' && (
          <TrackingForm
            key={tracking.id}
            item={{ ...tracking, carriers: tracking.carriers.filter((a) => safeLink(a.url)) }}
          />
        )}
        <strong>{notice?.label || current?.label}</strong>
        <p style={{ whiteSpace: 'pre-line' }}>{notice?.text || current?.text}</p>
      </dialog>
    </div>
  );
}
