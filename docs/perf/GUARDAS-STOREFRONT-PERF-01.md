# STOREFRONT-PERF-01 etapa 1 y las guardias de Classic

Fecha: 16/12/2026 · rama `feat/storefront-perf-01` (local, sin subir) · base: `78bb179` (main al 16/12, con combos #72).

> **Estado: APROBADO por Agus el 16/12/2026 y aplicado en la rama** (template-fin0 y vis03a C15).
> `check:classic-bundle` no se tocó (sección 7). Sin push, PR ni merge.

En una línea: la etapa 1 es **sólo de rendimiento**. Cambia cuándo se piden y se descargan las cosas; no cambia
**qué** se pide, **qué** se muestra ni **cómo** se ve. Medido contra las tiendas reales en celular y escritorio, el texto
visible es idéntico, las lecturas a Supabase son las mismas, no hay errores nuevos, el CLS sigue en 0 y no
aparecen parpadeos.

## 1. Qué guardias tocan la rama y cómo están en main

| Guardia | En `main` (78bb179) | En la rama, con lo aprobado |
|---|---|---|
| `test:template-fin0` («Classic no cambia») | **falla** por `src/components/combo/ComboGroupPicker.tsx` (combos #72 entró sin actualizar la lista) | falla **sólo** por ese mismo archivo |
| `test:vis03a` C15 EN-1 / EN-5 (entrada de recetas fuera de producción) | pasa | **pasa** |
| `check:classic-bundle` (C8, huella byte a byte del build) | **falla** (línea base anterior, 2c8c595) | falla; guardia sin tocar, diferencia atribuida en la sección 7 |

`ComboGroupPicker.tsx` es del frente de combos y **no se registra acá** (se regulariza en su propio frente).

Otras: `test:atelier2-identidad`, `test:cache` y `test:turnstile-frame` son arneses que necesitan parámetros o
`PW_DEPS`; terminan con «uso:» / «Falta PW_DEPS» igual en `main`. Todas las demás pruebas y chequeos (`typecheck`,
`check`, `check:opacity`, `test:tienda-temprana` y el resto de `test:*`) pasan en la rama.

## 2. template-fin0: los 4 archivos de Classic

Diff exacto: [`classic-4-archivos.diff`](classic-4-archivos.diff). Versión de partida de cada uno:

| Archivo | Huella en main | ¿Era la aprobada? | Cambio |
|---|---|---|---|
| `src/App.tsx` | `b1d38698…` | **sí**, exactamente (aprobada 15/12, LEG + H9) | +29 / −5 |
| `src/context/StoreProvider.tsx` | `065c998f…` | **sí**, exactamente (H9) | +13 / −5 |
| `src/context/FirstPaintContext.tsx` | `978e518b…` | sin cambios desde la base `6feaeac` | +5 / −1 |
| `src/lib/tiendaTemprana.ts` | (nuevo) | — | +97 |

### Por qué cambia cada uno

**`src/lib/tiendaTemprana.ts` (nuevo).**
- *Qué hace:* define `rpcDeLaTienda` (qué RPC resuelve la tienda para este host), la extrae tal cual de
  StoreProvider. También define `iniciarTiendaTemprana`, que la dispara desde el HTML, y `tomarTiendaTemprana`, que
  le entrega a StoreProvider esa respuesta.
- *Garantías:* es la misma función, con los mismos parámetros y la misma llave pública. Ante cualquier duda
  devuelve `null` y StoreProvider pide como siempre: no hubo pedido temprano, la función o los parámetros no
  coinciden, falló la red, la respuesta es un 5xx o no es JSON.
- *Errores 4xx:* se devuelven con la misma forma que supabase-js (`message`, `code`, `details`, `hint`).
- *Pruebas:* `test:tienda-temprana`, 6 pruebas.

**`src/context/StoreProvider.tsx`.**
- La RPC se elige con `rpcDeLaTienda()`, una sola fuente de verdad compartida con el pedido temprano. Antes era
  un ternario en línea con el mismo resultado.
- `load()` primero intenta `tomarTiendaTemprana` y, si da `null`, hace `supabase.rpc` como antes.
- La rama `if (!rpcResuelta) setStatus('not-found')` es inalcanzable: el host genérico ya salió antes con el
  mismo estado. Está solo para que TypeScript estreche el tipo.
- Caché, contraseña mayorista, «en construcción», Clarity y errores: el código posterior no cambia.

**`src/App.tsx`.**
- Los `lazy()` de las 5 páginas de entrada pasan a usar loaders con nombre; es el mismo `import()`.
- `precargarPaginaDeEntrada(location.pathname)` pide el chunk de la página de entrada mientras se resuelve la
  tienda, en vez de esperar a que `<Gate>` monte las rutas. El navegador lo baja una sola vez y `lazy()` reusa la
  misma promesa.
- Si falla, se ignora: `lazy()` lo vuelve a pedir y maneja el error como siempre.
- Las rutas, el Gate y los providers no cambian.

**`src/context/FirstPaintContext.tsx`.**
- La clase del contenido retenido pasa de `invisible opacity-0` a `invisible opacity-[0.01]`.
- Mientras está retenido no se ve nada: `visibility: hidden` y el cover opaco encima.
- Al destapar, el fade de 300 ms arranca en 0,01 en vez de 0. A la vista es igual; lo confirman las filmaciones
  de la sección 4.
- *Por qué:* Chrome descarta para el LCP lo que se pinta por primera vez con opacidad exactamente 0. Con el fade
  desde 0, una tienda cuyo contenido ya estaba listo al destapar quedaba **sin LCP ni FCP medidos**.
- *Medido en vivo:* Las Popas en escritorio dio sin LCP en 5 de 5 corridas en `main` y 5 de 5 en producción, y
  0 de 5 en la rama.
- *Además:* en Las Popas celular, `main` y producción reportan como LCP un `<h2>`, porque la foto del hero no
  cuenta. La rama reporta la foto, que es el pintado principal real.

### Bloque aplicado (commit 44d74e3)

Va al final de `CLASSIC_APPROVED` en `scripts/template-fin0.test.mjs`, después de `templatePreviewGuard.ts`:

```js
  // STOREFRONT-PERF-01 etapa 1 (16/12/2026, rama feat/storefront-perf-01, base 78bb179): pedido temprano
  // de la tienda (StoreProvider + lib/tiendaTemprana nuevo), precarga del chunk de la página de entrada
  // (App.tsx) y fade del gate desde opacidad 0,01 (FirstPaintContext). Sólo rendimiento: mismo texto, mismas
  // lecturas, sin errores ni parpadeos (docs/perf/GUARDAS-STOREFRONT-PERF-01.md). APROBADO por Agus el 16/12/2026.
  // App.tsx parte de b1d38698… y StoreProvider de 065c998f…, las dos aprobadas acá.
  'src/App.tsx': '381ca5788146d7feca56c6f69d54931b526d3a08999ded3e12e432dfd6e284c9',
  'src/context/FirstPaintContext.tsx': '62704ec8fcf4ede944a55bdb4595a912bcbd546127f2045c69f552743e1c4a82',
  'src/context/StoreProvider.tsx': 'c7116beba5258fee5d52d0240e1f702452930c36a4dded6c1a1886617e1a85af',
  'src/lib/tiendaTemprana.ts': 'd28124dd50be0c9eb137660e8476ce064580795c201d4dea3fb8b5d5badc40e0',
```

Con el bloque aplicado, la guarda queda en rojo solamente por `ComboGroupPicker.tsx`, igual que `main`. Si `main` cambia alguno de estos 4 archivos antes de integrar, las huellas se recalculan.

## 3. vis03a C15 (EN-1 y EN-5): `index.html`, `vite.config.ts`, `App.tsx`

Diff exacto: [`build-entrada.diff`](build-entrada.diff).

**Qué protegen.** Que la entrada de desarrollo de recetas (`vite.recipe.config.ts`, `dev/recipe`) y la marca
del arnés `__pcRecipeArnes` no lleguen al build de producción. Para eso exigen que esos archivos sean
**idénticos** a la base.

**Qué cambia la rama.**
- **`index.html`:** el marcador `<!-- arranque -->` y 4 `preconnect` (Supabase con y sin CORS, Google Fonts).
- **`vite.config.ts`:**
  - el plugin `arranqueEnLinea`, que empaqueta `src/arranque.ts` con esbuild y lo pega en línea donde está el
    marcador; si falta el marcador, el build falla. Toma las `VITE_*` del entorno que ya resolvió Vite;
  - `manualChunks` pasa de objeto a función para que `react-dom` vaya al chunk de vendors.
- **`App.tsx`:** lo descripto en la sección 2.

**Por qué no afecta lo que protege.** Ninguno de los tres archivos nombra recetas ni el arnés:
- `doesNotMatch(/recipe/i)` sigue pasando;
- nada importa `dev/recipe`;
- el build no usa `vite.recipe.config.ts`.

**Paso previo en el código de rendimiento (commit 1023666).** La primera versión pasaba `defineConfig({…})` a función y
reindentaba `vite.config.ts` entero: ninguna exclusión precisa podía cubrir eso. Se reescribió con el cambio mínimo
(5 bloques). El build con las banderas de producción es idéntico, archivo por archivo, al validado en vivo.

**Ajuste aplicado (commit 72b16e4).** Pares literales [texto en la rama, texto de la base], `PERF01` en
`c15-host.test.mjs`: 1 bloque en `index.html`, 5 en `vite.config.ts` y 1 en `App.tsx`.
- Cada bloque tiene que estar exactamente una vez y, devuelto a la base, el archivo tiene que ser la base **byte a byte**.
- Un cambio fuera de los bloques, o dentro de ellos, falla.
- Las demás aserciones de EN-1 a EN-5 (aislamiento de recetas) no se tocaron.
- Protección que se agrega: `src/arranque.ts` queda fijado con su contenido exacto, y la cadena de imports del script en
  línea, cerrada (arranque → tiendaTemprana → tenant).

## 4. Evidencia: A/B en vivo contra las tiendas reales

**Cómo se midió.** Banco `scripts/perf/ab-vivo.mjs`, con tres brazos y cada corrida en un Chrome nuevo:
- **A:** build local de `main` (`78bb179`).
- **B:** build local de la rama.
- **P:** producción tal cual.

**Condiciones.**
- En A y B el dominio real de la tienda se resuelve a un servidor HTTPS local con HTTP/2 y brotli.
  Supabase, imágenes y fuentes van a producción de verdad.
- A y B se construyeron con las mismas banderas de producción y las variables `VITE_*` del entorno local. Vite
  las carga dentro del proceso del build; nunca se copiaron ni se mostraron.
- Mismo freno de red y CPU para los tres brazos:
  - **celular:** 4G lenta de Lighthouse, 150 ms, 1,6 Mbps, CPU 4x;
  - **escritorio:** 40 ms, 10 Mbps.
- 5 corridas por brazo, página y perfil, con el orden de los brazos rotando; se informan medianas. Una corrida
  extra filmada por combinación no entra en las medianas.

**Cortes de medición y escrituras.** Se cortaron píxeles, Clarity, Edge Functions (`track-event`,
`storefront-track`, pedidos y pagos), `storefront_events`, las RPC de escritura y toda escritura que no sea una
RPC de lectura. Ninguna salió.

Tiempos en segundos. Entre paréntesis, producción (P).

| Perfil | Página | Tienda resuelta A→B | Pantalla de carga A→B (P) | LCP A→B (P) | CLS A/B | Errores A/B |
|---|---|---|---|---|---|---|
| celular | Rosario · inicio | 1,83 → 0,64 | 5,81 → **5,46** (6,08) | 8,82 → **6,96** (9,14) | 0 / 0 | 0 / 0 |
| celular | Rosario · ficha | 1,83 → 0,64 | 5,74 → **5,38** (6,00) | 6,80 → **6,42** (7,14) | 0 / 0 | 0 / 0 |
| celular | VR · inicio | 1,82 → 0,61 | 5,71 → **5,41** (6,04) | 7,22 → **5,90** (7,26) | 0 / 0 | 0 / 0 |
| celular | SL · productos | 1,83 → 0,58 | 4,20 → **3,85** (4,54) | 5,00 → **4,70** (5,32) | 0 / 0 | 0 / 0 |
| celular | Las Popas · inicio | 1,83 → 0,62 | 5,74 → **5,38** (6,02) | 5,93* → **5,61** (6,22*) | 0 / 0 | 0 / 0 |
| escritorio | Rosario · inicio | 0,63 → 0,37 | 1,58 → **1,33** (1,70) | 2,02 → **1,38** (2,12) | 0 / 0 | 0 / 0 |
| escritorio | Rosario · ficha | 0,62 → 0,39 | 1,80 → **1,60** (1,91) | 1,88 → **1,65** (1,99) | 0 / 0 | 0 / 0 |
| escritorio | VR · inicio | 0,63 → 0,40 | 1,71 → **1,44** (1,78) | 2,05 → **1,48** (2,14) | 0 / 0 | 0 / 0 |
| escritorio | SL · productos | 0,61 → 0,39 | 1,57 → **1,40** (1,71) | 1,88 → **1,68** (2,00) | 0 / 0 | 0 / 0 |
| escritorio | Las Popas · inicio | 0,61 → 0,41 | 2,36 → **2,07** (2,49) | **sin LCP** → **2,20** (**sin LCP**) | 0 / 0 | 0 / 0 |

\* En Las Popas celular, A y P miden como LCP un `<h2>`, porque la foto del hero no cuenta. B mide la foto.

**Otros resultados.**
- **Sin LCP:** A 5/50 corridas, P 5/50, B 0/50.
- **Peso transferido:** idéntico en A y B. P suma unos 46 KB porque el servidor de Vercel comprime con otro nivel.
- **Cantidad de pedidos:** B hace igual o menos que A. La diferencia está en los archivos de Google Fonts: Google
  responde en formatos distintos según la visita. Comprobado aparte, A y B piden la misma hoja y cargan las
  mismas tipografías y pesos (Inter y Montserrat 400–800).
- **Errores:** 0 errores de consola, 0 respuestas ≥ 400 y 0 pedidos fallidos en los tres brazos.
- **Control:** A da unos 0,3 s menos que P en todo, porque sirve local; la diferencia es pareja en todas las
  páginas, así que A representa a producción para comparar.

Archivos: `ProCurva/STOREFRONT-PERF-01-EVIDENCIA/vivo/` (`ab-vivo-resumen.json`, `ab-vivo-filas.jsonl`).

## 5. Gate y hero: pantallas incompletas, parpadeos, regresiones visuales

**Parpadeos.** Analizado con `scripts/perf/film-analisis.mjs` sobre la filmación de cada brazo:
- Antes de destapar, los tres brazos muestran siempre exactamente 2 estados: blanco y después la pantalla de
  carga. No hay ningún cuadro intermedio ni salto entre la pantalla del Gate y el cover del primer pintado.
- La pantalla de carga nunca vuelve a aparecer después de destapar: 0 en 150 corridas.

**Contenido a medio cargar al destapar.**
- No hay esqueletos visibles al destapar (0 en todas las corridas).
- La cantidad de imágenes en pantalla todavía sin bajar es la misma en A, B y P en cada página.

**Hero en escritorio.** La foto está completa al destapar en 5/5 corridas en los tres brazos.

**Hero en celular.** En Rosario, VR y Las Popas la foto **no** está completa al destapar en ninguno de los
brazos: A 1/15, B 0/15 y P 0/15 corridas con la foto completa.
- *Qué pasa:* el gate llega a su tope de 3,5 s antes de que termine una imagen de catálogo de hasta 1,9 MB.
- *Qué se ve:* durante cerca de un segundo, el color de fondo del hero con la foto completándose de arriba
  hacia abajo. Tiras: `vivo/tiras/celular_*.png`.
- *Origen:* **ya pasa hoy en producción** y la rama no lo introduce. Lo achica: en el mismo momento relativo, B
  ya muestra más foto, porque la pide antes.
- *Arreglo de fondo:* P1 (copias livianas de las imágenes de catálogo) y P3 (que el gate no espere la foto
  completa). Ninguna de las dos se empezó.

**Diferencias en la imagen final.** Comparación píxel a píxel de la captura final entre A y B:
- 0 % a 1,1 % de píxeles distintos. Es lo mismo que separa A de P, y viene de la nieve animada y del carrusel.
- Rosario escritorio dio 93 %: en la captura de A ya estaba abierto el popup «10% OFF en tu primera compra» y en la
  de B todavía no. El popup sale por demora desde que se monta, así que es una cuestión de cuándo se tomó la foto.
  La paridad funcional comprueba que a los 15 s está en los dos, con el mismo texto.

**Paridad funcional.** `scripts/perf/paridad-funcional.mjs`, sin freno, en las 5 páginas y en una tienda
inexistente:
- **Texto visible:** idéntico entre A y B al destapar, a los 15 s (con el popup) y después de navegar a una
  ficha.
- **Lecturas a Supabase:** las mismas, por función o tabla y cantidad.
- **Errores:** 0 en A y en B.
- **Ficha tras el clic:** se ve igual o antes en B.

  | Tienda | A | B |
  |---|---|---|
  | Rosario inicio | 979 ms | 911 ms |
  | Rosario ficha → otra ficha | 310 ms | 312 ms |
  | VR | 1017 ms | 688 ms |
  | SL | 994 ms | 710 ms |
  | Las Popas | 924 ms | 695 ms |

- **Tienda inexistente:** da el mismo resultado en los dos.

## 6. Qué NO cambia

- Motor de imágenes VIS-02: sin cambios.
- Plantillas, combos, Demo Express y VIS-02: sin cambios.
- Checkout, carrito, pagos, pedidos, consentimiento, Clarity, popup y precios: sin cambios.
- La llave que viaja en el script en línea es la misma llave pública que ya viajaba dentro del bundle.

## 7. Cierre del 16/12: guardias, mutantes y comparación final contra main

### classic-bundle: por qué no se regraba

La línea base es de `2c8c595` y `main` ya difiere en 82 archivos. Regrabarla aprobaría de paso cambios ajenos (entre
ellos, combos), y `--escribir` sólo lo permite con el código igual a la base común de toda la suite. Queda para un
frente propio.

Lo que sí se probó (`scripts/perf/atribuir-bundle.mjs`, módulo por módulo, plantillas apagadas y prendidas): de 2002
módulos, la diferencia entre `main` y la rama es exactamente:
- los 4 archivos de la sección 2 e `index.html`;
- una regla de CSS agregada: `.opacity-\[0\.01\]{opacity:.01}`;
- React DOM, el runtime de JSX y scheduler pasan del chunk de la app al de vendors, con el mismo código. Desaparecen dos
  envoltorios que generaba la forma de objeto de `manualChunks` (comprobado aplicando sólo ese cambio sobre `main`).

### Las guardias siguen detectando cambios no autorizados

| Arnés | Resultado |
|---|---|
| `test:vis03a-mutantes` (387 de antes + 15 de PERF-01) | 402/402 |
| `scripts/perf/mutantes-fin0.mjs` (lista exacta de archivos marcados) | 11/11 |

### Classic, Mostrador, carrito, combos y checkout

Builds de producción de `main` y de la rama, con Supabase simulado (nada llega a producción):

| Prueba | Resultado |
|---|---|
| `scripts/perf/recorrido-compra.mjs`: portada → pedido con combo, Classic y Mostrador, celular y escritorio | 56/56 iguales a `main` |
| `e2e/combos/paridad.mjs`: pedido campo por campo, 11 casos de pago, cupón, promo y mayorista | 77/77 |
| `e2e/combos/interruptores.mjs` | 238/238 |
| `e2e/combos/combos.mjs` | 124/124 |
| `e2e/combos/reglas.mjs` | 79/79 |
| `e2e/combos/selector.mjs` | 138/138 |
| `e2e/combos/plantillas.mjs` | 180/182, mismos resultados que `main` (Atelier 2 sólo existe en el servidor de desarrollo) |
| `test:turnstile-frame` con `PW_DEPS` | 33/33 |

### Separación de los cambios

- **Rendimiento:** 619bfe7 (etapa 1) y 1023666 (`vite.config.ts` mínimo, mismo build).
- **Guardias:** 44d74e3 (template-fin0) y 72b16e4 (vis03a C15).
- **Bancos, pruebas propias y documentos:** el resto.
