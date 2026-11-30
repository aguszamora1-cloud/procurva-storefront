import type { CategoryInfo } from '@/hooks/useCategories';
import type { Product } from '@/lib/types';
import { useStore } from '@/context/StoreProvider';
import { SectionHeader } from '@/components/SectionHeader';
import { CategoryStripes } from '@/components/home/CategoryStripes';
import { CategoryEditorial } from '@/components/home/CategoryEditorial';

/**
 * Sección FIJA «Categorías» con diseño Franjas o Editorial
 * (settings.categories_section.layout).
 *
 * La usan Classic (CategoriesSection) y las plantillas, en lugar de su bloque
 * propio. Muestra TODAS las categorías visibles, en el orden de Diseño ›
 * Categorías: ahí el comercio ya elige cuáles se ven y en qué orden, así que no
 * se corta en 8 como la grilla. Las tarjetas son las mismas de la sección
 * personalizada (CategoryFeatureTile) y toman colores, tipografía y esquinas del
 * contenedor: en una plantilla, de su StoreSurface.
 */
export function CategoriesFeatureSection({
  categories,
  products,
  layout,
}: {
  categories: CategoryInfo[];
  products: Product[];
  layout: 'stripes' | 'editorial';
}) {
  const { sectionHeadings } = useStore();
  if (categories.length === 0) return null;
  return (
    <section className="mx-auto max-w-none px-6 py-8 md:py-16">
      <SectionHeader {...sectionHeadings.categories} linkTo="/categorias" linkText="Ver todas" />
      {layout === 'stripes' ? (
        <CategoryStripes categories={categories} products={products} />
      ) : (
        <CategoryEditorial categories={categories} products={products} />
      )}
    </section>
  );
}
