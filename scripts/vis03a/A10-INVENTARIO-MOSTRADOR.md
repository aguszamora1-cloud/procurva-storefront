# A.10 · Inventario para Mostrador V2 (12/12/2026)

Qué ya existe y Mostrador puede usar tal cual, qué es sólo del aspecto de Atelier 2 y qué falta construir. Estado: rama local `feat/vis03a10-paridad`, desde `52141aa` (A.9). Es sólo inventario: Mostrador V2 no está implementada.

## 1. Núcleo reutilizable (`src/templates/core/`): lógica pura, sin React

Mostrador lo usa sin copiarlo. Cada archivo tiene contrato propio y mutantes.

| Archivo | Qué resuelve | Contrato |
|---|---|---|
| `catalog/view.ts` | Parámetros del listado (`?q`, `?categoria=` repetido, `?seccion`, `?orden`, `?talle`); resolución de categorías como Classic; búsqueda en nombre, SKU, marca y descripción; orden implícito del listado con fijados de portada; «nuevos» con fijados; A-Z, menor y mayor precio; agotadas al fondo; talles con stock | C11, C12, C2 (P11) |
| `catalog/filters.ts` | Facetas color, marca, segmento y precio; lectura y escritura en la URL (`precio_min`/`precio_max`, lectura del `precio` viejo); conteos por opción; chips | C12 |
| `catalog/paged.ts` | «Ver más» y restauración del scroll al volver de la ficha | C11, R17 |
| `cart/rows.ts` | Líneas del carrito (promos, combos, escalones), totales y «unidades» | C4 |
| `chrome/menu.ts`, `chrome/footer.ts` | Menú real (promos, enlaces externos, seguimiento), pie (políticas, contacto, redes, medios de pago, «Powered by», aviso de privacidad) | C14 |
| `facts/facts.ts` | Qué promesas puede mostrar la tienda (cuotas, envío) sólo si el comercio las respalda | C3 |
| `home/plan.ts` | Orden de las secciones de la portada, cantidad por sección, encabezados y «Ver todo» | C2 (P9) |
| `palette/colors.ts` | Paleta derivada de los colores del comercio con contraste AA garantizado | C5 |
| `pdp/buy.ts` | Paso de compra (elegir talle, comprar, sin stock) y su versión por escalones | C4 |
| `states/page.ts` | Carga, error, vacío y «no existe» de cada página | C14 |

## 2. Capa compartida reutilizable (`src/templates/shared/`): React, sin aspecto

| Pieza | Para qué la usa Mostrador |
|---|---|
| `useCatalogView`, `useCatalogFilters`, `useCatalogSection` | Listado, categoría, búsqueda y sección con los mismos resultados que Classic (A.10) |
| `usePaged`, `usePageState` | Paginado y estados de página |
| `useChrome` (`useMenu`, `useFooter`, `useOutfitsJump`) | Encabezado y pie con datos reales |
| `useBuy`, `TierPicker` | Compra y escalones mayoristas en la ficha |
| `Price.tsx` (`PriceView`, `catalogSortPrice`) | Precio de lista, tachado, transferencia y el precio con el que se ordena |
| `ClassicExtras.tsx` | WhatsApp, extras y reseñas de la ficha, avisos del carrito: los mismos de Classic |
| `StoreContent.tsx` | Barras superiores, secciones nativas (testimonios, newsletter, etc.), superficie y tinta. **Congelado:** se usa, no se modifica |
| `commerce.ts` | `cardHref`, `isSoldOut`, `sizesInStock`, `usePdp`, `useTplPrice`, `useHero`, `buyAction`… **Congelado** (lo usan las v1) |
| `usePrivacy`, `storeFacts`, `ui.tsx` (`useOverlay`, `useScrolled`, `useCartView`, `StoreMark`, `useFitText`) | Privacidad, pasos de compra del comercio, hojas y capas, logo |
| `recipe.ts` | Forma de una receta: fuentes, secciones exclusivas y opcionales, componentes |

Infraestructura que ya funciona y Mostrador hereda sin tocar:
- **Host:** `host/RecipeApp.tsx` (rutas, guardas de ruta, aviso de privacidad, Clarity, fuentes con `useRecipeFonts`).
- **Registro:** `registry/catalog.ts` (ficha, estados `piloto`/`disponible`/`retirada`, capacidades), `recipes.ts` (carga diferida) y `gate.ts` (compatibilidad: tipo de tienda y capacidades usadas).
- **Entrada de desarrollo:** `dev/recipe` (`npm run dev:recipe`).

## 3. Exclusivo de Atelier 2 (`src/templates/atelier2/`): no se reutiliza

Es aspecto, no lógica. Mostrador escribe los suyos.

- `Card.tsx`, `Rail.tsx`, `Hero.tsx`, `Home.tsx`, `Catalog.tsx`, `Categories.tsx`, `Filters.tsx`, `Choices.tsx`, `Product.tsx`, `Cart.tsx`, `Chrome.tsx`, `atelier2.css`.
- `palette.ts`, `colors.ts`, `facts.ts`, `options.ts`, `recipe.ts`: adaptadores finos sobre el núcleo; los de Mostrador tendrían la misma forma.
- **Ojo con dos archivos grandes:** `Product.tsx` (759 líneas) y `Cart.tsx` (295) todavía orquestan lógica en el componente (galería, selección de variante, bloques opcionales de la ficha; cupón y envío gratis del carrito). Para no copiarla, antes de la ficha y el carrito de Mostrador conviene extraerla a `shared/` (por ejemplo `usePdpView` y `useCartPanel`), con su contrato.
- **Encabezado:** la compactación de Atelier 2 cambia el alto del documento (−62 px en escritorio). Es la causa de la diferencia de scroll medida en A.10 y de R-A6b-1. Mostrador no debe repetirla: reservar el alto del encabezado (prueba de piezas en H6).

## 4. Contratos y arneses que Mostrador hereda

- **Contratos:** C2 (matriz de paridad), C3 (promesas respaldadas), C4 (misma línea de carrito y eventos que Classic), C5 (contraste AA), C8 (producción idéntica con plantillas apagadas), C11/C12 (catálogo y filtros contra Classic), C14 (menú, pie y estados), C15 (host y privacidad), C16 (registro). Hoy prueban Atelier 2; para Mostrador hay que sumar su receta a los que recorren recetas (C2, C3, C5, C15, C16).
- **Arneses de navegador:** paridad comercial (el de A.10 todavía está en el área temporal de la sesión: conviene pasarlo a `scripts/vis03a/` antes de H7), `atelier2-filtros-recorridos`, `atelier2-portada-editor`, `producto-destacado`, `recipe-privacidad`, `atelier2-identidad`, `atelier2-portada-medicion`. Los nombres dicen «atelier2», pero casi todos reciben la dirección del servidor y sirven para cualquier receta. `template-atelier2.test.mjs` tiene reglas de aislamiento propias del kit: para Mostrador haría falta su equivalente.

## 5. Brechas para Mostrador (no existen hoy)

| Brecha | Por qué importa | Dónde |
|---|---|---|
| `parts/` (piezas estructurales: barra de búsqueda, tarjeta cuadrada con datos, rieles densos, filtros laterales, carrito en hoja) | Mostrador es la primera receta que no es Atelier 2; sin piezas, se copia | H6 |
| Talle como en Classic (cualquier color, varios valores, sin mayúsculas) | Hoy el núcleo filtra por tarjeta y un solo valor (regla de A.5a). En Mostrador, con filtros laterales, la diferencia se ve | Decisión antes de H7 |
| Filtros prendidos por defecto | En Atelier 2 están apagados (sólo `?pc_dev_a2_filtros=1` en desarrollo); en Mostrador son parte del diseño | Opción de la receta |
| Segmento múltiple | Classic acepta varios; el núcleo, uno | Junto con talle |
| Outfits | Capacidad declarada (`outfits`), sin pieza ni pruebas reales | H8, con especificación |
| Mayorista | La plantilla no se monta en mayorista (P19); el filtro y orden por precio mayorista no están diseñados | Fuera de Mostrador V2 |
| Desempate de «más vendidos» en la RPC (D-H2) | El riel no debe cambiar entre cargas | Cola de SQL, antes de H9 |
