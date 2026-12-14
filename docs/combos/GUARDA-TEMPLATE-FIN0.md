# Combos de productos y la guarda `template-fin0` («Classic no cambia»)

Fecha: 11/12/2026 · rama `feat/promociones-combos` (local, sin subir) · base de la rama: `1e14c36`.

> **Estado: sujeto a revisión de Agus. NO está aprobado.**
> El registro de combos en la guarda se hizo porque Agus pidió «revisar y actualizar justificadamente la
> guarda template-fin0, preservando todas las protecciones originales». Los comentarios del código dicen lo
> mismo: registro pedido, pendiente de su revisión. Si lo rechaza, se revierte el commit `500a0ea` y nada
> más cambia.

En una línea: se registraron en la guarda **sólo los 20 archivos propios de combos**, cada uno con su
huella exacta; **no se tocó ninguna huella heredada de `main`**; la guarda **sigue en rojo** por los mismos
15 archivos que ya fallaban en la base de la rama, y por ninguno de combos.

## 1. Qué protege la guarda

`scripts/template-fin0.test.mjs`, prueba «Classic no cambia: componentes, páginas, lib y contextos
intactos». Nació el 25/11/2026 (`959e6a4`, FIN0) para que el trabajo de plantillas no cambiara Classic «de
paso».

Cómo funciona:

1. Lista los archivos que cambiaron desde la base `6feaeac` en `src/components`, `src/pages`, `src/lib`,
   `src/context`, `src/hooks`, `src/App.tsx` y `src/main.tsx` (`git diff --name-only`).
2. Cada archivo cambiado tiene que estar en `CLASSIC_APPROVED` **con el SHA-256 exacto de su contenido**.
3. Cualquier archivo que no esté, o que esté con otro contenido, hace fallar la prueba y lo nombra.

No excluye carpetas ni admite comodines. Cada entrada de la lista corresponde a un cambio de Classic que
alguien miró: el comentario de arriba de la lista dice qué cambió, qué prueba lo respalda y cuándo lo
aprobó Agus. Cuando `main` recibió cambios sin actualizar la lista, se regularizó en ramas propias
(05/12 y 06/12), auditando archivo por archivo y sin regenerar.

Propósito: que ningún cambio en Classic llegue a producción sin que alguien lo haya revisado y anotado.

## 2. Cómo estaba

Archivos fuera de lo aprobado, reproduciendo la guarda sobre cada referencia (sin cambiar de rama):

| Referencia | Cambiados desde `6feaeac` | Fuera de lo aprobado |
|---|---|---|
| `1e14c36` (base de la rama, PR #55) | 89 | **15** |
| `origin/main` local (`3de43db`, PR #59) | 93 | **21** |
| rama de combos antes de este cambio (`f878806`) | 105 | **35** |

`origin/main` avanzó desde el documento anterior (que decía 19 en `55b24c4`): entró el PR #59 (filtros en
el link), que suma `listFilters.ts` y `ProductList.tsx`.

Los 35 de la rama eran: los 15 heredados de la base, más 20 propios de combos. Tres de los 15 heredados
(`orders.ts`, `types.ts`, `Checkout.tsx`) además los modifica combos.

## 3. Qué se registró: 20 archivos, uno por uno

En todos vale lo mismo: con la tienda sin combos vigentes Classic muestra y cobra lo mismo que `main`. Lo
respaldan tres pruebas en navegador con Supabase simulado, que comparan contra el código de la base
`1e14c36` extraído aparte:

- `e2e/combos/paridad.mjs`: 11 carritos × 3 variantes sin combos, pedido y texto del checkout idénticos;
- `e2e/combos/interruptores.mjs`: 12 formas de apagar combos; ficha, carrito, checkout y pedido idénticos;
- `e2e/combos/rendimiento.mjs`: sin combos no se descarga el motor.

### 3.1. Estaban en la lista y la rama los modifica (4)

La versión anterior de cada uno es **exactamente** la aprobada: en `1e14c36` su huella coincide con la de
la lista (por eso no figuran entre los 15 heredados). La nueva es esa más sólo las líneas de combos.

| Archivo | Cambio | Por qué no afecta a Classic sin combos | Prueba |
|---|---|---|---|
| `src/App.tsx` | +6: `CombosProvider` alrededor de la tienda y la ruta `/combo/:slug`, con la página en diferido | El proveedor hace una lectura que no frena nada; sin combos entrega una lista vacía. La ruta es nueva: ninguna ruta existente cambia | `rendimiento.mjs` N1 a N4; `interruptores.mjs` b |
| `src/components/CartDrawer.tsx` | +8/−2: las filas pasan por `withComboRows`; nota «Combo: …», sugerencias y renglón «Combos» | Sin combos `withComboRows` devuelve las mismas filas con `combo: null`; las tres piezas nuevas devuelven `null` | `cart-combos.test.mjs`; `interruptores.mjs` a (0 piezas en el carrito lateral) |
| `src/pages/Cart.tsx` | +8/−2: lo mismo en la página del carrito | Ídem | `interruptores.mjs` a y d (mismo texto que `main`) |
| `src/pages/ProductDetail.tsx` | +3: import y `<ComboProductHint>` después de la cuenta regresiva de la promo | Sin motor o sin combos el cartel devuelve `null`: el DOM de la ficha queda igual | `interruptores.mjs` d (mismo texto de la ficha que `main`) |

### 3.2. De Classic, no estaban en la lista porque no habían cambiado (2)

Idénticos a `6feaeac` hasta esta rama (`git diff 6feaeac 1e14c36` vacío para los dos).

| Archivo | Cambio | Por qué no afecta | Prueba |
|---|---|---|---|
| `src/hooks/useCartCoupon.ts` | +28/−12: después de las promos aplica los combos; el cupón se bloquea por modo de pago si un combo no se combina con cupones; devuelve `combos` | Sin combos usa `noCombos(priced)`: las mismas líneas (misma referencia), bloqueos en `false`; los subtotales y el descuento del cupón salen de la misma cuenta que antes | `cart-combos.test.mjs`; `paridad.mjs` p06 y p07 (cupón, y promo no acumulable con cupón) |
| `src/lib/cart.ts` | +21: `groupCartItems` junta en una fila los tramos de una línea partida por un combo | Sólo junta si algún tramo trae `combo`; sin combos ninguna línea lo trae. No toca `priceCartItems` ni `cartLineKey` | `cart-combos.test.mjs` («sin combos, el carrito agrupa igual que siempre»). Además su aporte está controlado línea por línea por `classic-fix-01-cobros.mjs` |

### 3.3. Archivos nuevos (14)

Ninguno reemplaza código de Classic. Los cinco primeros viajan en la carga inicial y no hacen cuentas; los
otros nueve se descargan aparte y sólo si la tienda tiene combos vigentes.

| Archivo | Qué es | Prueba |
|---|---|---|
| `src/context/CombosContext.tsx` | Una lectura de `ecommerce_combos` por empresa; pide el motor sólo si vino alguna fila; si la tabla no existe o la lectura falla, lista vacía | `rendimiento.mjs`; `interruptores.mjs` I7, I8, I9, I12 |
| `src/lib/comboLines.ts` | Lee lo que el motor dejó en cada línea (`combo`) para el pedido y el resumen; `noCombos()`. Sin fórmulas | `cart-combos.test.mjs` |
| `src/lib/cartComboRows.ts` | Nombre del combo y tachado por fila del carrito. Presentación | `cart-combos.test.mjs` |
| `src/components/combo/ComboProductHint.tsx` | Cartel de la ficha con enlace a la página del combo. No cambia el precio de la ficha | `plantillas.mjs` F; `interruptores.mjs` a |
| `src/components/combo/ComboCartSuggestions.tsx` | Sugerencias (lista en diferido) y renglón «Combos» del carrito | `plantillas.mjs` D y K; `rendimiento.mjs` N3 y N5 |
| `src/lib/cartCombos.ts` | Capa del carrito sobre el motor: arma su entrada, parte líneas en tramos, traduce la salida | `cart-combos.test.mjs`; `reglas.mjs` |
| `src/lib/comboPromotions.mjs` | El motor. Espejo byte a byte del ERP | `combo-engine.test.mjs`, `combo-promotions.test.mjs`; `check-combo-engine-mirror.mjs` |
| `src/lib/comboPromotions.d.mts` | Tipos del motor (espejo) | `tsc`; espejo |
| `src/lib/comboTexts.mjs` | Textos de combos (espejo) | `combo-texts.test.mjs`; espejo |
| `src/lib/comboTexts.d.mts` | Tipos de los textos (espejo) | `tsc`; espejo |
| `src/lib/comboPick.ts` | Qué prendas completan un grupo y con cuánto stock real | `plantillas.mjs` D y G (talle sin stock) |
| `src/components/combo/ComboSuggestionList.tsx` | Lista de combos a completar en el carrito | `plantillas.mjs` D; `combos.mjs` C2 y C3 |
| `src/components/combo/ComboGroupPicker.tsx` | Selector de producto, color y talle | `plantillas.mjs` D y G |
| `src/pages/ComboPage.tsx` | Página `/combo/:slug` | `plantillas.mjs` G; `combos.mjs` C4; `interruptores.mjs` b |

Que los cuatro archivos del motor estén en la lista suma un control: si alguien edita el espejo en la
tienda, falla esta guarda además de `check-combo-engine-mirror.mjs`.

## 4. Qué NO se tocó, y por qué

### 4.1. Tres archivos que combos modifica pero que ya estaban en rojo en `main`

| Archivo | En rojo en `main` por | Aporte de combos sobre la base |
|---|---|---|
| `src/lib/orders.ts` | PR #51, pack de modelos surtidos (`91603cd`); nunca estuvo en la lista | +29/−1 |
| `src/lib/types.ts` | PR #51, #52 y #55 (`91603cd`, `351561f`, `cfa063a`) | +24, sólo el campo opcional `combo` de `CartItem` y la interfaz `CartItemCombo` |
| `src/pages/Checkout.tsx` | PR #51 (`91603cd`) | +91/−33 |

La guarda aprueba **contenido completo**, no diferencias. Anotar la huella de estos tres aprobaría de paso
los cambios del PR #51 a #55, que son de otro frente y nadie revisó para esta lista. Por eso quedan como
están. No quedan sin control: el aporte de combos a `orders.ts` y `Checkout.tsx` (y a `cart.ts`) lo fija
línea por línea `classic-fix-01-cobros.mjs`, ciclo «Combos de productos» (ver `GUARDAS-CLASSIC-FIX-01.md`),
y `types.ts` sólo suma tipos.

Cuando `main` se regularice, estos tres se registran en la rama de combos con el mismo criterio de §3.1:
comprobar que la versión anterior es la que quedó aprobada y que la diferencia es la de la tabla. Las
huellas hay que calcularlas en ese momento, sobre el resultado de integrar `main`: `types.ts` también
cambió en `main` después de la base y se fusiona sin conflicto, así que su contenido final no es el de hoy.

### 4.2. Doce archivos que combos no toca

Heredados de `main`, sin cambios en la rama. No se regeneró ninguna huella.

| PR | Archivos |
|---|---|
| #48 y #49, galería de VIS-02 | `ProductGallery.tsx`, `StoreImage.tsx` |
| #50, «Powered by» | `storeConfig.ts` |
| #51, pack de modelos surtidos | `WholesalePurchasePanel.tsx`, `WholesalePricingContext.tsx`, `complementarios.ts`, `packs.ts` |
| #52 y #55, producto destacado | `CustomFeaturedProductSection.tsx`, `customSectionNode.tsx` |
| #53, mayorista sólo pack | `useHeaderNav.ts`, `useProducts.ts`, `productFilter.ts` |
| #54, «pack» en vez de «bulto» | `packs.ts` (también en #51) |

En `origin/main` hay seis más, que la rama todavía no tiene: `Hero.tsx`, `ChristmasSnow.tsx`,
`christmasSnow.css` y `christmasSnow.ts` (PR #56 a #58, nieve) y `listFilters.ts` y `ProductList.tsx` (#59).

## 5. Demostración

Salida de `node --test scripts/template-fin0.test.mjs` en la rama, después del registro:

```
archivos de Classic cambiados desde 6feaeac (fuera de lo aprobado o con otro contenido):
src/components/ProductGallery.tsx
src/components/StoreImage.tsx
src/components/WholesalePurchasePanel.tsx
src/components/header/useHeaderNav.ts
src/components/home/CustomFeaturedProductSection.tsx
src/components/home/customSectionNode.tsx
src/context/WholesalePricingContext.tsx
src/hooks/useProducts.ts
src/lib/complementarios.ts
src/lib/orders.ts
src/lib/packs.ts
src/lib/productFilter.ts
src/lib/storeConfig.ts
src/lib/types.ts
src/pages/Checkout.tsx
```

- Son 15. La lista es **idéntica** (`cmp`) a la que da la guarda sobre `1e14c36` con su propia lista.
  Ningún archivo de combos.
- Las otras 8 pruebas del archivo (logo, pasos de compra, guardas de plantillas) pasan: 9 pruebas, 8 bien, 1 mal.
- La guarda sigue cortando: con una línea agregada a `comboLines.ts`, `App.tsx`, `cart.ts` o
  `ComboGroupPicker.tsx` (uno por vez) pasa a 16 y nombra ese archivo. Los cuatro se restauraron.

Límite que ya tenía la guarda y no se cambió: un archivo nuevo **sin agregar a git** no aparece en
`git diff`, así que no lo ve hasta que se hace `git add`.

## 6. Protecciones que se conservan

- La prueba y la función que compara no cambiaron: mismo `git diff`, mismas carpetas, misma base.
- Ninguna entrada se quitó. Ninguna huella ajena a combos cambió.
- Sin comodines, sin carpetas excluidas, sin «saltear si…».
- Los comentarios dicen qué es de combos y que está pendiente de revisión; no dicen «aprobado por Agus».
- Diferencia del cambio: `GUARDA-TEMPLATE-FIN0.diff` (52 líneas agregadas, 4 quitadas, un solo archivo).

## 7. Cómo se compone con `fix/template-fin0-hashes` y con `main`

Probado en seco con `git merge-tree` (no cambia ramas ni el árbol de trabajo):

| Integración | Conflicto en la guarda | Fuera de lo aprobado después |
|---|---|---|
| rama + `fix/template-fin0-hashes` (`226b2a4`) | No | 13: salen `ProductGallery.tsx` y `StoreImage.tsx` |
| rama + `origin/main` (`3de43db`) | No | 21: los 15 más los 6 de #56 a #59 |
| las tres juntas | No | — |

- `226b2a4` cambia dos huellas (galería) en otras líneas del archivo; las entradas de combos se pusieron
  lejos de las heredadas para que la regularización de `main` no choque con este cambio.
- Al integrar `origin/main` sí hay un conflicto, pero en `package.json` y es anterior a este trabajo:
  `main` agregó `test:list-filters` en el mismo renglón donde la rama agregó `test:combos`. Se resuelve
  dejando las dos líneas.
- Nota del proyecto (VIS-03, decisión 4 del 11/12): `fix/template-fin0-hashes` queda aislada y no se
  actualizan las huellas de #50 a #55. Este cambio la respeta: no toca esas huellas ni esa rama.

## 8. Qué tiene que mirar Agus

1. `GUARDA-TEMPLATE-FIN0.diff`: que sólo haya entradas de combos y que ninguna huella ajena cambie.
2. §3: que los 20 archivos sean de combos y que la justificación de cada uno alcance.
3. §4.1: si está de acuerdo con dejar `orders.ts`, `types.ts` y `Checkout.tsx` sin registrar hasta que
   `main` se regularice. La alternativa es registrarlos ahora, lo que aprueba de paso el PR #51 a #55.
4. Si los cuatro archivos del motor (espejo del ERP) tienen que estar en esta lista: cada cambio del motor
   en el ERP va a exigir actualizar cuatro huellas en la tienda.
5. La guarda va a seguir en rojo en la rama hasta que se regularice `main`. Eso no lo resuelve combos.

Para rechazar: revertir `500a0ea`. La guarda vuelve a nombrar los 35 archivos.
