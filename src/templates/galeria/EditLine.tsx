import { useEffect } from 'react';
import { useProduct } from '@/hooks/useProduct';
import { useCartCoupon } from '@/hooks/useCartCoupon';
import { cartLineKey } from '@/lib/cart';
import type { CartItem, Product } from '@/lib/types';
import { stockLeft, takenUnits } from '@/lib/comboPick';
import { usePdp } from '../shared/commerce';
import { GalleryPrice } from './GalleryPrice';

type Props = { item: CartItem; remove: () => void; done: () => void };
export function EditLine(props: Props) {
  const { product, isLoading } = useProduct(props.item.product_id);
  if (isLoading) return <p role="status">Actualizando…</p>;
  return product ? <VariantPurchase product={product} {...props} /> : <p>Producto no disponible</p>;
}

// Reemplazo mediante una ficha breve. Conserva la cantidad y sólo quita
// la fila anterior al confirmar una selección válida. No desarma packs.
function VariantPurchase({ product, item, remove, done }: Props & { product: Product }) {
  const pdp = usePdp(product);
  const { pricedItems } = useCartCoupon();
  const others = takenUnits(pricedItems.filter((i) => cartLineKey(i) !== cartLineKey(item)));
  const variants = product.product_variants;
  const select = (id: string) => {
    const v = variants.find((x) => x.id === id);
    if (!v) return;
    pdp.setColorRaw(v.color ?? null);
    pdp.setSizeRaw(v.size ?? null);
  };
  useEffect(() => {
    select(item.variant_id);
    pdp.setUnits(item.qty);
  }, [item.variant_id, item.qty]);
  const v = pdp.variant;
  const ready =
    v &&
    v.id !== item.variant_id &&
    pdp.units === item.qty &&
    pdp.canAdd &&
    stockLeft(product.id, v, others) >= item.qty;
  return (
    <div className="ga-edit">
      <select
        aria-label="Nueva variante"
        value={v?.id ?? item.variant_id}
        onChange={(e) => select(e.currentTarget.value)}
      >
        {variants.map((x) => (
          <option key={x.id} value={x.id} disabled={stockLeft(product.id, x, others) < item.qty}>
            {[x.color, x.size].filter(Boolean).join(' / ')}
          </option>
        ))}
      </select>
      {ready && <GalleryPrice product={product} cls="ga-price" color={pdp.color} size={pdp.size} />}
      <button
        disabled={!ready}
        onClick={() => {
          if (ready) {
            remove();
            pdp.add();
            done();
          }
        }}
      >
        Confirmar cambio
      </button>
    </div>
  );
}
