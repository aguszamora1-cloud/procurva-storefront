import type { CategoryInfo } from '@/hooks/useCategories';
import type { Product } from '@/lib/types';
import { editorialPlan, type EditorialDesktopSlot, type EditorialMobileSlot } from '@/lib/categoryLayouts';
import { CategoryFeatureTile } from '@/components/home/CategoryFeatureTile';
import { tamanoDeEditorial } from '@/lib/fotoTamanos';

// Proporción ancho/alto de cada caja (las mismas de las clases de abajo), para el `sizes` de las tarjetas chicas.
const PROPORCION_CEL: Record<EditorialMobileSlot, number> = { lead: 4 / 5, half: 3 / 4, wide: 3 / 2 };
const PROPORCION_ESC: Record<EditorialDesktopSlot, number> = { lead: 21 / 9, half: 4 / 3, third: 4 / 5, wide: 12 / 5 };

// Clases literales para que Tailwind las vea en el build. Celular: grilla de 2
// columnas; desde tablet: grilla de 6 (una fila de dos = 3+3, de tres = 2+2+2).
const MOBILE_CLASS: Record<EditorialMobileSlot, string> = {
  lead: 'col-span-2 aspect-[4/5]',
  half: 'col-span-1 aspect-[3/4]',
  wide: 'col-span-2 aspect-[3/2]',
};
const DESKTOP_CLASS: Record<EditorialDesktopSlot, string> = {
  lead: 'md:col-span-6 md:aspect-[21/9] md:max-h-[680px]',
  half: 'md:col-span-3 md:aspect-[4/3]',
  third: 'md:col-span-2 md:aspect-[4/5]',
  wide: 'md:col-span-6 md:aspect-[12/5] md:max-h-[560px]',
};

/**
 * Diseño «Editorial»: la primera categoría (la que el comercio puso primera)
 * grande arriba y el resto debajo, de a dos; si quedan en número impar, la
 * última fila lleva tres en escritorio. El reparto sale de editorialPlan
 * (lib/categoryLayouts), que tiene su propia prueba.
 */
export function CategoryEditorial({ categories, products }: { categories: CategoryInfo[]; products: Product[] }) {
  const plan = editorialPlan(categories.length);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
      {categories.map((cat, i) => {
        const slot = plan[i];
        const grande = slot.desktop === 'lead' || slot.desktop === 'wide';
        return (
          <CategoryFeatureTile
            key={cat.name}
            cat={cat}
            products={products}
            scale={grande ? 'large' : 'small'}
            sizes={grande ? undefined : tamanoDeEditorial(slot.mobile, slot.desktop)}
            proporcionCaja={Math.min(PROPORCION_CEL[slot.mobile], PROPORCION_ESC[slot.desktop])}
            boxClass={`${MOBILE_CLASS[slot.mobile]} ${DESKTOP_CLASS[slot.desktop]}`}
          />
        );
      })}
    </div>
  );
}
