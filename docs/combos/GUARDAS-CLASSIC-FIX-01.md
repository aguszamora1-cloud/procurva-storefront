# Combos de productos y las guardas de CLASSIC-FIX-01

Fecha: 11/12/2026 · rama `feat/promociones-combos` (local, sin subir) · base de la rama: `1e14c36`.

Este documento responde al pedido de Agus: «Revisá los diffs completos y comprobá mediante pruebas
funcionales que no se rompan las correcciones originales. No regeneres hashes simplemente para obtener
pruebas verdes. Si están justificadas las modificaciones, documentá y actualizá las guardas preservando
su propósito.»

Resultado en una línea: los combos **sí** agregan lógica a tres archivos de cobro (no había forma de
aplicar un combo sin tocarlos), las correcciones de CLASSIC-FIX-01 **siguen funcionando** (probado en
navegador) y, sin combos vigentes, el checkout arma **exactamente el mismo pedido** que el código
anterior. Las guardas se actualizaron por su mecanismo previsto (registro de ciclo con el aporte exacto),
sin tocar ni aflojar ninguna prueba. El registro queda sujeto a la revisión de Agus antes de integrar.

## 1. Qué protege cada guarda

Las dos están en `scripts/classic-fix-01-c.test.mjs` (prueba 3) y `scripts/classic-fix-01-d.test.mjs`
(prueba 4), y usan `scripts/classic-fix-01-cobros.mjs`.

- **C-3 «la lógica de cobro no cambió en el Bloque C»**: 8 archivos (`Checkout.tsx`, `cart.ts`,
  `cartAmounts.ts`, `orders.ts`, `checkout.ts`, `tierPurchase.ts`, `coupons.ts`, `shipping.ts`).
- **D-4 «la lógica de cobros, pedidos, descuentos y precios no cambió en el Bloque D»**: 17 archivos
  (los anteriores más `cartCashLine.ts`, `cartCashRecovery.ts`, `promotions.ts`, `categoryTiers.ts`,
  `sizePrice.ts`, `utils.ts`, `CartContext.tsx`, `PromotionsContext.tsx`, `QuantityTierSelector.tsx`) y,
  aparte, que `useTierPurchase.ts` no cambie.

No comparan hashes de archivos: comparan **lo que la rama aporta** sobre `main` a esos archivos (líneas
agregadas y quitadas). Pasan en tres casos: la rama no los toca; el aporte es el de CLASSIC-FIX-01; o el
aporte coincide **línea por línea** con un ciclo registrado en `CICLOS_APROBADOS`. Su propósito es que
nadie cambie cobros, pedidos o precios «de paso»: cualquier cambio tiene que estar mirado y anotado, y
una sola línea de más vuelve a hacerlas fallar.

Fallaban en esta rama porque los commits `290e740` y `98d32d0` tocan `Checkout.tsx`, `cart.ts` y
`orders.ts`. Era el comportamiento correcto de la guarda: avisar.

## 2. Qué cambió en cada archivo y por qué no rompe las correcciones

De los 17 archivos protegidos la rama toca **tres**. Los otros 14 (y `useTierPurchase.ts`) quedan igual
(`git diff 1e14c36 -- <archivo>` vacío).

### `src/lib/cart.ts` (+21 líneas, 0 quitadas)

Sólo `groupCartItems`, que arma las filas que se muestran. Un combo puede partir una línea en tramos con
precios distintos (2 remeras + 1 short: una remera en el combo y otra a su precio); ese bloque nuevo
junta los tramos en **una** fila con la suma.

- Sólo junta si alguno de los tramos trae `combo` (condición agregada en esta revisión; antes juntaba
  cualquier par de líneas sueltas con la misma clave). Sin combos ninguna línea trae `combo`, así que el
  bloque no hace nada y cada línea es su fila, como antes.
- No toca `priceCartItems`, `cartLineKey` ni los grupos de curvas, packs y escalones.
- Respaldo: `scripts/cart-combos.test.mjs` («sin combos, el carrito agrupa igual que siempre»), paridad
  (§3) y `e2e/combos/reglas.mjs` W1 (curvas y packs viajan igual).

### `src/lib/orders.ts` (+29, −1)

- `import { comboOrderFields } from './comboLines'` (módulo liviano, sin el motor).
- Clase `ComboError` y su detección (`PC_COMBO_…` en el mensaje del servidor) **antes** de la de cupón.
  Sólo se activa si el servidor rechaza por un combo; los errores de cupón y stock siguen igual.
- `PriceBreakdown.combos?` opcional: el detalle por combo. No es otro renglón de la cuenta.
- `mapItems` pasa a exportarse (para probar el contrato) y cada línea agrega al final
  `...comboOrderFields(i, priceMode)`. Para una línea sin combo eso es `{}`: el objeto de la línea queda
  con los mismos campos y valores. Con combo agrega `combo_id`, `combo_group`, `combo_sets` y pisa
  `price_original` con el precio sobre el que se calculó el combo.
- No cambian `itemPrice`, `price`, `price_card`, los campos de curva/pack ni el armado del pedido.

### `src/pages/Checkout.tsx` (+91, −33)

Lo que cambió, en el orden del archivo:

| Cambio | Sin combos | Con combos |
|---|---|---|
| `pricedItems` pasa a llamarse `basePricedItems` (precios con promos, antes de combos) y `pricedItems = combos.items` | `noCombos()` devuelve el mismo arreglo (misma referencia): `pricedItems` es el de antes | las líneas con el combo aplicado, partidas en tramos |
| `baseCardSubtotal` / `baseCashSubtotal` = `sumCartSubtotals(basePricedItems)` | iguales a `cardSubtotal` / `cashSubtotal` | subtotales de antes del combo |
| Compra mínima: `evalMinOrder(..., baseCardSubtotal)` | mismo número | el mínimo se mide antes del combo, igual que en el carrito |
| `payLabel` se define más arriba (misma expresión, mismas etiquetas) | idéntico | el combo necesita saber el medio elegido |
| `cashDiscountPct`, `payment_discount`, `paymentDiscountDisplay`, `qtyDiscountDisplay` se miden sobre los subtotales base | mismos números | el descuento por medio de pago y el de cantidad no se mezclan con el del combo |
| `comboDiscount` y renglón «Combos −$X» | 0: el renglón no se pinta | ahorro del combo en el medio elegido |
| `appliedCoupon` se anula si hay un combo que no se combina con cupones en el medio elegido | `comboBlocksCoupon` es siempre `false`: igual que antes | el cupón no se suma a ese combo (como una promo no acumulable) |
| `totalForMode` mira el cupón por modo | mismo cupón y mismo mínimo que antes | el total de cada medio de pago dice la verdad aunque el combo valga con uno solo |
| `promo_discount` = lista − base + `comboDiscount`; `promo_name` suma el nombre del combo; `combos` en el desglose | mismos valores; la clave `combos` no se agrega | el desglose sigue cerrando: lista − promo − pago − cupón + envío = total |
| `promo_name` por línea (mensaje de WhatsApp) | `i.promo_name`, como antes | el nombre del combo en los tramos de combo |
| Manejo de `ComboError` | nunca ocurre | recarga los combos y pide revisar el total; el pedido no se registró |
| Nota «Combo: …» por fila y caja del cupón bloqueada por combo | no se pintan | a la vista |

Defectos encontrados en esta revisión y corregidos en el código (no en la guarda):

1. `totalForMode` usaba el cupón ya anulado por el combo del medio **elegido**: con un combo que no se
   combina con cupones y vale con un solo medio, el total que mostraba la tarjeta del otro medio salía
   sin el cupón. Ahora se evalúa por modo.
2. `groupCartItems` juntaba cualquier par de líneas sueltas con la misma clave; ahora sólo tramos de
   combo, para que sin combos el camino sea el de antes.
3. El motor de combos viajaba en la carga inicial y se ejecutaba aunque la tienda no tuviera combos.
   Ahora se descarga sólo si la tienda tiene combos; sin combos el checkout usa `noCombos()`, que
   devuelve las mismas líneas sin hacer cuentas.

## 3. Pruebas funcionales que lo respaldan

Todas con Supabase simulado (`e2e/classic-fix-01/mock.mjs`), nunca contra producción. Corridas sobre el
código final de la rama el 11/12/2026.

### Las correcciones originales, en navegador (pruebas de CLASSIC-FIX-01, sin modificar)

| Prueba | Corrección que cubre | Resultado |
|---|---|---|
| `e2e/classic-fix-01/pagos.mjs` | Bloque A: una sola regla para medios de pago y cuotas; el pie no anuncia lo que el checkout no cobra | 372 de 372 |
| `e2e/classic-fix-01/sellos.mjs` | Bloque B: sellos y franjas de confianza | 190 de 190 |
| `e2e/classic-fix-01/cierre.mjs` | Bloques C y D: precio con tarjeta sólo con tarjeta, pasos de compra, sin «Más elegido» | 326 de 326 |
| `e2e/classic-fix-01/visual.mjs` | Recorrido visual de Classic y plantillas | 695 de 695 |

Y las pruebas unitarias de los bloques (`scripts/classic-fix-01-{b,c,d,cobros}.test.mjs`): 41 de 41, con
C-3 y D-4 pasando por «ciclo aprobado: Combos de productos · precios y contrato del pedido».

### Paridad con el código anterior (`e2e/combos/paridad.mjs`, nueva)

Corre el mismo carrito y el mismo medio de pago en dos servidores (la rama y el código de la base
`1e14c36`, extraído con `git archive`) y compara **campo por campo** el pedido que recibe el servidor
simulado (`create_catalog_order_dedup`) y el texto del checkout a la vista. En la rama cada caso corre
tres veces: sin combos cargados, con la tabla `ecommerce_combos` sin crear y con un combo vigente que no
alcanza al carrito.

11 casos: transferencia, tarjeta, dinero en cuenta (a contado y a precio de tarjeta), efectivo, cupón,
promo automática no acumulable con cupón, promo por cantidad (tarjeta y contado), escalón «Lleva N» con
outfit, y mayorista con compra suelta, curva y pack.

Resultado: 77 de 77 (33 pedidos idénticos, 33 textos idénticos y 11 controles del caso). Lo único que se iguala antes de comparar es lo que cambia entre dos
pedidos cualesquiera: el `id` del pedido (UUID al azar del navegador), `attribution.captured_at` (hora) y
el puerto del servidor local dentro de `attribution.client.page`.

### Los combos, en navegador

| Prueba | Qué cubre | Resultado |
|---|---|---|
| `e2e/combos/combos.mjs` | Recorrido original de la funcionalidad | 88 de 88 |
| `e2e/combos/reglas.mjs` | Reglas (1+1, 2 remeras, 2+1, 2+2, una unidad nunca dos veces, quitar una prenda), contado contra tarjeta, combo atado a un medio, mayorista con curvas y packs, promo automática, promo por cantidad, cupón, outfit, «Lleva N», dos combos a la vez; en cada caso el desglose del pedido cierra | 79 de 79 |
| `e2e/combos/plantillas.mjs` | Classic, Atelier, Atelier 2, Distrito y Momentum, en escritorio y celular: ficha, carrito lateral, página del carrito, `/combo/:slug`, selector con stock real y checkout hasta el pedido | 428 de 428 |
| `e2e/combos/rendimiento.mjs` | Sin combos no se descarga el motor; una sola lectura; los productos no esperan a los combos | 15 de 15 |
| `npm run test:combos` | Motor, textos, carrito y contrato del pedido (unitarias) | 79 de 79 |

## 4. Cómo se actualizó la guarda

Por el mecanismo que ya tenía: una entrada nueva en `CICLOS_APROBADOS`
(`scripts/classic-fix-01-cobros.mjs`), «Combos de productos · precios y contrato del pedido», con el
aporte exacto de la rama a `cart.ts`, `orders.ts` y `Checkout.tsx` (141 líneas agregadas y 34 quitadas,
tal como las devuelve `git diff -U0`). No se tocó ninguna prueba ni la función que compara.

- El propósito se conserva: la rama pasa **sólo** con ese aporte exacto. Se comprobó agregando una línea
  de más a `src/lib/orders.ts`: C-3 y D-4 volvieron a fallar; al quitarla, pasan (25 de 25).
- A diferencia de los dos ciclos anteriores del registro (sólo presentación), éste agrega lógica de
  precios. Por eso el comentario de la entrada dice qué se comprobó y remite a este documento.
- La entrada dice que es el registro **pedido** por Agus el 11/12/2026 y que queda sujeto a su revisión:
  no se anotó como «aprobado» algo que todavía no leyó.
- Cuando la rama se integre a `main`, la entrada deja de usarse (la guarda compara contra `main`) y se
  puede retirar, como las anteriores.

Si después de esta fecha se vuelve a tocar alguno de los tres archivos en la rama, las guardas van a
fallar otra vez: hay que revisar el cambio, volver a correr §3 y actualizar el aporte.

## 5. Las otras dos pruebas en rojo (no son de combos)

Fallan igual en `origin/main` (`55b24c4`). No se «arreglaron» regenerando nada.

### `scripts/turnstile-frame.test.mjs`

- No es una falla de código: el script corta en su línea 13 si falta la variable `PW_DEPS` (carpeta con
  Playwright). Con `PW_DEPS` apuntando a una instalación con Playwright da 33 bien y 0 mal, en la rama y
  en `origin/main`.
- Combos no toca ninguno de sus archivos. No está en los scripts de `package.json`; necesita red real a
  `challenges.cloudflare.com` y los puertos 8801 a 8803.
- Propuesta (decide Agus): dejarlo fuera de la corrida unitaria general, o que se saltee con un mensaje
  claro cuando falta `PW_DEPS`, en una rama propia.

### `scripts/template-fin0.test.mjs` («Classic no cambia»)

- Compara cada archivo de Classic contra una lista de hashes aprobados (`CLASSIC_APPROVED`). Archivos
  fuera de lo aprobado: 15 en la base de la rama (`1e14c36`), 19 en `origin/main`, y más en esta rama.
- Causa en `main`: los PR #48 y #49 (galería e imágenes), #50 (configuración de tienda), #51 (panel
  mayorista, complementarios, checkout, tipos, pedidos, packs), #52 y #55 (producto destacado), #53
  (productos, navegación, filtro), #54 (packs) y #56 a #58 (nieve) se integraron sin regularizar la lista.
- Combos **agrava** el conteo, porque agrega y modifica archivos de Classic a propósito (el carrito, la
  ficha, el checkout y los componentes nuevos de combos). Eso es esperable: la funcionalidad vive ahí.
- Hay una rama local `fix/template-fin0-hashes` (`226b2a4`) que sólo aprueba la galería y las imágenes:
  deja 17 de los 19 de `main` sin resolver.
- Propuesta (no aplicada): 1) regularizar `main` en su propia rama, revisando #50 a #58 e incluyendo
  `226b2a4`, con autorización de Agus; 2) recién entonces agregar en la rama de combos un bloque «Combos
  de productos» con los hashes finales de sus archivos, revisados uno por uno. Hacerlo ahora obligaría a
  aprobar a ciegas 19 archivos que no son de combos.
