# VIS-03 · Mostrador V2 funcional · informe H6–H8 y preparación para piloto

Rama local `feat/vis03-mostrador` (desde `e624012`). Sin push, sin PR, sin SQL, sin cambios en producción.
Mostrador queda **solo en desarrollo**: está en el catálogo de prueba (`dev/recipe/devCatalog.ts`) y se elige
con `VITE_DEV_RECIPE=mostrador`. No figura en `TEMPLATE_CATALOG` ni en `RECIPE_LOADERS` (C16 RG-13 lo exige)
y ninguna tienda lo puede activar.

## Veredicto

**Listo para piloto interno en desarrollo; no listo para activar en clientes** hasta cerrar los pendientes
de la última sección (Murcia sin probar, medir CLS en build de producción, decisión de producto sobre las
capacidades no soportadas). No apareció ninguna regresión comercial ni de privacidad.

## H6 · lógica común y Atelier 2 sin cambios

- Extraído a `core/` (puro) y `shared/` (hooks): `core/catalog/classic.ts` (filtros, orden y opciones de
  Classic), `core/pdp/below.ts`, `shared/usePdpView.tsx`, `shared/useCartPanel.ts`,
  `shared/useClassicCatalog.ts`, `shared/useHeroSlides.ts` (selección de banners, rotación y espera del
  primer pintado, copiada tal cual de Atelier 2). Classic, v1, `App.tsx` y `TemplateApp.tsx` sin tocar
  (`git diff e624012 -- src ':!src/templates'` vacío; C9 en verde).
- Encabezado: el documento ya no se achica cuando el encabezado se compacta (compensación de 62 px en
  escritorio, 4 px en celular).
- **Comparador de identidad A2 (C10)**, Rosario y Desde Abajo, control vs candidato, 1440 y 390:
  texto, estructura, píxeles (0), enlaces, línea de carrito y eventos del píxel **iguales en todas las
  pantallas**. Las 20 diferencias son de `scrollY` en los recorridos de listado y compra, y valen
  exactamente +62 (escritorio) y +4 (celular): es la compensación del encabezado, buscada.
- Batería A2 en navegador: filtros 41+24 OK (una falla por tiempo en la primera corrida, coincidió con
  otra medición en paralelo; repetida sola: 24/24), editor 16/16, producto destacado 30 OK + 1 aviso
  (puntos del carrusel, componente de Classic), privacidad 20/20.
- `template-atelier2` en navegador: falla por contraste 4,06 en la tarjeta «Shorts y bermudas» sobre su
  foto. **El control sin cambios falla igual (4,06)**: es la foto de la tienda, no una regresión.
- Contratos: `test:vis03a` 149/149, mutantes **374/374** (10 nuevos de C17: orden, talle con colores
  hermanos, bolsa propia, precio propio, texto comercial inventado, ficha común, CSS suelto y clases de
  Mostrador en otra plantilla, más un control).

## H7 · Mostrador con datos reales

Archivos en `src/templates/mostrador/`. Todo pasa por la lógica común: `usePdpView` (ficha, escalones,
promos), `useCartView`/`useCartPanel` (bolsa), `useClassicCatalog` (filtros y orden de Classic),
`PriceView` (precios), `useStoreHomeExtras` (secciones propias de la tienda). C17 impide calcular precios,
editar la bolsa o leer Supabase desde la plantilla.

- **Filtros**: categoría, talle (con colores hermanos, como Classic), color, precio, segmento (varios
  valores) y marca. Escriben los parámetros de Classic (`?talle=S`, `orden=precio_asc`): las URL viejas
  siguen valiendo.
- **Ficha**: precio de 24 px en escritorio y 22 px en celular, segunda línea «con tarjeta» desde la
  tienda, fotos por color, grilla de talles, barra fija en celular. El botón queda **con contorno mientras
  falta elegir** y se rellena cuando ya se puede agregar (como en el diseño aprobado).
- **Separación entre secciones**: 80 px en escritorio y 64 px en celular.
- **Pie**: columnas de políticas, categorías y la tienda; medios de pago dentro de «Medios de pago»
  (sin repetirse); preferencias de privacidad y «Powered by».
- **Tiendas probadas**: Rosario Sportwear y Las Popas. Recorrido completo en escritorio y celular:
  portada, catálogo, talle, orden, hoja de filtros, ficha (sin talle no agrega; con talle agrega y abre la
  bolsa), `/carrito` con enlace al checkout, barra fija, producto inexistente y búsqueda vacía.
  Las Popas: 13 colores, talle ÚNICO, agrega con color elegido ($175.000).
- **Comparación con el diseño aprobado** (capturas `-final-` de 1440 y 390): estructura, tipografía
  (Hanken Grotesk), grilla, chips y ficha coinciden. Diferencias que vienen de los datos reales y no se
  tocaron: barra superior, banner y nieve de la tienda; logo cuadrado con margen (el diseño usaba uno
  recortado; Atelier 2 muestra el mismo archivo); «Comprar ahora» y «Consultar por WhatsApp» porque la
  tienda los tiene prendidos; en Rosario el talle va antes que el color porque así lo ordena la tienda
  (Atelier 2 igual); botón «Filtrar» y buscador porque los filtros están prendidos.
- **Murcia: sin probar.** Ningún slug probado (`murcia`, `murciastore`, `murcia-store`) existe. Falta
  que Agus pase el slug.

## H8 · validación

| Comprobación | Resultado |
|---|---|
| Recorridos de compra, Chromium / WebKit / Firefox, escritorio y celular, Rosario y Las Popas | 12/12 OK (agrega, bolsa, `/carrito`, checkout, barra fija, estados de error) |
| Carrito y eventos contra Atelier 2 (y por C10, Atelier 2 = Classic) | Iguales: líneas completas, ViewContent/AddToCart con valor, y montos de `/carrito` con promo por cantidad (2 remeras: $60.716, ahorro $10.714, efectivo $42.500) |
| Privacidad y consentimiento (arnés de A.7b con selectores de Mostrador, tienda activada) | 20/20: sin elección, aceptar, modificar, revocar, rechazar, rutas excluidas (`/checkout`, `/resena`, cupón, búsqueda), host sin Clarity, vistas previas, fuentes |
| Contraste del texto de Mostrador (portada, catálogo, ficha, bolsa; dos tiendas) | Sin casos bajo 4,5 / 3 |
| Áreas táctiles de 44 px en celular | Mostrador cumple; quedan componentes de Classic: burbuja de WhatsApp y flechas de testimonios (40 px), puntos del carrusel de la ficha |
| WhatsApp sobre la barra fija | Corregido: la burbuja sube cuando está la barra |
| C8, build apagado (lo que sirve producción) | Idéntico byte por byte |
| Tamaño propio de Mostrador (build del host de recetas) | **14,8 KB gz JS** (presupuesto 35) y **5,5 KB gz CSS** (presupuesto 12) |
| Typecheck tienda y recetas | OK |
| CLS / LCP (servidor de desarrollo) | Catálogo y ficha: CLS 0. Portada: CLS 0 en 30/30 cargas aisladas; en la secuencia larga aparece a veces un corrimiento al llegar los banners (0,40–0,51). **Lo mismo pasa en Atelier 2 y en el control anterior a H6**: es una carrera compartida de la primera pintura de la portada, no de Mostrador. LCP 0,8–1,2 s en desarrollo (orientativo) |

## Capacidades no soportadas (documentadas, no inventadas)

- **Mayorista**: Mostrador no tiene modo mayorista; si la tienda vende mayorista, el armazón muestra el
  aviso y no se reemplaza a Classic.
- **Outfits**: no hay vista propia; el menú lleva a la de la tienda cuando existe.
- **Sellos de confianza** de Classic: ocultos a propósito (el diseño no los tiene).
- **«Cómo comprar»**: solo en la ficha (Classic no tiene sección de portada para eso).

## Pendientes antes de clientes

1. Slug de Murcia y su recorrido.
2. Medir CLS de la portada en un build de producción (la carrera de banners es compartida con Atelier 2).
3. Decidir si los componentes de Classic con menos de 44 px se tocan (fuera del alcance de Mostrador).
4. Decisión de producto sobre mayorista y outfits.
