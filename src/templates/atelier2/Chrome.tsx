/**
 * Atelier 2 · A1: base visual alrededor de cada página. Encabezado, menú de
 * celular, buscador y pie, con la paleta del comercio (palette.ts) e Inter.
 *
 * Sólo presentación (A.9: navegación y pie completos). Los datos salen del núcleo:
 *  - menú: `useMenu` (core/chrome/menu), las MISMAS entradas y en el mismo orden que
 *    la navegación de Classic: productos, categorías, promociones vigentes, Outfits
 *    según capacidad y los ítems del comercio (páginas, enlaces con su «pestaña
 *    nueva» y seguimiento de pedido). Se lee una sola vez, acá, y se reparte;
 *  - pie: `useFooter` (core/chrome/footer): texto del comercio, medios de pago que
 *    el checkout ofrece de verdad, políticas, redes, «Powered by» según el comercio
 *    y «Preferencias de privacidad» sólo donde el host tiene aviso.
 * Nada inventado: cada fila aparece sólo si el comercio tiene el dato. El formulario
 * de seguimiento es el de Classic (TrackingForm). Las piezas compartidas son las
 * mismas: barras superiores, popup del newsletter y botón de WhatsApp. «Bolsa» abre
 * la bolsa lateral (Cart.tsx).
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Menu, Search, ShoppingBag, X } from 'lucide-react';
import { useStore } from '@/context/StoreProvider';
import { useProducts } from '@/hooks/useProducts';
import { useCategories, type CategoryInfo } from '@/hooks/useCategories';
import { StoreImage } from '@/components/StoreImage';
import { TrackingForm } from '@/components/header/TrackingForm';
import type { Product } from '@/lib/types';
import { externalLinkProps, type MenuData, type MenuEntry } from '../core/chrome/menu';
import type { FooterData } from '../core/chrome/footer';
import { categoryHref, categoryImage, sameText } from '../shared/commerce';
import { TemplateNewsletterPopup, TemplateTopBars } from '../shared/StoreContent';
import { TemplateWhatsApp } from '../shared/ClassicExtras';
import { useFooter, useMenu, useOutfitsJump } from '../shared/useChrome';
import { usePrivacyPreferences } from '../shared/usePrivacy';
import { StoreMark, useCartView, useCloseOnRoute, useOverlay, useScrolled, useSearchSubmit } from '../shared/ui';
import { useAtelier2Palette } from './palette';
import { PieLegal } from '@/components/legal/PieLegal';
import { Atelier2Bag } from './Cart';

/** Categorías que entran en la fila del encabezado de escritorio; el resto, en «Más». */
const NAV_CATEGORIES = 5;

type PromosEntry = Extract<MenuEntry, { kind: 'promos' }>;
type TrackingEntry = Extract<MenuEntry, { kind: 'tracking' }>;

/** Categorías del menú (las de Classic, en su orden) con la cantidad y la foto que ya calcula la tienda. */
interface NavCategory {
  name: string;
  count: number | null;
  image: string | null;
}

function useNavCategories(menu: MenuData): { list: NavCategory[]; products: Product[] } {
  const { products } = useProducts();
  const { categories } = useCategories(products);
  const names = useMemo(() => {
    const e = menu.entries.find((x): x is Extract<MenuEntry, { kind: 'categories' }> => x.kind === 'categories');
    return e ? e.categories : [];
  }, [menu.entries]);
  const list = useMemo(() => {
    const byName = new Map<string, CategoryInfo>(categories.map((c) => [c.name, c]));
    return names.map((name) => {
      const c = byName.get(name);
      return { name, count: c ? c.count : null, image: c ? categoryImage(c, products) : null };
    });
  }, [names, categories, products]);
  return { list, products };
}

function Logo({ className = '' }: { className?: string }) {
  const { name } = useStore();
  return (
    <Link to="/" className={`a2-logo ${className}`} aria-label={`${name}, inicio`}>
      <StoreMark className="a2-logo__mark" />
    </Link>
  );
}

/** Panel que se despliega debajo de la fila del encabezado (promociones, categorías de más, seguimiento). */
type HeaderPanel = { key: string; label: string; body: ReactNode } | null;

function Header({ menu, cats, onMenu, onSearch }: { menu: MenuData; cats: NavCategory[]; onMenu: () => void; onSearch: () => void }) {
  const { itemCount, open: openBag } = useCartView();
  const compact = useScrolled(24);
  const outfits = useOutfitsJump();
  const { pathname } = useLocation();
  const [open, setOpen] = useState<string | null>(null);
  const hd = useRef<HTMLElement>(null);
  const bagLabel = `Bolsa, ${itemCount} ${itemCount === 1 ? 'producto' : 'productos'}`;
  const toggle = (key: string) => setOpen((cur) => (cur === key ? null : key));

  // El panel se cierra al cambiar de página, al compactarse el encabezado, con Escape o al tocar afuera.
  useEffect(() => setOpen(null), [pathname, compact]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    const onDown = (e: PointerEvent) => !hd.current?.contains(e.target as Node) && setOpen(null);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const disclosure = (key: string, label: string) => (
    <button key={key} type="button" aria-expanded={open === key} aria-controls="a2-hd-pn" onClick={() => toggle(key)}>
      {label}
      <ChevronDown aria-hidden="true" />
    </button>
  );

  let panel: HeaderPanel = null;
  const items: ReactNode[] = [];
  for (const e of menu.entries) {
    switch (e.kind) {
      case 'categories': {
        cats.slice(0, NAV_CATEGORIES).forEach((c) =>
          items.push(
            <NavLink key={`cat:${c.name}`} to={categoryHref(c.name)}>
              {c.name}
            </NavLink>,
          ),
        );
        if (cats.length > NAV_CATEGORIES) {
          items.push(disclosure(e.key, 'Más'));
          if (open === e.key) panel = { key: e.key, label: e.label, body: <PanelLinks links={cats.slice(NAV_CATEGORIES).map((c) => ({ to: categoryHref(c.name), label: c.name }))} more={{ to: '/categorias', label: 'Ver todas las categorías' }} /> };
        }
        break;
      }
      case 'promos':
        items.push(disclosure(e.key, e.label));
        if (open === e.key) panel = { key: e.key, label: e.label, body: <PanelLinks links={promoLinks(e)} /> };
        break;
      case 'tracking':
        items.push(disclosure(e.key, e.label));
        if (open === e.key) panel = { key: e.key, label: e.label, body: <TrackingForm item={e.item} className="a2-track" /> };
        break;
      case 'outfits':
        items.push(
          <button key={e.key} type="button" onClick={outfits}>
            {e.label}
          </button>,
        );
        break;
      case 'external':
        items.push(
          <a key={e.key} {...externalLinkProps(e)}>
            {e.label}
          </a>,
        );
        break;
      case 'route':
        items.push(
          <NavLink key={e.key} to={e.to} end={e.key === 'productos' || e.end}>
            {e.label}
          </NavLink>,
        );
        break;
    }
  }

  return (
    <header className="a2-hd" data-compact={compact || undefined} ref={hd}>
      <div className="a2-wrap a2-hd__row">
        <div className="a2-hd__l">
          <button type="button" className="a2-ib a2-only-m" onClick={onMenu} aria-label="Abrir menú">
            <Menu aria-hidden="true" />
          </button>
          <button type="button" className="a2-hd__tool a2-only-d" onClick={onSearch}>
            <Search aria-hidden="true" />
            <span>Buscar</span>
          </button>
        </div>
        <Logo />
        <div className="a2-hd__r">
          <button type="button" className="a2-ib a2-only-m" onClick={onSearch} aria-label="Buscar">
            <Search aria-hidden="true" />
          </button>
          <button type="button" className="a2-hd__tool a2-hd__bag" aria-label={bagLabel} aria-haspopup="dialog" onClick={openBag}>
            <ShoppingBag aria-hidden="true" />
            <span className="a2-only-d">Bolsa</span>
            {itemCount > 0 && (
              <b className="a2-hd__n" aria-hidden="true">
                {itemCount}
              </b>
            )}
          </button>
        </div>
      </div>
      <nav className="a2-wrap a2-hd__nav a2-only-d" aria-label="Principal">
        {items}
      </nav>
      {panel && (
        <div className="a2-hd__pn a2-only-d" id="a2-hd-pn" role="region" aria-label={panel.label}>
          <div className="a2-wrap">{panel.body}</div>
        </div>
      )}
    </header>
  );
}

function promoLinks(e: PromosEntry) {
  return e.promos.map((p) => ({ to: p.to, label: p.name }));
}

function PanelLinks({ links, more, onPick }: { links: { to: string; label: string }[]; more?: { to: string; label: string }; onPick?: () => void }) {
  return (
    <ul className="a2-pnl">
      {links.map((l) => (
        <li key={l.to}>
          <Link to={l.to} onClick={onPick}>
            {l.label}
          </Link>
        </li>
      ))}
      {more && (
        <li className="a2-pnl__more">
          <Link to={more.to} onClick={onPick}>
            {more.label}
          </Link>
        </li>
      )}
    </ul>
  );
}

function Policies({ footer, className }: { footer: FooterData; className: string }) {
  if (footer.policies.length === 0) return null;
  return (
    <div className={className}>
      {footer.policies.map((p) => (
        <details key={p.key} className="a2-acc">
          <summary>
            {p.label}
            <ChevronDown aria-hidden="true" />
          </summary>
          <p>{p.text}</p>
        </details>
      ))}
    </div>
  );
}

function TrackingGroup({ entry }: { entry: TrackingEntry }) {
  return (
    <details className="a2-acc a2-mnu__d">
      <summary>
        {entry.label}
        <ChevronDown aria-hidden="true" />
      </summary>
      <TrackingForm item={entry.item} className="a2-track" />
    </details>
  );
}

function MenuSheet({ open, close, menu, cats, products, footer }: { open: boolean; close: () => void; menu: MenuData; cats: NavCategory[]; products: Product[]; footer: FooterData }) {
  const ref = useRef<HTMLElement>(null);
  useOverlay(open, close, ref);
  const submit = useSearchSubmit();
  const outfits = useOutfitsJump();
  const [q, setQ] = useState('');
  if (!open) return null;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit(q);
    close();
  };
  const catsEntry = menu.entries.find((e) => e.key === 'categorias');
  return (
    <>
      <div className="a2-scrim" onClick={close} aria-hidden="true" />
      <aside className="a2-sheet a2-sheet--l a2-mnu" role="dialog" aria-modal="true" aria-label="Menú" ref={ref}>
        <div className="a2-sheet__h">
          <Logo />
          <button type="button" className="a2-ib" onClick={close} aria-label="Cerrar menú">
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="a2-sheet__b">
          <form className="a2-mnu__s" role="search" onSubmit={onSubmit}>
            <Search aria-hidden="true" />
            <label htmlFor="a2-mnu-q" className="a2-sr">
              Buscar productos
            </label>
            <input id="a2-mnu-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar productos" autoComplete="off" />
          </form>
          <ul className="a2-mnu__l">
            <li>
              <Link to="/productos" onClick={close} className="a2-mnu__all">
                <span className="a2-mnu__t">Todos los productos</span>
                <span className="a2-muted">{products.length}</span>
              </Link>
            </li>
            {cats.map((c) => (
              <li key={c.name}>
                <Link to={categoryHref(c.name)} onClick={close}>
                  <span className="a2-mnu__img">{c.image && <StoreImage src={c.image} alt="" transformWidth={120} width={48} height={60} />}</span>
                  <span className="a2-mnu__t">{c.name}</span>
                  <span className="a2-muted">{c.count ?? ''}</span>
                </Link>
              </li>
            ))}
            {catsEntry?.kind === 'route' && (
              <li>
                <Link to={catsEntry.to} onClick={close} className="a2-mnu__all">
                  <span className="a2-mnu__t">{catsEntry.label}</span>
                </Link>
              </li>
            )}
          </ul>
          {menu.entries.map((e) => {
            if (e.kind === 'promos')
              return (
                <details key={e.key} className="a2-acc a2-mnu__d">
                  <summary>
                    {e.label}
                    <ChevronDown aria-hidden="true" />
                  </summary>
                  <PanelLinks links={promoLinks(e)} onPick={close} />
                </details>
              );
            if (e.kind === 'outfits')
              return (
                <button
                  key={e.key}
                  type="button"
                  className="a2-mnu__o"
                  onClick={() => {
                    close();
                    outfits();
                  }}
                >
                  {e.label}
                </button>
              );
            return null;
          })}
          {menu.secondary.length > 0 && (
            <ul className="a2-mnu__x">
              {menu.secondary.map((e) => (
                <li key={e.key}>
                  {e.kind === 'external' ? (
                    <a {...externalLinkProps(e)}>{e.label}</a>
                  ) : e.kind === 'tracking' ? (
                    <TrackingGroup entry={e} />
                  ) : e.kind === 'route' ? (
                    <Link to={e.to} onClick={close}>
                      {e.label}
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <Policies footer={footer} className="a2-mnu__h" />
          {footer.contact.length > 0 && (
            <ul className="a2-mnu__x">
              {footer.contact.map((c) => (
                <li key={c.href}>
                  <a href={c.href} target="_blank" rel="noreferrer">
                    {c.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
}

function SearchPanel({ open, close, cats }: { open: boolean; close: () => void; cats: NavCategory[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlay(open, close, ref);
  const submit = useSearchSubmit();
  const [q, setQ] = useState('');
  if (!open) return null;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit(q);
    close();
  };
  return (
    <>
      <div className="a2-scrim" onClick={close} aria-hidden="true" />
      <div className="a2-srch" role="dialog" aria-modal="true" aria-label="Buscar" ref={ref}>
        <form className="a2-wrap a2-srch__f" role="search" onSubmit={onSubmit}>
          <Search aria-hidden="true" />
          <label htmlFor="a2-srch-q" className="a2-sr">
            Buscar en la tienda
          </label>
          <input id="a2-srch-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="¿Qué estás buscando?" autoComplete="off" />
          <button type="button" className="a2-ib" onClick={close} aria-label="Cerrar búsqueda">
            <X aria-hidden="true" />
          </button>
        </form>
        {cats.length > 0 && (
          <div className="a2-wrap a2-srch__r">
            <p className="a2-muted">Categorías</p>
            <div className="a2-chips">
              {cats.map((c) => (
                <Link key={c.name} to={categoryHref(c.name)} className="a2-chip" onClick={close}>
                  {c.name}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function Footer({ menu, cats, footer }: { menu: MenuData; cats: NavCategory[]; footer: FooterData }) {
  const config = useStore();
  const line = config.tagline && !sameText(config.tagline, config.name) ? config.tagline : config.shippingMessage;
  const year = new Date().getFullYear();
  // «Preferencias de privacidad»: la receta declara que la ofrece este pie (C15 · PV-3).
  const privacy = usePrivacyPreferences();
  // Páginas y enlaces del comercio (el seguimiento vive en el menú: necesita su formulario).
  const own = menu.secondary.filter((e) => e.kind === 'route' || e.kind === 'external');
  const promos = menu.entries.find((e): e is PromosEntry => e.kind === 'promos');
  return (
    <footer className="a2-ft">
      <div className="a2-wrap a2-ft__in">
        <div className="a2-ft__b">
          <Logo className="a2-logo--ft" />
          {line && <p>{line}</p>}
          {footer.text && <p className="a2-ft__txt">{footer.text}</p>}
        </div>
        <nav aria-label="Tienda">
          <h2 className="a2-ft__t">Tienda</h2>
          <ul>
            <li>
              <Link to="/productos">Todos los productos</Link>
            </li>
            {cats.map((c) => (
              <li key={c.name}>
                <Link to={categoryHref(c.name)}>{c.name}</Link>
              </li>
            ))}
            {promos?.promos.map((p) => (
              <li key={p.id}>
                <Link to={p.to}>{p.name}</Link>
              </li>
            ))}
            {own.map((e) => (
              <li key={e.key}>
                {e.kind === 'external' ? <a {...externalLinkProps(e)}>{e.label}</a> : e.kind === 'route' ? <Link to={e.to}>{e.label}</Link> : null}
              </li>
            ))}
          </ul>
        </nav>
        {footer.policies.length > 0 && (
          <div>
            <h2 className="a2-ft__t">Ayuda</h2>
            <Policies footer={footer} className="a2-ft__h" />
          </div>
        )}
        {footer.contact.length > 0 && (
          <div>
            <h2 className="a2-ft__t">Seguinos</h2>
            <ul>
              {footer.contact.map((c) => (
                <li key={c.href}>
                  <a href={c.href} target="_blank" rel="noreferrer">
                    {c.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {footer.payments.length > 0 && (
        <div className="a2-wrap a2-ft__pay">
          <h2 className="a2-ft__t">Medios de pago</h2>
          <ul>
            {footer.payments.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="a2-wrap a2-ft__legal">
        <PieLegal plantilla="atelier2" preferencias={!privacy} />
        <span>
          © {year} {footer.name}
        </span>
        {privacy && (
          <button type="button" className="a2-ft__priv" onClick={privacy.open}>
            {privacy.label}
          </button>
        )}
        {footer.poweredBy && (
          <a className="a2-ft__pw" href={footer.poweredBy.href} target="_blank" rel="noreferrer">
            {footer.poweredBy.label}
          </a>
        )}
      </div>
    </footer>
  );
}

export function Atelier2Shell({ children }: { children: ReactNode }) {
  const { vars, ink } = useAtelier2Palette();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  const closeSearch = useCallback(() => setSearch(false), []);
  useCloseOnRoute(closeMenu);
  useCloseOnRoute(closeSearch);
  // Menú y pie: una sola lectura cada uno (useMenu hace las consultas del encabezado de Classic).
  const nav = useMenu();
  const footer = useFooter();
  const { list: cats, products } = useNavCategories(nav);
  return (
    <div className="tpl-atelier2 a2" data-atelier2="a1" style={vars}>
      <a href="#a2-main" className="a2-skip">
        Ir al contenido
      </a>
      <TemplateTopBars ink={ink} />
      <Header menu={nav} cats={cats} onMenu={() => setMenu(true)} onSearch={() => setSearch(true)} />
      <MenuSheet open={menu} close={closeMenu} menu={nav} cats={cats} products={products} footer={footer} />
      <SearchPanel open={search} close={closeSearch} cats={cats} />
      <main id="a2-main" className="a2-main">
        {children}
      </main>
      <Footer menu={nav} cats={cats} footer={footer} />
      <Atelier2Bag />
      <TemplateNewsletterPopup ink={ink} />
      <TemplateWhatsApp />
    </div>
  );
}
