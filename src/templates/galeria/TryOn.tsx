import { VirtualTryOn, mapFashnCategory } from '@/components/VirtualTryOn';
import { useStore } from '@/context/StoreProvider';
import type { Product } from '@/lib/types';
export default function TryOn({
  image,
  product,
  categories,
}: {
  image: string;
  product: Product;
  categories: string[];
}) {
  const config = useStore();
  return config.slug && config.companyId ? (
    <VirtualTryOn
      garmentImageUrl={image}
      garmentName={product.name}
      garmentCategory={mapFashnCategory(categories)}
      storeSlug={config.slug}
      productId={product.id}
      companyId={config.companyId}
    />
  ) : null;
}
