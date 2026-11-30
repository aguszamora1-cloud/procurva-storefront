import type { CategoryInfo } from '@/hooks/useCategories';
import type { Product } from '@/lib/types';
import { CategoryFeatureTile } from '@/components/home/CategoryFeatureTile';

/**
 * Diseño «Franjas»: una categoría por fila, con foto panorámica.
 *
 * Proporción 3:2 en el celular (una panorámica a 360 px de ancho quedaría como
 * una tira finita) y 12:5 desde tablet, con tope de alto para que en monitores
 * anchos una franja no ocupe la pantalla entera. Separación de 12 px, la misma
 * de la grilla de categorías.
 */
export function CategoryStripes({ categories, products }: { categories: CategoryInfo[]; products: Product[] }) {
  return (
    <div className="flex flex-col gap-3">
      {categories.map((cat) => (
        <CategoryFeatureTile
          key={cat.name}
          cat={cat}
          products={products}
          scale="large"
          boxClass="aspect-[3/2] w-full md:aspect-[12/5] md:max-h-[560px]"
        />
      ))}
    </div>
  );
}
