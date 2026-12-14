# VIS-03 · Mostrador V2 · cierre final para piloto

Rama local `feat/vis03-mostrador` (sobre `af02e24`). Sin push, sin PR, sin SQL, sin cambios en producción.
Mostrador sigue **solo en desarrollo**: no está en `TEMPLATE_CATALOG` ni en `RECIPE_LOADERS` y ninguna
tienda lo puede aplicar. No registré, publiqué ni activé nada.

Evidencia completa (capturas, JSON y registros de cada corrida, scripts de medición):
`ProCurva/VIS03-MOSTRADOR-CIERRE-EVIDENCIA/` (fuera del repo, 207 MB).

## Veredicto

**APTO PARA PILOTO** minorista, con los riesgos residuales de la última sección. Los cinco puntos del
pedido quedan cumplidos:

| Punto | Resultado |
|---|---|
| 1. CLS ≤ 0,10 en build de producción | **Cumplido.** Peor valor 0,001 en las 192 mediciones del build final. Antes: hasta 0,405 |
| 2. Controles táctiles de 44 px | **Cumplido** en Mostrador, sin tocar Classic. Solo quedan los nombres de producto, que tienen un blanco equivalente grande |
| 3. Validación visual contra V2-B final | **Estructura y dirección conservadas.** Las diferencias vienen de los datos de cada tienda; hay dos observaciones visuales sin tocar |
| 4. Mayorista y outfits | Siguen sin soporte, sin opciones falsas. El registro las excluye y esas tiendas siguen con Classic |
| 5. Pruebas finales | Todas en verde. Un caso de privacidad falló 1 vez de 6 por una carrera de Classic (ver riesgos) |

No hubo regresión comercial ni de privacidad.

## 1 · CLS

### Cómo medí

- **Build compilado** en modo producción con datos reales: el host de recetas con `VITE_DEV_RECIPE=mostrador`.
  El build lo sirve un servidor estático que reproduce las cabeceras de caché de Vercel para `/assets`.
- **Tiendas:** Rosario Sportwear y Las Popas.
- **Cargas:**
  - frías (contexto nuevo);
  - calientes (recarga con caché);
  - recorrido hasta el pie;
  - la secuencia donde aparecía el salto (`/productos` → `/`);
  - navegación interna: portada → catálogo → ficha → portada.
- **Valor:** la peor ventana de sesión, como web-vitals.
- **Pantallas y anchos:** portada, catálogo, ficha y carrito, en 1440 y 390 px.
- **WebKit y Firefox no tienen la API `layout-shift`:** la consulté en los tres motores y solo Chromium la expone. Para esos dos
  motores usé un proxy geométrico (`ms-cls-proxy.mjs`):
  - cada cuadro registra la posición en pantalla de los bloques de la portada;
  - solo cuenta un bloque que se ve (sin `visibility:hidden`, opacidad mayor a 0,05, sin la pantalla de carga encima)
    y que se mueve sin que cambie el scroll;
  - lo validé contra Chromium: detecta los mismos saltos de antes y es más estricto que la API.

### Causa

En la portada, mientras cargaban los banners, `shared/useHeroSlides` mostraba la portada única de la configuración
como respaldo. Al llegar los banners cambiaba de imagen, el bloque se achicaba a 34 px mientras bajaba la nueva y después
crecía a 522 px. Eso empujaba «Nuevos ingresos» y «Destacados» 488 px hacia abajo.

Pasaba sobre todo al entrar desde `/productos`, con la tienda ya en caché: ahí la portada se pinta antes de
tener los banners.

Línea de tiempo en celular (alto del banner): 697 → 34 → 522 px; corrimiento de 0,404 en `div.ms-native`.

### Arreglo (sin tocar Classic ni las v1)

- **`shared/useHeroSlides.ts`:** mientras los banners cargan no devuelve imágenes. La plantilla muestra su espacio
  reservado hasta tener la lista definitiva. El resultado final es el mismo de siempre (misma regla de banners, de
  portada única y de rotación); cambia solo el estado intermedio.
- **`mostrador/Home.tsx` y `mostrador.css`:** la pila de imágenes de la portada conserva el alto del espacio reservado
  (`data-wait`, proporción 2,2 en escritorio y 1 en celular) hasta que llega la primera imagen.
- **Atelier 2 usa el mismo hook.** Comparador de identidad C10 entre un control (el hook de `af02e24`) y la rama, en
  portada, catálogo y categoría, 1440 y 390 px: texto igual, estructura igual, **0 píxeles distintos**.

### Antes y después

| Escenario | Antes (`af02e24`) | Después |
|---|---|---|
| Chromium, secuencia `/productos` → `/`, celular, primera corrida (6) | 0,401 · 0,118 · 0,405 · 0,405 · 0,405 · 0,118 | 0,000 en todas |
| Chromium, misma secuencia en condiciones idénticas, en serie y sin carga paralela (8 + 8 por lado) | celular: 2/8 en 0,118; escritorio ≤ 0,002 | 0/16; peor 0,000 |
| Proxy en tres motores, 6 cargas por ancho (`cls/sonda-y-proxy-antes-despues.txt`) | Chromium 1/6 y 2/6 · WebKit 1/6 y 1/6 · Firefox 3/6 y 4/6 (escritorio y celular) | 0/36 |
| Build final, Chromium: 4 pantallas × frío y caliente, secuencia y navegación interna, Rosario y Las Popas, 1440 y 390 (192 mediciones) | — | peor **0,001** (Las Popas, entrar a una ficha en escritorio) |
| Matriz intermedia «después», Chromium/WebKit/Firefox, ambas tiendas (432 mediciones) | — | ninguna sobre 0,10 (peor 0,053, la franja de Classic) |

**Las Popas, carga fría del celular:** 1 carga de 2 dio 0,053 por la franja de categorías de Classic
(`CategoryFeatureTile`). La versión anterior da exactamente lo mismo, no lo trajo Mostrador y queda bajo
0,10. En el build final dio 0,000 en las 6 cargas de esa portada (3 frías y 3 calientes).

**LCP** (orientativo: local, sin limitar la red, contra Supabase e imágenes reales; mediana del build final):

| Carga | Valor |
|---|---|
| Fría | 1,3–1,9 s (Rosario) y 1,6–2,7 s (Las Popas) |
| Caliente | 0,7–0,8 s |

## 2 · Accesibilidad táctil (celular, 390 px)

Barrido de todo control visible (`ms-tactil.mjs`) en:
- portada;
- menú;
- catálogo y hoja de filtros;
- ficha;
- carrito con una prenda;
- pie.

**Corregido, todo con CSS de Mostrador dentro de su consulta de celular:**

| Control | Antes | Ahora |
|---|---|---|
| Flechas de testimonios (carrusel compartido, que las baja a 40 px) | 40 | 44 |
| Chips de talle de la hoja de filtros | 34–39 de ancho | 44 |
| «Quitar» de la bolsa | 37 de ancho | 44 |
| Enlaces del pie (p. ej. «TikTok») y miga «Inicio» | 30–38 de ancho | 44 |
| «Escribinos por WhatsApp» (preguntas frecuentes, Classic) | 40 de alto | 44 |
| «No sé mi código postal» (calculadora de envío, Classic) | 18 | 44 |
| «¿Tenés un cupón?» (bolsa, Classic) | 20 | 44 |
| «Agregar mi nombre» (newsletter, Classic) | 20 | 44 |
| «Ver todas» de la franja de categorías (Classic, Las Popas) | 19 | 44 |

**Componentes de Classic:**
- Los controles de componentes de Classic se agrandan **solo dentro de `.ms`** (selectores por destino del enlace o por
  ícono). Los componentes de Classic no cambiaron.
- **Corrección del informe H6–H8:** la burbuja flotante de WhatsApp mide 56 px, no 40. Los 40 px eran las flechas de testimonios.

**Queda, y cumple por excepción de blanco equivalente (WCAG 2.5.5):**
- **Nombre del producto en tarjetas y en la bolsa (18–35 px de alto):** la foto de arriba lleva al mismo producto con un
  blanco grande.
- **Etiqueta del buscador (1 × 1):** es para lectores de pantalla y no es un blanco; el campo mide 44.

**Resultado del barrido final:** cero controles bajo 44 px en las dos tiendas, salvo esos equivalentes.

**Contrato C17 nuevo:** «controles táctiles de 44 px». Lo cubren 4 mutantes: flechas, chips, controles compartidos y alto
reservado.

## 3 · Validación visual contra V2-B final

**Capturas** de página completa, maqueta y real lado a lado (en `capturas/`):
- pantallas: portada, categoría, catálogo, ficha, carrito y pie;
- anchos: 1440 y 390;
- tiendas: Rosario y Las Popas.

Ejemplos:
- `lado-rosario-portada-1440.png`
- `lado-rosario-ficha-1440.png`
- `lado-rosario-portada-390.png`
- `lado-popas-carrito-390.png`

**Coincide con la dirección aprobada:**
- **Base visual:** una sola familia (Hanken Grotesk), celda neutra detrás de las fotos, grilla de 4 y 2 columnas.
- **Tarjetas y ficha:**
  - en las tarjetas, precio en efectivo primero y con tarjeta debajo, más la cantidad de colores;
  - en la ficha, precio de 24/22 px, grilla de talles, botón con contorno mientras falta elegir y bloques plegables.
- **Bolsa y pie:** bolsa con resumen, y pie de cuatro columnas con políticas, medios de pago y categorías.

**Diferencias que vienen de los datos de cada tienda (no se tocaron):**
- banner, barra superior y nieve de la tienda;
- orden y nombre de las secciones: «Nuevos ingresos» y «Destacados» en lugar de «Lo más vendido», y las categorías
  donde las puso la tienda;
- bloque de newsletter, que Rosario y Las Popas tienen prendido;
- «Comprar ahora» y «Consultar por WhatsApp» en la ficha;
- fotos por producto.

**«Cómo comprar»:** la maqueta lo muestra en la portada, pero Classic no tiene esa sección de portada, así que solo aparece en la ficha. Es
la regla de no inventar.

**Observaciones visuales sin tocar** (no rediseñé; quedan para tu revisión):
1. **«Preguntas frecuentes»** usa el componente compartido de Classic, con título en mayúsculas y centrado. La maqueta
   lo dibuja en dos columnas con título en minúscula. Igualarlo exige restilar un componente común dentro de Mostrador.
2. **Las Popas, pie en celular:** la tienda tiene un texto de cambios y devoluciones muy largo y en dos columnas queda
   una columna angosta y muy alta. Una columna por fila en celular lo resolvería.

## 4 · Compatibilidad comercial

- **Paridad con Atelier 2 en builds compilados** (y Atelier 2 = Classic por C10):
  - mismas líneas de carrito, montos y eventos ViewContent/AddToCart con valor;
  - casos: remera, remera, chomba y la promo «2 remeras»;
  - promo: **$60.716, ahorro $10.714, efectivo $42.500**, idéntico en escritorio y celular.
- **Stock:** talle sin stock deshabilitado («Talle L, sin stock»); sin talle no agrega.
- **Mayorista:** `stores: ['retail']` en el catálogo de prueba. El registro (`gate.ts`) no monta Mostrador en una
  tienda mayorista y, si se llegara a montar, el armazón muestra «Mostrador no está disponible para tiendas mayoristas».
  No hay modo mayorista falso.
- **Outfits:** fuera de las capacidades declaradas. El registro no monta Mostrador en una tienda que usa outfits (sigue
  Classic). En las demás, el menú lleva a la vista de la tienda cuando existe. No hay vista de outfits propia.
- **El piloto minorista no depende de ninguna de las dos.**

## 5 · Pruebas finales

| Prueba | Resultado |
|---|---|
| Compra en Chromium, WebKit y Firefox, escritorio y celular, Rosario y Las Popas (build compilado) | **12/12**: agrega, bolsa, `/carrito` con total y checkout, barra fija, producto inexistente, búsqueda vacía. Las Popas: 13 colores, talle ÚNICO, $175.000. Los avisos de Firefox son de la cookie `__cf_bm` del almacenamiento de imágenes en localhost, no errores de la tienda |
| Precios, stock, promociones, carrito y checkout | Paridad sin diferencias (sección 4) |
| Privacidad y consentimiento (build con Clarity) | Mostrador **20/20 en 5 de 6 corridas** (las últimas 4, también con carga en paralelo). Atelier 2 20/20 en 4/4. La falla única está en riesgos |
| Contratos `test:vis03a` | **151/151** (2 contratos nuevos de cierre) |
| Mutantes | **380/380** (6 nuevos: respaldo del banner, alto reservado en escritorio y en celular, flechas, chips y controles compartidos) |
| `template-atelier2` (estático) y `atelier2-guards` | 6/6 (1 omitida) y 4/4 |
| Typecheck tienda y recetas | OK |
| C8, build de producción apagado (lo que sirve a los clientes) | **Idéntico byte por byte (36 archivos)** |
| Classic, v1, `App.tsx`, `TemplateApp.tsx` | Sin cambios contra la base de la rama (`3de43db`) |
| Atelier 2 (C10, control vs rama) | Sin diferencias |
| Tamaño propio de Mostrador | **14,8 KB gz JS** (antes 14,8) y **5,7 KB gz CSS** (antes 5,5). Presupuesto: 35 y 12 |

**Murcia:** sigue pendiente; ningún slug probado existe (`murcia`, `murciastore`, `murcia-store`).

## Riesgos residuales

1. **Aviso de privacidad tapado por el popup de newsletter (Classic, carrera de tiempos).**
   - **Qué pasó:** en 1 de 6 corridas, con la máquina cargada por la matriz de CLS, el popup se abrió antes de que el aviso se
     registrara como abierto y su fondo tapó «Rechazar».
   - **Por qué no es una fuga:** Clarity no se pidió (no había consentimiento), así que la privacidad no se violó. Pero el
     aviso quedó tapado hasta cerrar el popup.
   - **De dónde viene:** de `NewsletterPopup` + `AvisoPrivacidadGestor`, compartidos con Classic. No los toqué. Atelier 2 usa los
     mismos.
   - **Arreglo propuesto, fuera de este alcance:** que el aviso, al abrirse, cierre o posponga un popup ya visible.
   - Captura: `privacidad/priv-final/aviso-celular.png`.
2. **Espacio reservado del banner con red muy lenta.** Si la primera imagen tarda más que la espera máxima del primer
   pintado (3,5 s), la portada se muestra con el alto reservado y se ajusta al llegar la imagen. Puede haber un salto
   único y chico (de 390 a 522 px en celular). No se vio en ninguna medición.
3. **La rama está atrás de `main`** (combos y otros PR integrados después). Antes del PR hay que traer `main` y repetir
   C8, C9, C10 y esta batería.
4. **«Más vendidos» sin desempate en la RPC (R16-c):** dos tarjetas vecinas pueden cambiar de lugar entre cargas.
   También afecta a Classic.
5. **Las dos observaciones visuales** de la sección 3 (preguntas frecuentes y pie largo de Las Popas).
6. **Murcia sin probar.**

## Pasos exactos para activar un piloto (NO hechos; cada uno con tu OK)

Hoy ninguna tienda puede ver Mostrador: el registro de la tienda no está conectado a `App.tsx`, el catálogo
público está vacío y el servidor no lo permite. Esto queda del hito H9 del plan:

1. **Elegir la tienda piloto.** Debe ser minorista, sin outfits activos y no mayorista. Rosario (`rosariosportwear`) es la
   más probada.
2. **Traer `main` a la rama** y repetir la batería: C8 a C10, `test:vis03a`, mutantes, recorridos, privacidad y CLS.
3. **Registrar `mostrador@1`:**
   - pasar la entrada de `dev/recipe/devCatalog.ts` a `src/templates/registry/catalog.ts` con estado `piloto`;
   - copiar el archivo byte a byte al espejo del ERP (`templateCatalog.ts`; lo verifica `check-template-catalog-mirror`);
   - grabar su huella en `template-catalog.lock.json`, porque una versión publicada es inmutable;
   - sumar `mostrador: () => import('../mostrador/recipe')` a `RECIPE_LOADERS`;
   - actualizar C16 (RG-3/RG-13 hoy exigen catálogo vacío) con tu OK.
4. **Conectar el registro al montaje de la tienda.** Que `App.tsx` resuelva la referencia de plantilla de la empresa con
   `resolveRecipe` + `recipeGate` y monte `RecipeApp`; si no, Classic.
   - Toca `App.tsx`, que está protegido por la huella de `template-fin0`.
   - Va en un PR propio, con la huella nueva aprobada por vos.
5. **SQL del catálogo y capacidades (E2, lo aplicás vos):**
   - permitir `mostrador@1` solo para la empresa piloto (`plantilla_permitida`);
   - guardar la referencia en la configuración de su tienda.
   - Un archivo por corrida, con verificación previa y posterior.
6. **Interruptor S3 en modo estricto** para esa empresa (E0).
7. **PR a `main`** con pruebas y revisión. Integrar solo con tu aprobación explícita. Nunca `vercel --prod`.
8. **Seguimiento del piloto:**
   - CLS y LCP reales (Clarity o Vercel Analytics);
   - eventos AddToCart y Purchase contra Classic;
   - pedidos y conversión;
   - revisar a las 24 h y a los 7 días.

## Volver a Classic

- **Para esa tienda (inmediato, sin deploy):** con tu OK, quitar o anular su referencia de plantilla en la configuración, o
  sacarla de la lista permitida (`plantilla_permitida`). La próxima carga monta Classic, porque sin entrada válida
  `resolveRecipe` devuelve `null`.
- **Automático:** si el registro no puede leer las capacidades de la tienda, o la tienda pasa a usar outfits o modo
  mayorista, `recipeGate` no monta Mostrador y la tienda sigue en Classic.
- **Para todas:** pasar la entrada a `retirada` en el catálogo (nadie nuevo la elige) o quitar la receta de
  `RECIPE_LOADERS`, por PR. Classic no cambia en ningún paso: C8 garantiza que su build es el mismo.
- **El carrito no se pierde al volver:** usa la misma clave (`procurva_storefront_cart_v1`) y las mismas líneas que
  Classic.
