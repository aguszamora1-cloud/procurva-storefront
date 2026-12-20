import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { Menu, Search, ShoppingBag } from 'lucide-react';
import type { ResolvedType } from '@/design/profiles';
import { typeVariables } from '@/design/variables';
import { mediaFit, type MediaSize } from '../core/media/fit';
import { Link } from 'react-router-dom';
import './galeria.css';

export function GaleriaSurface({
  type,
  children,
  palette,
}: {
  type: ResolvedType;
  children: ReactNode;
  palette?: CSSProperties;
}) {
  return (
    <div
      className="ga"
      data-kind={type.manual ? 'custom' : type.base}
      style={{ ...palette, ...typeVariables(type) }}
      data-custom={type.manual || undefined}
    >
      {children}
    </div>
  );
}

export function GaleriaHeader({
  name,
  mark,
  bar,
  links,
  count,
  menu,
  search,
  bag,
}: {
  name: string;
  mark?: ReactNode;
  bar?: ReactNode;
  links: ReactNode;
  count: number;
  menu: () => void;
  search: () => void;
  bag: () => void;
}) {
  return (
    <>
      {bar && <div className="ga-bar">{bar}</div>}
      <header className="ga-head">
        <nav aria-label="Principal">
          <button aria-label="Menú" onClick={menu}>
            <Menu strokeWidth={1.3} />
          </button>
          {links}
        </nav>
        <Link
          className="ga-mark"
          data-length={!mark && name.length > 11 ? (name.length > 21 ? 'xl' : 'long') : undefined}
          to="/"
          aria-label={name + ', inicio'}
        >
          {mark || name}
        </Link>
        <nav aria-label="Compras">
          <button aria-label="Buscar" onClick={search}>
            <Search strokeWidth={1.4} />
            <span>Buscar</span>
          </button>
          <button aria-label={'Bolsa, ' + count} onClick={bag}>
            <ShoppingBag strokeWidth={1.4} />
            <span>Bolsa</span> ({count})
          </button>
        </nav>
      </header>
    </>
  );
}

// Cada campaña tiene su propio recorte. No se infieren medidas desde una copia de srcset.
export function coverLayout(original: MediaSize | undefined, width: number) {
  if (!original || width <= 0) return 'full';
  const fit = mediaFit(original, 1, width);
  const ratio = original.w / original.h;
  if (width <= 680) return fit === 'pleno' && ratio <= 1.35 ? 'full' : 'small';
  if (fit === 'pleno' && ratio >= 1.32 && ratio <= 2.55) return 'full';
  return original.w < width * 0.42 ? 'small' : 'split';
}

interface Campaign {
  photo: ReactNode;
  layout: ReturnType<typeof coverLayout>;
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  product?: ReactNode;
  index: number;
  count: number;
  pause?: ReactNode;
  select: (i: number) => void;
  style?: CSSProperties;
}
// Conservar el tamaño óptico cuando cabe. Los títulos largos pueden ocupar varias líneas.
export function GaleriaCampaign({
  photo,
  layout,
  title,
  subtitle,
  action,
  product,
  index,
  count,
  pause,
  select,
  style,
}: Campaign) {
  const copy = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = copy.current;
    const title = node?.querySelector('h1');
    if (!node || !title) return;
    function fit() {
      if (!node || !title) return;
      title.style.removeProperty('font-size');
      const size = parseFloat(getComputedStyle(title).fontSize);
      const range = title.ownerDocument.createRange();
      range.selectNodeContents(title);
      title.style.whiteSpace = 'nowrap';
      const width = range.getBoundingClientRect().width;
      title.style.removeProperty('white-space');
      if (width > node.clientWidth)
        title.style.fontSize = Math.max(22, (size * node.clientWidth) / width) + 'px';
    }
    fit();
    const fonts = node.ownerDocument.fonts;
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    fonts.addEventListener('loadingdone', fit);
    return () => {
      observer.disconnect();
      fonts.removeEventListener('loadingdone', fit);
    };
  });
  const number = (i: number) => String(i).padStart(2, '0');
  return (
    <section
      className="ga-cover"
      data-fit={layout}
      data-solo={(!title && !subtitle && !action) || undefined}
      style={style}
      aria-label={title || 'Campaña'}
    >
      <div className="ga-photo">{photo}</div>
      {(title || subtitle || action) && (
        <div className="ga-copy" ref={copy}>
          {subtitle && <small>{subtitle}</small>}
          {title && <h1>{title}</h1>}
          {action}
        </div>
      )}
      <div className="ga-controls">
        {count > 1 && (
          <div>
            <button aria-label="Anterior" onClick={() => select((index + count - 1) % count)}>
              ←
            </button>
            {number(index + 1)} {pause || <i />} {number(count)}
            <button aria-label="Siguiente" onClick={() => select((index + 1) % count)}>
              →
            </button>
          </div>
        )}
        {product}
      </div>
    </section>
  );
}

export function GaleriaCollection({
  title,
  label,
  action,
  children,
}: {
  title: string;
  label?: string;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="ga-section">
      {title && <div className="ga-heading">
        <div>
          {label && <p className="ga-kicker">{label}</p>}
          <h2>{title}</h2>
        </div>
        {action}
      </div>}
      <div className="ga-grid">{children}</div>
    </section>
  );
}
