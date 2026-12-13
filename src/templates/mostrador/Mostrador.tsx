/**
 * Mostrador V2 (referencia visual: maqueta V2 final aprobada, VIS-03).
 *
 * Plantilla comercial directa: fotos sobre celda neutra, una sola familia
 * (Hanken Grotesk), precio en efectivo primero y con tarjeta debajo, filtros de
 * Classic a la vista. Sólo se monta en la entrada de desarrollo del host de
 * recetas (VITE_DEV_RECIPE=mostrador, catálogo de prueba de dev/recipe). No está en
 * el registro de plantillas: ninguna tienda puede aplicarlo.
 *
 * Piezas:
 *   Chrome.tsx   encabezado, menú de celular, buscador, pie (con la paleta del comercio).
 *   Home.tsx     portada con la visibilidad y el orden del editor.
 *   Catalog.tsx  listado con los filtros de Classic (categoría, talle, color, precio,
 *                segmento y marca) y sus mismas URLs.
 *   Product.tsx  ficha (usePdpView: la misma lógica que Atelier 2 y Classic).
 *   Cart.tsx     bolsa lateral y página /carrito (useCartPanel).
 * Sin lógica comercial propia: todo sale de los hooks compartidos.
 */

import type { ReactNode } from 'react';
import type { TemplateKit } from '../TemplateApp';
import { useStoreType } from '@/context/StoreProvider';
import { MostradorShell } from './Chrome';
import { MostradorHome } from './Home';
import { MostradorCatalog } from './Catalog';
import { MostradorProduct } from './Product';
import { MostradorCartPage } from './Cart';
import './mostrador.css';

function MostradorNotice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="ms-wrap ms-notice">
      <h1>{title}</h1>
      {children}
    </section>
  );
}

/** Mostrador no se monta en tiendas mayoristas (la ficha mayorista es la de Classic). */
function MostradorRoot({ children }: { children: ReactNode }) {
  if (useStoreType() === 'wholesale') return <MostradorNotice title="Mostrador no está disponible para tiendas mayoristas" />;
  return <MostradorShell>{children}</MostradorShell>;
}

export const mostradorKit: TemplateKit = {
  Shell: MostradorRoot,
  Home: MostradorHome,
  Catalog: MostradorCatalog,
  Product: MostradorProduct,
  Cart: MostradorCartPage,
  Notice: MostradorNotice,
  fontsHref: 'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600&display=swap',
};
