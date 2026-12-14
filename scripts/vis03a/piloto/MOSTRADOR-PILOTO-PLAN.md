# Mostrador V2: preparación del piloto (14/12/2026)

Rama `feat/vis03-mostrador`. Main `9d480f9` integrado localmente con el commit de merge del 14/12 (ver punto 2), sin push. Nada de lo que sigue está publicado, aplicado ni ejecutado.

## 1. Qué quedó hecho en la rama (commit 6531d3d)

- **El aviso de privacidad manda sobre el popup del newsletter.** Mientras el aviso de Clarity está en pantalla, el popup de Mostrador queda oculto: `.ms-nlpop` con `display: none` vía `html:has(section[data-pc-aviso-privacidad])`. El cambio está solo en `templates/mostrador`, sin tocar Classic, las v1 ni el host. Cuando el aviso se cierra, el popup sigue su curso normal.
  - **Prueba:** `ms-priv-popup.mjs` dio 30/30 en Chromium, WebKit y Firefox, escritorio y celular. Cubre primera visita rápida y lenta, rechazo, aceptación, revocación desde el pie con teclado, elección ya hecha y host sin Clarity.
  - **Resultado:** cero muestras con el popup y el aviso juntos y cero controles tapados.
  - **Control sin el arreglo:** fallan 2 de los 5 casos, con 32 a 56 muestras superpuestas.
- **Preguntas frecuentes en dos columnas** (maqueta V2-B): título y bajada a la izquierda, lista a la derecha con líneas y «+/–». En celular quedan en una columna.
- **Pie móvil:** una política de más de 140 caracteres ocupa todo el ancho, con medida de 62ch. En Las Popas el pie pasó de 1286 a 1265 px y no quedan huecos.
- **Contratos:** suma 2 tests C17 nuevos y 6 mutantes.
  - test:vis03a 153/153, mutantes 386/386, tsc y typecheck:recipe OK.
  - C8 apagado: idéntico (36 archivos).
  - Flujos 6/6 y paridad de precios con Atelier 2 idéntica.
  - CLS máximo 0,001.
- **template-fin0 8/9:** la falla viene de PRs de main posteriores a la huella 6feaeac. La rama no cambió ningún archivo de Classic, v1, App ni TemplateApp contra 3de43db.

## 2. Integración de main y combos: HECHA (local, 14/12)

- **Base nueva:** `origin/main` `9d480f9` (25 commits, combos #62 y siguientes) integrado en la rama con un merge local. Fuera de `src/templates/mostrador`, la receta y las protecciones de vis03a, la rama no difiere de main: `src/lib`, `pages`, `components`, `context`, `hooks`, `App.tsx`, `main.tsx`, `TemplateApp.tsx` y las v1 quedan iguales a main.
- **Conflictos resueltos (5):**
  - `package.json`: scripts de la rama más el control espejo del motor de combos de main;
  - `templates/shared/cartRows.ts`: sigue reexportando `core/cart/rows`;
  - `core/cart/rows.ts`: recibe `withComboRows` y el campo `combo` de main;
  - `templates/shared/ClassicExtras.tsx`: importaciones de ambos lados y `ComboCartSuggestions` dentro de `TemplateCartComplementary`;
  - `templates/atelier2/Cart.tsx` y `Product.tsx`: lado de la rama más el ahorro por combos, «Elegí cómo comprar» y el texto «Agregar N a la bolsa».
- **Host de recetas:** `RecipeApp.tsx` suma `CombosProvider` y la ruta `/combo/:slug` (página de Classic, igual que TemplateApp).
- **Mostrador usa el motor real de combos, sin cálculos propios:**
  - ficha: `TierPicker` con `useTplPurchase` («Elegí cómo comprar»: unidades, escalones y combos) y la hoja del combo;
  - `CouponPdpLine` en lugar de la insignia vieja;
  - bolsa: la nota «Combo: …» por línea y el renglón «Combos −$…» con `comboSavingsShown`;
  - sugerencias de combo en el carrito;
  - página `/combo/:slug`;
  - estilos dentro de `mostrador.css` con la tinta de V2-B.
- **Protecciones actualizadas con OK de Agus (14/12):**
  - BASE de contratos a `9d480f9`;
  - C15 HO-1/HO-2;
  - C16 RG-3: las 5 líneas de combos del host se descuentan contra 1a14a8c;
  - router falso en C11/C12/C14;
  - paridad C2 (escalones y cupón de ficha);
  - C3 (4 selectores de combos de `shared.css`);
  - C4.2/C5.2 (`canAdd` y `AddToCart` de main);
  - ancla del mutante «tachado con promo por cantidad».
  - No se tocó ningún hash protegido ni ninguna guardia.
- **SQL del piloto:** el control 9 «sin combos» pasa a ser informativo y SQL 2 y SQL 3 ya no exigen cero combos. Ningún SQL fue ejecutado.

## 3. Parches preparados (sin aplicar)

| Archivo | Repo / rama | Qué hace |
|---|---|---|
| `01-tienda-registro-y-conexion.patch` | procurva-storefront, sobre 6531d3d | Registra `mostrador@1` y conecta la receta en `App.tsx` (ver detalle abajo). |
| `02-erp-espejo-catalogo.patch` | procurva2, sobre `feat/vis03a8-catalogo-erp` | Agrega mostrador@1 al espejo del catálogo del ERP, para que el editor la reconozca y ofrezca «Volver a Classic». |

**Qué cambia el parche 01:**
- Registra `mostrador@1` en `TEMPLATE_CATALOG` (estado piloto, solo minorista) y en `template-catalog.lock.json`.
- Agrega el loader en `recipes.ts`.
- Agrega `templateRef` a la config: solo se completa para referencias que no son v1.
- Sube la caché de config a v25.
- Crea `RecipeStoreApp.tsx`: gate de capacidades y caída a Classic si algo falla.
- Agrega en `App.tsx` la conexión protegida por `VITE_TEMPLATE_APPS`.

**El parche 01** sigue pasando `git apply --check` limpio sobre el árbol integrado (14/12); el 02 es de procurva2 y no lo afecta el merge. Aplicarlos: `git apply scripts/vis03a/piloto/01-…patch`.

**Comportamiento probado** (build de producción con el parche, `ms-conexion.mjs`): Rosario 10/10 y Las Popas 10/10.
- La config real de Las Popas monta Mostrador.
- La de Rosario cae a Classic, porque tiene 1 outfit activo e insignias.
- Las referencias v2, desconocida o rota, una tienda mayorista y una con insignias u outfits muestran Classic, sin bajar la receta.
- La analítica queda activa.

**Peso:**
- Con el interruptor apagado, solo cambia el index: +54 B gz.
- Con el interruptor prendido, RecipeStoreApp pesa 5,1 KB gz y la receta 19,4 KB gz + 6 KB de CSS. Los baja solo la tienda piloto.
- Con combos (14/12): JS de la receta 14.844 → 15.088 B gz (+244) y CSS 6.044 → 6.246 B gz (+202). Una tienda sin combos (Las Popas) no baja los chunks del carrito de combos ni sus textos.

**Protecciones que el parche obliga a actualizar (necesitan OK de Agus antes de tocarlas):**
- C3.1 (registro del catálogo);
- C15 EN-1 y PV-3;
- C16 RG-3, RG-7 y RG-13;
- template-app «caché de config v24»;
- store-templates «referencia inválida o inexistente: misma config que sin plantilla» (ahora agrega `templateRef` solo si la referencia no es v1).

## 4. SQL (raíz de ProCurva, uno por corrida, NINGUNO ejecutado)

1. `MOSTRADOR-PILOTO-1-PREVIO-SOLO-LECTURA.sql`: candidatas y 9 controles BIEN/MAL. Revisa T6 presente, lista blanca sin Mostrador, settings, minorista, compatibilidad, insignias apagadas, sin plantilla previa y combos activos (informativo).
2. `MOSTRADOR-PILOTO-2-ACTIVAR.sql`: una transacción.
   - Repite los controles y exige el editor SQL (contexto `interna`).
   - Guarda la referencia en una sola empresa y deja registro.
   - **No toca la lista blanca.** Ningún usuario puede aplicar Mostrador desde el ERP.
3. `MOSTRADOR-PILOTO-3-POSTERIOR-SOLO-LECTURA.sql`: referencia guardada, ninguna otra empresa con Mostrador, registro, intentos restituidos, compatibilidad y pedidos. Correrlo también a las 24 h y a los 7 días.
4. `MOSTRADOR-PILOTO-4-VOLVER-A-CLASSIC.sql`: rollback.
5. `MOSTRADOR-PILOTO-5-VOLVER-POSTERIOR-SOLO-LECTURA.sql`: control del rollback.

## 5. Orden de publicación (cada paso con OK de Agus)

1. ~~Resolver la integración de main y combos~~: hecho el 14/12 (punto 2). Falta commit revisado y push de la rama.
2. Aplicar el parche 01, actualizar las protecciones listadas con OK y hacer el commit. Después, push y PR a `main` de procurva-storefront, con revisión y aprobación.
3. Merge. Recién entonces poner `VITE_TEMPLATE_APPS=1` en Vercel (Production) y redeploy desde main, nunca con `vercel --prod`.
   - Antes de activar: comprobar que todas las tiendas siguen en Classic, porque nadie tiene referencia de receta.
4. Parche 02: PR del espejo del ERP en procurva2, con aprobación y merge.
5. SQL 1, después 2 y después 3, con el company_id de la piloto.
6. Si el piloto lo requiere, S3 estricto para esa tienda (aparte).

## 6. Tienda piloto

- **Recomendada: Las Popas.** Es minorista, la config real monta Mostrador y no tiene outfits ni insignias. Hoy tiene 0 combos; si los carga, Mostrador los muestra.
- **Rosario no es elegible hoy:** tiene outfits activos e insignias. Sus combos ya no son impedimento: el combo real PACK DICIEMBRE se probó en Mostrador.

## 7. Rollback

- **Más rápido:** SQL 4.
- **Desde el ERP:** botón «Volver a Classic» del editor, con el parche 02 publicado.
- **Apagado total:** `VITE_TEMPLATE_APPS=0` y redeploy.
- **Caída automática a Classic:** si la tienda prende insignias u outfits, pasa a mayorista o la receta falla al cargar.
- **Caché:** el navegador revalida la config en cada carga. Un visitante puede ver Mostrador una carga más.

## 8. Verificaciones después de activar

- Inicio, catálogo, filtros, ficha, talles, carrito, checkout hasta MercadoPago, envío y retiro.
- Hacer una compra real de prueba o un pedido pendiente, y anularlo.
- Primera visita en incógnito:
  - el aviso de privacidad se ve completo y el popup no lo tapa;
  - rechazar, aceptar y revocar desde el pie;
  - el popup aparece después del aviso.
- Clarity: sin consentimiento no carga; con consentimiento, sí.
- Eventos Meta y GA (ViewContent, AddToCart, InitiateCheckout, Purchase) contra Classic de la semana anterior.
- CLS y LCP en celular (PageSpeed o RUM) contra Classic.
- Pedidos: llegan al ERP con precios, talles y medio de pago correctos.
- SQL 3 a las 24 h y a los 7 días. Comparar pedidos y conversión con la semana anterior. Si cae, hacer rollback y analizar.

## 9. Pruebas de la integración (14/12)

- **Contratos y suites:**
  - test:vis03a 153/153 y mutantes 386/386;
  - tsc, typecheck:recipe, check:mirrors y check:template-catalog OK;
  - en verde: combos 79, purchase-options 25, template-cart 18, tier-purchase 10, cart-pricing 17, cart-amounts 17, template-app 16, templates 32, clarity 52, foto-contrato 76, preview-channel 41 y el resto.
- **Arnés de combos de main sobre Mostrador** (ficha, hoja, carrito, página `/combo` y contrato del pedido): 86/86 en Chromium, WebKit y Firefox, escritorio y celular.
- **Reglas comerciales:** escalones, medios de pago, promo automática, promo por cantidad, cupón, outfit, «Lleva N» y dos combos.
  - Classic 68/68 y Mostrador 68/68.
  - Los 25 pedidos enviados son idénticos campo por campo (2.257 valores); sólo cambian el id, la hora y el puerto.
- **Bundle:** con el interruptor apagado, main y la rama dan 43/43 archivos idénticos.
- **CLS en build real:** peor 0,000 en Rosario y Las Popas (64 muestras cada una).
- **Fallas que ya trae main 9d480f9** (misma falla en un clon de main): template-fin0 8/9, installments-explicit 1, classic-fix-01-c y -d 1 cada una. Las debe revisar Agus; no son de la rama.

## 10. Riesgos que quedan

- Si el chunk del aviso tarda, el primer clic en «Preferencias de privacidad» del pie puede perderse. Classic se comporta igual. Es menor.
- Combos: soportados y probados sólo con datos simulados y la lectura real de Rosario. Ninguna tienda en producción los usó todavía en Mostrador.
- Los pendientes previos R16-c y Murcia siguen abiertos. No afectan a la piloto recomendada.
- template-fin0 8/9, installments-explicit y classic-fix-01-c/d vienen de main: hay que regenerar o revisar esas huellas con la nueva base (protecciones, con OK).
- La lista de `storefront_template_status` no incluye mostrador, así que el selector del ERP no la ofrece. Es a propósito durante el piloto.
