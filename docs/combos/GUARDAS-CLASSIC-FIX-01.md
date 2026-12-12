# Combos de productos y las guardas de CLASSIC-FIX-01

Fecha: 11/12/2026 · rama `feat/promociones-combos` (local, sin subir) · base de la rama: `1e14c36`.

> **Estado: entregado para revisión de Agus. NO está aprobado.**
> Nada de lo que sigue se da por aprobado: ni el ciclo de combos anotado en las guardas de cobros ni el
> registro de combos en `template-fin0`. Los dos se pueden revertir sin tocar la funcionalidad.

**Paquete de revisión** (todo en `docs/combos/`):

| Archivo | Qué es |
|---|---|
| `GUARDAS-CLASSIC-FIX-01.md` | Este documento: guardas de cobros (C-3 y D-4), pruebas e interruptores |
| `GUARDAS-CLASSIC-FIX-01.diff` | Diferencia completa de la rama en la guarda, el simulador y los tres archivos protegidos que toca |
| `GUARDA-TEMPLATE-FIN0.md` | La otra guarda de Classic («Classic no cambia»): qué se registró y qué quedó en rojo |
| `GUARDA-TEMPLATE-FIN0.diff` | Diferencia de esa guarda y de los archivos de Classic que la rama modifica |

**Qué tiene que mirar Agus para aprobar o rechazar:**

1. En `GUARDAS-CLASSIC-FIX-01.diff`, los tres archivos de cobro (`cart.ts`, `orders.ts`, `Checkout.tsx`):
   que cada cambio sea el que describe §2 y que no haya ninguno de más.
2. En el mismo archivo, `scripts/classic-fix-01-cobros.mjs`: que sólo se agregue una entrada a
   `CICLOS_APROBADOS`, que sus líneas sean las del punto 1 y que la función que compara no cambie.
3. §3: que las pruebas alcancen. La pregunta de fondo es si «sin combos el pedido es idéntico al de main»
   (paridad e interruptores) más las pruebas originales de CLASSIC-FIX-01 respaldan tocar cobros.
4. §2, tabla de `Checkout.tsx`: dos decisiones de negocio que quedaron en el código y conviene confirmar.
   La compra mínima y el descuento por medio de pago se miden **antes** del combo; y un combo que no se
   combina con cupones anula el cupón sólo en el medio de pago donde el combo aplica.
5. §6: los interruptores, y en particular que `combos.config.modo = 'off'` **no** apaga los combos.
6. `GUARDA-TEMPLATE-FIN0.md` §8, que tiene su propia lista.

Para rechazar las guardas sin tocar la funcionalidad: revertir `f878806` (ciclo de cobros) y `500a0ea`
(`template-fin0`). Las dos guardas vuelven a fallar como antes.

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

Repetidas completas el 11/12/2026 a la noche, después del registro en `template-fin0` y con el arnés de
interruptores agregado (el código de `src/` no cambió): los mismos resultados en todas. En esa corrida la
suite unitaria entera (`node --test scripts/*.test.mjs`, 34 archivos, con `PW_DEPS`) dio 470 pruebas:
468 bien, 1 mal (`template-fin0`, por los 15 archivos heredados de `main`) y 1 salteada (la parte de
navegador de `template-atelier2`, que necesita `ATELIER2_URL`).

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
| `e2e/combos/interruptores.mjs` (nueva) | Combos apagados de 12 formas, en Classic y tres plantillas, más el control con el combo vigente y el combo pausado con el checkout abierto (§6) | 238 de 238 |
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

Ya fallaban en `origin/main`. No se «arreglaron» regenerando nada. Actualizado el 11/12/2026 (noche); la
referencia local de `origin/main` avanzó a `3de43db` (PR #59).

### `scripts/turnstile-frame.test.mjs`

- No es una falla de código: el script corta en su línea 13 si falta la variable `PW_DEPS` (carpeta con
  Playwright). Con `PW_DEPS` apuntando a una instalación con Playwright da 33 bien y 0 mal, en la rama y
  en `origin/main`.
- Combos no toca ninguno de sus archivos. No está en los scripts de `package.json`; necesita red real a
  `challenges.cloudflare.com` y los puertos 8801 a 8803.
- `PW_DEPS` es la carpeta de una instalación que tenga Playwright (`<carpeta>/node_modules/playwright`) con
  Chromium, Firefox y WebKit. La tienda no lo tiene como dependencia; el repo exterior de ProCurva sí. Es
  la misma idea que `PW_DIR` en las pruebas de `e2e/`.
- Corrida del 11/12/2026 en la rama, con `PW_DEPS` apuntando al repo exterior: **33 BIEN · 0 MAL**
  (21 de encabezados y 4 por navegador en Chromium, Firefox y WebKit).
- Quedó un atajo en `package.json`, sin tocar la prueba:
  `PW_DEPS=<carpeta con Playwright> npm run test:turnstile-frame`. No lleva secretos: la clave de
  Turnstile del script es la clave pública de prueba de Cloudflare.
- En la corrida unitaria general (`node --test scripts/*.test.mjs`) pasa si `PW_DEPS` está definida y
  falla en su línea 13 si no. Sigue pendiente, y lo decide Agus: dejarla fuera de esa corrida o que se
  saltee con un mensaje claro, en una rama propia (la prueba es de F0.5, otro frente).

### `scripts/template-fin0.test.mjs` («Classic no cambia»)

Detalle completo en `GUARDA-TEMPLATE-FIN0.md`. Resumen:

- Compara cada archivo de Classic cambiado contra una lista de huellas aprobadas (`CLASSIC_APPROVED`).
  Fuera de lo aprobado: 15 en la base de la rama (`1e14c36`) y 21 en `origin/main` (`3de43db`), porque los
  PR #48 a #59 se integraron sin regularizar la lista. La rama llegaba a 35.
- Se registraron **sólo los 20 archivos propios de combos**, uno por uno y con su huella exacta (commit
  `500a0ea`, sujeto a revisión). No se tocó ninguna huella heredada ni el mecanismo.
- No se registraron `orders.ts`, `types.ts` ni `Checkout.tsx`: ya estaban en rojo en `main` por el PR #51
  y anotar su huella aprobaría ese cambio de paso.
- **Sigue en rojo** por los mismos 15 archivos que en `1e14c36`, ninguno de combos (listas idénticas).
  Eso se resuelve regularizando `main` en su propia rama (`fix/template-fin0-hashes` hoy cubre 2 de los
  15), con autorización de Agus. No hay conflicto entre esa rama y este cambio.

## 6. Interruptores: cómo se apagan los combos en la tienda

No hay una llave única, ni por empresa ni general. En la tienda los combos se apagan **combo por combo**, y
la tienda trata cualquier respuesta rara de la base como «sin combos».

| Llave | Dónde se cambia | Qué hace en la tienda | Prueba (`e2e/combos/interruptores.mjs`) |
|---|---|---|---|
| Combo pausado (`is_active = false`) | ERP, Promociones → Pausar; o SQL | La lectura no lo devuelve (filtro de la consulta y regla `anon_read_active_combos`); si llegara igual, la tienda lo descarta (`comboIsLive`) | I1 (no llega) e I10 (llega igual) |
| Sin publicar en la tienda (`apply_in_store = false`) | Formulario del combo; o SQL | Ídem (`liveCombos`) | I2 e I11 |
| Vigencia (`starts_at`, `ends_at`) | Formulario del combo | La fila llega y la tienda la descarta por fecha. Baja el motor, no aplica nada | I3 e I4 |
| Canal (`channel`) | Formulario del combo | Un combo de otro canal no aplica. Baja el motor, no aplica nada | I5 |
| Sin combos, o catálogo apagado (`companies.catalog_enabled = false`) | Ajustes de la tienda | La regla de lectura no entrega nada: lista vacía | I6 (lista vacía) |
| Tabla sin crear (migración `20261320` sin aplicar) | — | La lectura da 404: sin combos y sin errores | I7 |
| Lectura con error o sin permiso (`REVOKE SELECT … FROM anon`) | SQL | Cualquier error de lectura = sin combos | I8 (500) e I9 (403) |
| El motor no se puede descargar | — | La tienda sigue sin combos | I12 |
| Combo pausado con el checkout ya abierto | — | El servidor en modo estricto rechaza (`PC_COMBO_NO_VIGENTE`); la tienda avisa, vuelve a leer y el pedido sale sin combo | «pestaña vieja» |

En cada caso se comprobó, en Classic (los 12) y en Atelier, Distrito y Momentum (I1, I3 e I12): ninguna
pieza de combos ni la palabra «combo» en ficha, carrito lateral, carrito y checkout; `/combo/<slug>` dice
«Este combo ya no está disponible» y no deja armar nada; el pedido es idéntico campo por campo al del
código de `main`, no declara ningún combo y cobra precio lleno. El control con el combo vigente muestra
el combo y cobra $1.500 menos, así que la prueba distingue los dos casos.

**Lo que no es un interruptor.** `combos.config.modo` (`enforce` / `shadow` / `off`) no apaga los combos:
decide si el servidor rechaza, anota o no mira. En `off` y en `shadow` un pedido que declara un combo
pausado o con otro precio **entra**. Para apagar hay que pausar los combos y dejar `modo = 'enforce'`.
S3 tampoco es una llave de combos.

**Caminos que no cumplen «no se descarga el motor»**, sin efecto en precios ni en pantalla:

1. Vigencia y canal (I3, I4, I5): la consulta trae la fila, así que el motor baja y no aplica nada.
2. `/combo/<slug>` abierta a mano en una tienda sin combos: la página trae el motor en su propio código.
   Muestra «ya no está disponible». Evitarlo exige partir `ComboPage.tsx` en dos; no se hizo.
3. Una pestaña ya abierta no se entera de que el combo se pausó hasta recargar. La cubre el servidor en
   modo estricto (caso «pestaña vieja»); con `shadow` u `off` ese pedido entra al precio del combo.

**No verificado acá:** el lado del servidor se leyó en `20261320_combos_productos.sql` pero no se ejecutó
contra una base real (la regla de lectura anónima, `combos.verificar_pedido`, el trigger y sus modos). En
estas pruebas el servidor es simulado. Atelier 2 queda fuera: sólo existe en la vista previa de desarrollo.
