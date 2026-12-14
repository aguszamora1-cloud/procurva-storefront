/**
 * Atelier 2 · secciones de color, marca, segmento y precio de la hoja «Filtrar»
 * y sus chips (VIS-03.A.5b). La hoja (velo, panel, talle y pie) es la de Catalog.tsx.
 *
 * Sólo se usa con la opción `filters` del kit prendida (options.ts, receta DEV).
 * Reglas en core/catalog/filters.ts y la URL en shared/useCatalogFilters.ts: acá
 * sólo se dibuja. Cada opción muestra cuántos productos quedarían; las que dan 0
 * quedan deshabilitadas (salvo que estén elegidas, para poder quitarlas).
 *
 * - Color: los 24 más frecuentes de la vista y «Ver todos» con búsqueda. Muestra
 *   de color sólo si resolveColorHex lo conoce (sin gris de relleno).
 * - Precio: se aplica al confirmar (botón o Enter), no al tipear.
 */
import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { resolveColorHex } from '@/lib/colorHelper';
import { formatPrice } from '@/lib/utils';
import { searchOptions, topColors, type FilterOption } from '../core/catalog/filters';
import type { CatalogFiltersView } from '../shared/useCatalogFilters';

function Options({ opts, selected, counts, onToggle, swatch }: { opts: FilterOption[]; selected: string[]; counts: Map<string, number> | undefined; onToggle: (key: string) => void; swatch?: boolean }) {
  return (
    <div className="a2-opts">
      {opts.map((o) => {
        const on = selected.includes(o.key);
        const n = counts?.get(o.key);
        const hex = swatch ? resolveColorHex(o.label) : null;
        return (
          <button key={o.key} type="button" className="a2-opt a2-opt--f" aria-pressed={on} disabled={!on && n === 0} onClick={() => onToggle(o.key)}>
            {hex && <span className="a2-opt__sw" style={{ background: hex }} aria-hidden="true" />}
            {o.label}
            {n !== undefined && <span className="a2-opt__n">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

function PriceForm({ flt }: { flt: CatalogFiltersView }) {
  const [error, setError] = useState(false);
  const bounds = flt.facets.price;
  if (!bounds) return null;
  const cur = flt.selection.price;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const num = (name: string) => {
      const raw = String(new FormData(e.currentTarget).get(name) ?? '').trim();
      return raw === '' ? null : Math.max(0, Math.floor(Number(raw)));
    };
    const min = num('min');
    const max = num('max');
    const bad = Number.isNaN(min) || Number.isNaN(max) || (min !== null && max !== null && min > max);
    setError(bad);
    if (!bad) flt.setPrice({ min, max });
  };
  // La key reinicia los campos cuando el rango cambia desde afuera (chip, «Quitar filtros»).
  return (
    <form key={`${cur?.min}-${cur?.max}`} className="a2-pf" onSubmit={submit} noValidate>
      <label>
        <span>Mínimo</span>
        <input name="min" type="number" inputMode="numeric" min={0} defaultValue={cur?.min ?? ''} placeholder={String(bounds.min)} />
      </label>
      <label>
        <span>Máximo</span>
        <input name="max" type="number" inputMode="numeric" min={0} defaultValue={cur?.max ?? ''} placeholder={String(bounds.max)} />
      </label>
      <button type="submit" className="a2-btn a2-btn--line">
        Aplicar
      </button>
      {error && (
        <p className="a2-pf__e" role="alert">
          El mínimo no puede superar al máximo.
        </p>
      )}
    </form>
  );
}

/** Secciones de color, marca, segmento y precio dentro de la hoja «Filtrar» (después del talle). */
export function Atelier2FilterSections({ flt }: { flt: CatalogFiltersView }) {
  const [allColors, setAllColors] = useState(false);
  const [colorQuery, setColorQuery] = useState('');
  const { facets, selection, counts } = flt;
  const top = topColors(facets.colors, selection.colors);
  const colors = allColors ? searchOptions(facets.colors, colorQuery) : top;
  return (
    <>
      {facets.colors.length > 0 && (
        <fieldset className="a2-flt__g">
          <legend>Color</legend>
          {allColors && (
            <label className="a2-flt__q">
              <span className="a2-sr">Buscar color</span>
              <input type="search" value={colorQuery} placeholder="Buscar color" onChange={(e) => setColorQuery(e.target.value)} />
            </label>
          )}
          <Options opts={colors} selected={selection.colors} counts={counts?.colors} onToggle={(k) => flt.toggle('colors', k)} swatch />
          {allColors && colors.length === 0 && <p className="a2-muted">No hay colores con ese nombre.</p>}
          {(allColors || top.length < facets.colors.length) && (
            <button type="button" className="a2-flt__more" aria-expanded={allColors} onClick={() => { setAllColors(!allColors); setColorQuery(''); }}>
              {allColors ? 'Ver menos' : `Ver todos (${facets.colors.length})`}
            </button>
          )}
        </fieldset>
      )}
      {facets.brands.length > 0 && (
        <fieldset className="a2-flt__g">
          <legend>Marca</legend>
          <Options opts={facets.brands} selected={selection.brands} counts={counts?.brands} onToggle={(k) => flt.toggle('brands', k)} />
        </fieldset>
      )}
      {facets.segments.length > 0 && (
        <fieldset className="a2-flt__g">
          <legend>Segmento</legend>
          <Options opts={facets.segments} selected={selection.segment ? [selection.segment] : []} counts={counts?.segments} onToggle={(k) => flt.setSegment(selection.segment === k ? null : k)} />
        </fieldset>
      )}
      {facets.price && (
        <fieldset className="a2-flt__g">
          <legend>Precio</legend>
          <PriceForm flt={flt} />
        </fieldset>
      )}
    </>
  );
}

/** Chips de lo elegido (al lado del orden). Cada uno lo quita. */
export function Atelier2FilterChips({ flt }: { flt: CatalogFiltersView }) {
  const { facets, selection: sel } = flt;
  const label = (opts: FilterOption[], key: string) => opts.find((o) => o.key === key)?.label ?? key;
  const p = sel.price;
  const chips: Array<[string, string, () => void]> = [
    ...sel.colors.map((k): [string, string, () => void] => ['color', label(facets.colors, k), () => flt.toggle('colors', k)]),
    ...sel.brands.map((k): [string, string, () => void] => ['marca', label(facets.brands, k), () => flt.toggle('brands', k)]),
  ];
  if (sel.segment) chips.push(['segmento', label(facets.segments, sel.segment), () => flt.setSegment(null)]);
  if (p) chips.push(['precio', p.min !== null && p.max !== null ? `${formatPrice(p.min)} a ${formatPrice(p.max)}` : p.min !== null ? `Desde ${formatPrice(p.min)}` : `Hasta ${formatPrice(p.max ?? 0)}`, () => flt.setPrice(null)]);
  return (
    <>
      {chips.map(([what, text, remove]) => (
        <button key={what + text} type="button" className="a2-chip a2-chip--x" onClick={remove} aria-label={`Quitar ${what} ${text}`}>
          {text}
          <X aria-hidden="true" />
        </button>
      ))}
    </>
  );
}
