import { Link } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { useCombos } from '@/context/CombosContext';
import { usePromotions } from '@/context/PromotionsContext';
import { useComboCandidates, useComboLine } from '@/components/combo/ComboGroupPicker';
import { StoreImage } from '@/components/StoreImage';
import { comboTotals } from '@/lib/comboPurchase';
import { comboHeadline, type ComboRow, type ComboRowGroup } from '@/lib/comboTexts.mjs';
import { groupVariants, stockLeft } from '@/lib/comboPick';
import { formatPrice, mainImage } from '@/lib/utils';

// Sólo se ilustran duplas de prendas inequívocas. Las selecciones abiertas
// (categorías, más de dos piezas) se arman en la página compartida.
function usePiece(group: ComboRowGroup) {
  const { candidates, taken, isLoading } = useComboCandidates(group);
  const build = useComboLine();
  const product = candidates.length === 1 ? candidates[0] : null;
  const variant =
    product &&
    groupVariants(group, product, product.product_variants).find((v) => stockLeft(product.id, v, taken) > 0);
  const line = product && variant ? build(product, variant) : null;
  const photo = product && (variant?.image_url || mainImage(product));
  return { line, photo, isLoading, empty: !isLoading && !candidates.length };
}
function Pair({ combo }: { combo: ComboRow }) {
  const config = useStore();
  const { engine, categoriesByProduct } = useCombos();
  const { promotions } = usePromotions();
  const left = usePiece(combo.groups[0]),
    right = usePiece(combo.groups[1]);
  const link = useRef<HTMLAnchorElement>(null);
  const id = 'conjunto-' + combo.id;
  const { hash, key } = useLocation();
  const href = '/combo/' + combo.slug;
  const ready = !!(left.line && right.line);
  useEffect(() => {
    if (hash !== '#' + id || !link.current) return;
    const el = link.current;
    const handle = requestAnimationFrame(() => {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(handle);
  }, [hash, id, key, ready]);
  if (!engine || left.isLoading || right.isLoading) return null;
  if (
    !left.line ||
    !right.line ||
    !left.photo ||
    !right.photo ||
    left.line.product_id === right.line.product_id
  ) {
    return (
      <Link className="ga-other-combo" id={id} ref={link} to={href}>
        {combo.name} ·{' '}
        {left.empty || right.empty ? 'Sin unidades disponibles para completar otro conjunto' : 'Ver opciones'}
      </Link>
    );
  }
  const totals = comboTotals(
    [left.line, right.line],
    combo,
    {
      promotions,
      storeType: 'retail',
      combos: [combo],
      engine,
      accountMoneyAtCard: config.mpCuentaPriceMode === 'card',
      categoriesByProduct,
    },
    config,
  );
  // El precio se refiere a la combinación disponible mostrada. Las variantes
  // elegidas y los medios efectivos se recalculan en ComboPage y checkout.
  const photo = (src: string, name: string) => (
    <StoreImage
      src={src}
      alt={name}
      sizes="(max-width:680px) 50vw, 34vw"
      proporcionCaja={0.75}
      width={640}
      height={850}
    />
  );
  return (
    <Link id={id} className="ga-pair" ref={link} to={href}>
      {photo(left.photo, left.line.name)}
      <div>
        <small>Conjunto</small>
        <h2>{combo.name}</h2>
        <p>
          {left.line.name} · {right.line.name}
        </p>
        {totals.applies && totals.savings > 0 ? (
          <p className="ga-deal">
            <strong>{formatPrice(totals.pair.big)}</strong> · Ahorrás {formatPrice(totals.savings)}
            <small>Por separado {formatPrice(totals.full)}</small>
            <small>
              {[left.line, right.line]
                .map((it) => [it.color, it.size].filter(Boolean).join(' '))
                .filter(Boolean)
                .join(' + ')}
            </small>
          </p>
        ) : null}
        <span>Armar conjunto</span>
      </div>
      {photo(right.photo, right.line.name)}
    </Link>
  );
}
export default function Combos() {
  const { combos } = useCombos();
  return (
    <>
      {combos
        .filter((c) => c.slug)
        .map((c) =>
          c.groups.length === 2 && c.groups.every((g) => g.qty === 1) ? (
            <Pair key={c.id} combo={c} />
          ) : (
            <Link key={c.id} className="ga-other-combo" to={'/combo/' + c.slug}>
              {comboHeadline(c, formatPrice)}
            </Link>
          ),
        )}
    </>
  );
}
