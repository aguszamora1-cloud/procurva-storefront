/**
 * Mostrador · base alrededor de cada página: barras de la tienda, encabezado fijo
 * de 68 px (56 en celular) que NO cambia de alto al bajar, menú de celular a
 * pantalla completa, buscador y pie.
 *
 * Sólo presentación. Los datos salen del núcleo, igual que en Atelier 2:
 *  - menú: `useMenu` (core/chrome/menu), las mismas entradas y en el mismo orden que
 *    la navegación de Classic (productos, categorías, promociones vigentes, Outfits
 *    según capacidad e ítems del comercio);
 *  - pie: `useFooter` (core/chrome/footer): políticas con contenido, medios de pago
 *    que el checkout ofrece de verdad, redes, «Powered by» según el comercio y
 *    «Preferencias de privacidad» sólo donde hay aviso.
 * Barra de anuncios, franja promocional, popup del newsletter y WhatsApp: las piezas
 * compartidas de siempre, con la paleta de Mostrador.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Menu, Search, ShoppingBag, X } from 'lucide-react';
import { useStore } from '@/context/StoreProvider';
import { useProducts } from '@/hooks/useProducts';
import { useCategories, type CategoryInfo } from '@/hooks/useCategories';
import { TrackingForm } from '@/components/header/TrackingForm';
import { externalLinkProps, type MenuData, type MenuEntry } from '../core/chrome/menu';
import type { FooterData } from '../core/chrome/footer';
import { categoryHref } from '../shared/commerce';
import { TemplateNewsletterPopup, TemplateTopBars } from '../shared/StoreContent';
import { TemplateWhatsApp } from '../shared/ClassicExtras';
import { useFooter, useMenu, useOutfitsJump } from '../shared/useChrome';
import { usePrivacyPreferences } from '../shared/usePrivacy';
import { PieLegal } from '@/components/legal/PieLegal';
import { StoreMark, useCartView, useCloseOnRoute, useOverlay, useSearchSubmit } from '../shared/ui';
import { useMostradorPalette } from './palette';
import { MostradorBag } from './Cart';

/** Categorías que entran en la fila del encabezado; el resto, en «Más». */
const NAV_CATEGORIES = 6;

type PromosEntry = Extract<MenuEntry, { kind: 'promos' }>;
type TrackingEntry = Extract<MenuEntry, { kind: 'tracking' }>;

interface NavCategory {
  name: string;
  count: number | null;
}

/** Categorías del menú (las de Classic, en su orden) con la cantidad que ya calcula la tienda. */
function useNavCategories(menu: MenuData): { list: NavCategory[]; total: number } {
  const { products } = useProducts();
  const { categories } = useCategories(products);
  const list = useMemo(() => {
    const e = menu.entries.find((x): x is Extract<MenuEntry, { kind: 'categories' }> => x.kind === 'categories');
    const byName = new Map<string, CategoryInfo>(categories.map((c) => [c.name, c]));
    return (e ? e.categories : []).map((name) => ({ name, count: byName.get(name)?.count ?? null }));
  }, [menu.entries, categories]);
  return { list, total: products.length };
}

function Logo({ className = '' }: { className?: string }) {
  const { name } = useStore();
  return (
    <Link to="/" className={`ms-logo ${className}`} aria-label={`${name}, inicio`}>
      <StoreMark className="ms-logo__mark" />
    </Link>
  );
}

function PanelLinks({ links, onPick }: { links: { to: string; label: string }[]; onPick?: () => void }) {
  return (
    <ul className="ms-pnl">
      {links.map((l) => (
        <li key={l.to}>
          <Link to={l.to} onClick={onPick}>
            {l.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

const promoLinks = (e: PromosEntry) => e.promos.map((p) => ({ to: p.to, label: p.name }));

function Header({ menu, cats, onMenu, onSearch }: { menu: MenuData; cats: NavCategory[]; onMenu: () => void; onSearch: () => void }) {
  const { itemCount, open: openBag } = useCartView();
  const outfits = useOutfitsJump();
  const { pathname } = useLocation();
  const [open, setOpen] = useState<string | null>(null);
  const hd = useRef<HTMLElement>(null);
  const bagLabel = `Bolsa, ${itemCount} ${itemCount === 1 ? 'producto' : 'productos'}`;
  const toggle = (key: string) => setOpen((cur) => (cur === key ? null : key));

  // El panel se cierra al cambiar de página, con Escape o al tocar afuera.
  useEffect(() => setOpen(null), [pathname]);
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
    <button key={key} type="button" aria-expanded={open === key} aria-controls="ms-hd-pn" onClick={() => toggle(key)}>
      {label}
      <ChevronDown aria-hidden="true" />
    </button>
  );

  let panel: { label: string; body: ReactNode } | null = null;
  const items: ReactNode[] = [];
  for (const e of menu.entries) {
    switch (e.kind) {
      case 'categories':
        cats.slice(0, NAV_CATEGORIES).forEach((c) =>
          items.push(
            <NavLink key={`cat:${c.name}`} to={categoryHref(c.name)}>
              {c.name}
            </NavLink>,
          ),
        );
        if (cats.length > NAV_CATEGORIES) {
          items.push(disclosure(e.key, 'Más'));
          if (open === e.key) panel = { label: e.label, body: <PanelLinks links={[...cats.slice(NAV_CATEGORIES).map((c) => ({ to: categoryHref(c.name), label: c.name })), { to: '/categorias', label: 'Ver todas las categorías' }]} /> };
        }
        break;
      case 'promos':
        items.push(disclosure(e.key, e.label));
        if (open === e.key) panel = { label: e.label, body: <PanelLinks links={promoLinks(e)} /> };
        break;
      case 'tracking':
        items.push(disclosure(e.key, e.label));
        if (open === e.key) panel = { label: e.label, body: <TrackingForm item={e.item} className="ms-track" /> };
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
    <header className="ms-hd" ref={hd}>
      <div className="ms-hd__row">
        <button type="button" className="ms-ib ms-only-m ms-hd__menu" onClick={onMenu} aria-label="Abrir el menú">
          <Menu aria-hidden="true" />
        </button>
        <Logo />
        <nav className="ms-nav ms-only-d" aria-label="Principal">
          {items}
        </nav>
        <div className="ms-hd__util">
          <button type="button" className="ms-ib" onClick={onSearch} aria-label="Buscar">
            <Search aria-hidden="true" />
          </button>
          <button type="button" className="ms-ib ms-hd__bag" aria-label={bagLabel} aria-haspopup="dialog" onClick={openBag}>
            <ShoppingBag aria-hidden="true" />
            {itemCount > 0 && (
              <b className="ms-hd__n" aria-hidden="true">
                {itemCount}
              </b>
            )}
          </button>
        </div>
      </div>
      {panel && (
        <div className="ms-hd__pn ms-only-d" id="ms-hd-pn" role="region" aria-label={panel.label}>
          {panel.body}
        </div>
      )}
    </header>
  );
}

function Policies({ footer, className }: { footer: FooterData; className: string }) {
  if (footer.policies.length === 0) return null;
  return (
    <div className={className}>
      {footer.policies.map((p) => (
        <details key={p.key} className="ms-acc">
          <summary>{p.label}</summary>
          <p>{p.text}</p>
        </details>
      ))}
    </div>
  );
}

function TrackingGroup({ entry }: { entry: TrackingEntry }) {
  return (
    <details className="ms-acc">
      <summary>{entry.label}</summary>
      <TrackingForm item={entry.item} className="ms-track" />
    </details>
  );
}

/** Menú de celular: pantalla completa, categorías con su cantidad, promociones, páginas del comercio y políticas. */
function MenuSheet({ open, close, menu, cats, total, footer }: { open: boolean; close: () => void; menu: MenuData; cats: NavCategory[]; total: number; footer: FooterData }) {
  const ref = useRef<HTMLElement>(null);
  useOverlay(open, close, ref);
  const outfits = useOutfitsJump();
  if (!open) return null;
  const catsEntry = menu.entries.find((e) => e.key === 'categorias');
  return (
    <aside className="ms-menu" role="dialog" aria-modal="true" aria-label="Menú" ref={ref}>
      <div className="ms-menu__h">
        <button type="button" className="ms-ib" onClick={close} aria-label="Cerrar el menú">
          <X aria-hidden="true" />
        </button>
        <Logo />
        <span className="ms-menu__sp" aria-hidden="true" />
      </div>
      <ul className="ms-menu__l">
        {cats.map((c) => (
          <li key={c.name}>
            <Link to={categoryHref(c.name)} onClick={close}>
              {c.name}
              {c.count != null && <span>{c.count}</span>}
            </Link>
          </li>
        ))}
        <li>
          <Link to="/productos" onClick={close}>
            Todos los productos
            <span>{total}</span>
          </Link>
        </li>
        {catsEntry?.kind === 'route' && (
          <li>
            <Link to={catsEntry.to} onClick={close}>
              {catsEntry.label}
            </Link>
          </li>
        )}
      </ul>
      {menu.entries.map((e) => {
        if (e.kind === 'promos')
          return (
            <details key={e.key} className="ms-acc">
              <summary>{e.label}</summary>
              <PanelLinks links={promoLinks(e)} onPick={close} />
            </details>
          );
        if (e.kind === 'outfits')
          return (
            <button
              key={e.key}
              type="button"
              className="ms-menu__o"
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
        <ul className="ms-menu__x">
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
      <Policies footer={footer} className="ms-menu__p" />
      {footer.contact.length > 0 && (
        <ul className="ms-menu__x">
          {footer.contact.map((c) => (
            <li key={c.href}>
              <a href={c.href} target="_blank" rel="noreferrer">
                {c.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

/** Buscador: una fila debajo del encabezado; busca en el catálogo con `?q=` (la URL de Classic). */
function SearchPanel({ open, close }: { open: boolean; close: () => void }) {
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
      <div className="ms-scrim" onClick={close} aria-hidden="true" />
      <div className="ms-srch" role="dialog" aria-modal="true" aria-label="Buscar" ref={ref}>
        <form className="ms-srch__f" role="search" onSubmit={onSubmit}>
          <Search aria-hidden="true" />
          <label htmlFor="ms-srch-q" className="ms-sr">
            Buscar un producto
          </label>
          <input id="ms-srch-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar un producto" autoComplete="off" />
          <button type="button" className="ms-ib" onClick={close} aria-label="Cerrar la búsqueda">
            <X aria-hidden="true" />
          </button>
        </form>
      </div>
    </>
  );
}

/** Con más caracteres que esto, la política ocupa el ancho del pie en el celular (más de unos cuatro renglones de columna). */
const LONG_POLICY = 140;

/** Pie: políticas del comercio (cada una con su texto), categorías, páginas, redes y medios de pago reales. */
function Footer({ menu, cats, footer }: { menu: MenuData; cats: NavCategory[]; footer: FooterData }) {
  const year = new Date().getFullYear();
  // «Preferencias de privacidad»: la receta declara que la ofrece este pie (C15 · PV-3).
  const privacy = usePrivacyPreferences();
  const own = menu.secondary.filter((e) => e.kind === 'route' || e.kind === 'external');
  const promos = menu.entries.find((e): e is PromosEntry => e.kind === 'promos');
  // Medios de pago que el checkout ofrece: dentro de la política de pagos si el comercio la escribió (un solo título).
  const payInPolicy = footer.policies.some((p) => p.key === 'pagos');
  const payments =
    footer.payments.length > 0 ? (
      <ul className="ms-ft__pm" aria-label="Medios de pago que acepta el checkout">
        {footer.payments.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    ) : null;
  return (
    <footer className="ms-ft">
      <div className="ms-ft__g">
        {footer.policies.map((p) => (
          // Texto largo (los cambios y devoluciones de Las Popas, por ejemplo): en el celular ocupa el ancho
          // del pie en vez de una columna angosta; en escritorio, sin cambios.
          <div key={p.key} className="ms-ft__c" data-long={p.text.length > LONG_POLICY || undefined}>
            <h2>{p.label}</h2>
            <p>{p.text}</p>
            {p.key === 'pagos' && payments}
          </div>
        ))}
        <nav className="ms-ft__c" aria-label="Categorías">
          <h2>Categorías</h2>
          <ul>
            {cats.map((c) => (
              <li key={c.name}>
                <Link to={categoryHref(c.name)}>{c.name}</Link>
              </li>
            ))}
            <li>
              <Link to="/productos">Todos los productos</Link>
            </li>
            {promos?.promos.map((p) => (
              <li key={p.id}>
                <Link to={p.to}>{p.name}</Link>
              </li>
            ))}
          </ul>
        </nav>
        {(own.length > 0 || footer.contact.length > 0) && (
          <div className="ms-ft__c">
            <h2>{footer.name}</h2>
            <ul>
              {own.map((e) => (
                <li key={e.key}>{e.kind === 'external' ? <a {...externalLinkProps(e)}>{e.label}</a> : e.kind === 'route' ? <Link to={e.to}>{e.label}</Link> : null}</li>
              ))}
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
      {footer.text && <p className="ms-ft__txt">{footer.text}</p>}
      {!payInPolicy && payments && (
        <div className="ms-ft__pay">
          <h2>Medios de pago</h2>
          {payments}
        </div>
      )}
      <PieLegal plantilla="mostrador" preferencias={!privacy} />
      <div className="ms-ft__b">
        <span>
          © {year} {footer.name}
        </span>
        {privacy && (
          <button type="button" className="ms-ft__priv" onClick={privacy.open}>
            {privacy.label}
          </button>
        )}
        {footer.poweredBy && (
          <a href={footer.poweredBy.href} target="_blank" rel="noreferrer">
            {footer.poweredBy.label}
          </a>
        )}
      </div>
    </footer>
  );
}

export function MostradorShell({ children }: { children: ReactNode }) {
  const { vars, ink } = useMostradorPalette();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  const closeSearch = useCallback(() => setSearch(false), []);
  useCloseOnRoute(closeMenu);
  useCloseOnRoute(closeSearch);
  // Menú y pie: una sola lectura cada uno (useMenu hace las consultas del encabezado de Classic).
  const nav = useMenu();
  const footer = useFooter();
  const { list: cats, total } = useNavCategories(nav);
  return (
    <div className="tpl-mostrador ms" style={vars}>
      <a href="#ms-main" className="ms-skip">
        Ir al contenido
      </a>
      <TemplateTopBars ink={ink} />
      <Header menu={nav} cats={cats} onMenu={() => setMenu(true)} onSearch={() => setSearch(true)} />
      <MenuSheet open={menu} close={closeMenu} menu={nav} cats={cats} total={total} footer={footer} />
      <SearchPanel open={search} close={closeSearch} />
      <main id="ms-main" className="ms-main">
        {children}
      </main>
      <Footer menu={nav} cats={cats} footer={footer} />
      <MostradorBag />
      {/* Privacidad primero: mientras el aviso de privacidad está en pantalla (primera visita, cambio de
          preferencias), el popup del newsletter no se ve ni tapa Aceptar, Rechazar o Preferencias
          (mostrador.css). Si correspondía, vuelve cuando el aviso se cierra. */}
      <div className="ms-nlpop">
        <TemplateNewsletterPopup ink={ink} />
      </div>
      <TemplateWhatsApp />
    </div>
  );
}
