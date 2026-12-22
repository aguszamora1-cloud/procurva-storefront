import { useLayoutEffect as useTypeEffect } from 'react';
import { usePoliticasDelPie } from '@/lib/legal/fuente';
import { mountType } from '@/design/typeRuntime';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { useProducts } from '@/hooks/useProducts';
import { useCategories } from '@/hooks/useCategories';
import { TrackingForm } from '@/components/header/TrackingForm';
import { PieLegal } from '@/components/legal/PieLegal';
import { usePrivacyPreferences } from '../shared/usePrivacy';
import { useHeaderNav } from '@/components/header/useHeaderNav';
import { desktopNavEntries, isPrimaryEntry } from '@/components/header/navEntries';
import { promoPath } from '@/lib/promoPage';
import { useStorePayments } from '@/hooks/useStorePayments';
import { useContact } from '../shared/commerce';
import { useCartView, StoreMark, useSearchSubmit } from '../shared/ui';
import { categoryHref, usePolicies } from '../shared/commerce';
import { TemplateWhatsApp } from '../shared/ClassicExtras';
import { TemplateTopBars, TemplateNewsletterPopup } from '../shared/StoreContent';
import { GaleriaSurface, GaleriaHeader } from './Opening';
import { Quick, useStyle } from './context';
import { Drawer } from './Drawer';
import { Cart } from './Cart';
import { QuickProduct } from './Product';

type Panel = { which: 'menu' | 'search' } | { which: 'quick'; id: string; color?: string };
function Search() {
  const submit = useSearchSubmit();
  return (
    <form
      className="ga-search"
      onSubmit={(e) => {
        e.preventDefault();
        submit(String(new FormData(e.currentTarget).get('q') || ''));
      }}
    >
      <label>
        Buscar en la tienda
        <input autoFocus type="search" name="q" placeholder="Prenda o categoría" />
      </label>
      <button className="ga-btn">Buscar</button>
    </form>
  );
}
export function Shell({ children }: { children: ReactNode }) {
  const config = useStore();
  useTypeEffect(() => mountType(config), [config]);
  const { type, ink } = useStyle();
  const { products } = useProducts();
  const { categories } = useCategories(products);
  const entries = desktopNavEntries(useHeaderNav(), promoPath);
  const privacy = usePrivacyPreferences();
  const contact = useContact();
  const payments = useStorePayments();
  const policies = usePoliticasDelPie(usePolicies());
  const cart = useCartView();
  const loc = useLocation();
  const [panel, show] = useState<Panel | null>(null);
  const close = () => show(null);
  useEffect(() => {
    show(null);
    cart.close();
  }, [loc.key]);
  useEffect(() => {
    if (cart.isOpen) show(null);
  }, [cart.isOpen]);
  const links = categories.map((c) => (
    <Link key={c.name} to={categoryHref(c.name)}>
      {c.name}
    </Link>
  ));
  const own = entries
    .filter((e) => !isPrimaryEntry(e))
    .map((e) =>
      e.kind === 'route' ? (
        <Link key={e.key} to={e.to}>
          {e.label}
        </Link>
      ) : e.kind === 'external' ? (
        <a
          key={e.key}
          href={e.url}
          target={e.newTab ? '_blank' : undefined}
          rel={e.newTab ? 'noopener noreferrer' : undefined}
        >
          {e.label}
        </a>
      ) : null,
    );
  const nav = links.length
    ? [...links.slice(0, 3), ...own].slice(0, 4)
    : [
        <Link key="all" to="/productos">
          Colección
        </Link>,
        ...own,
      ];
  return (
    <Quick.Provider value={(id, color) => show({ which: 'quick', id, color })}>
      <GaleriaSurface type={type} palette={{'--ga-paper':ink.background,'--ga-ink':ink.text,'--ga-accent':ink.primary} as React.CSSProperties}>
        <a className="ga-skip" href="#ga-main">
          Saltar al contenido
        </a>
        <TemplateTopBars ink={ink} announcement={false} />
        <GaleriaHeader
          bar={config.announcement}
          links={nav}
          name={config.name}
          count={cart.itemCount}
          mark={config.logoUrl ? <StoreMark height={48} /> : undefined}
          search={() => show({ which: 'search' })}
          menu={() => show({ which: 'menu' })}
          bag={cart.open}
        />
        <main id="ga-main" tabIndex={-1}>
          {children}
        </main>
        <footer className="ga-foot">
          <div>
            <Link to="/" className="ga-sign">
              {config.name}
            </Link>
            {config.footerText && <p>{config.footerText}</p>}
          </div>
          <div>
            <h2>Colección</h2>
            {links}
            {own}
          </div>
          <div>
            <h2>Tu compra</h2>
            <Link to="/carrito">Ver bolsa</Link>
            {policies.map((p) => (
              <details key={p.key}>
                <summary>{p.title}</summary>
                <p>{p.body}</p>
              </details>
            ))}
            {privacy && (
              <button type="button" onClick={privacy.open}>
                {privacy.label}
              </button>
            )}
          </div>
          <div>
            {contact.map((c) => (
              <a key={c.href} href={c.href}>
                {c.label}
              </a>
            ))}
            <button onClick={() => window.scrollTo(0, 0)}>Volver arriba ↑</button>
          </div>
          <div className="ga-credit">
            <span>{payments.join(' · ')}</span>
            {config.showPoweredBy && <a href="https://procurva.app">Powered by ProCurva</a>}
          </div>
          {/* Estilo común mientras PlantillaPie no admita una clave propia. */}
          <PieLegal plantilla="classic" preferencias={!privacy} />
        </footer>
        <TemplateWhatsApp />
        <TemplateNewsletterPopup ink={ink} />
        {cart.isOpen ? (
          <Drawer title={'Bolsa (' + cart.itemCount + ')'} close={cart.close}>
            <Cart drawer />
          </Drawer>
        ) : panel?.which === 'quick' ? (
          <Drawer title="Compra rápida" close={close}>
            <QuickProduct id={panel.id} color={panel.color} />
          </Drawer>
        ) : panel?.which === 'search' ? (
          <Drawer title="Buscar" close={close}>
            <Search />
          </Drawer>
        ) : panel?.which === 'menu' ? (
          <Drawer title={config.name} left close={close}>
            <div className="ga-navlist">
              <Link to="/">Inicio</Link>
              <Link to="/productos">Toda la colección</Link>
              {links}
              {own}
              {entries.map((e) =>
                e.kind === 'promos' ? (
                  e.promos.map((p) => (
                    <Link key={p.to} to={p.to}>
                      {p.name}
                    </Link>
                  ))
                ) : e.kind === 'tracking' ? (
                  <details key={e.key}>
                    <summary>{e.label}</summary>
                    <TrackingForm item={e.item} />
                  </details>
                ) : null,
              )}
            </div>
          </Drawer>
        ) : null}
      </GaleriaSurface>
    </Quick.Provider>
  );
}
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="ga-page">
      <h1>{title}</h1>
      {children}
    </section>
  );
}
