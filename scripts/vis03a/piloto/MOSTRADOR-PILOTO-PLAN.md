# Mostrador V2: preparación del piloto (14/12/2026)

Rama `feat/vis03-mostrador`. Main `9d480f9` integrado localmente (punto 2) y parche 01 aplicado localmente (punto 11), sin push. Nada está publicado, desplegado ni ejecutado en producción.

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

## 3. Parches preparados (01 y 02 aplicados localmente el 14/12: ver punto 11)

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
2. ~~Aplicar el parche 01 y actualizar las protecciones autorizadas~~: hecho el 14/12 (punto 11). Faltan el OK de los parches 03 y 04 y después push y PR a `main` de procurva-storefront, con revisión y aprobación.
3. Merge. Recién entonces poner `VITE_TEMPLATE_APPS=1` en Vercel (Production) y redeploy desde main, nunca con `vercel --prod`.
   - Antes de activar: comprobar que todas las tiendas siguen en Classic, porque nadie tiene referencia de receta.
4. Parche 02 (aplicado en `feat/vis03a8-catalogo-erp`, 537ba110, con main 5df69dad integrado): falta OK del parche 03 (RG-10) y después PR del espejo en procurva2, con aprobación y merge.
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

## 11. Cierre de protecciones y conexión (14/12, noche, LOCAL)

### Fallas heredadas, una por una (comparadas con main 9d480f9 en un clon limpio con `origin/main` = 9d480f9)
- **template-fin0** (8/9): misma falla en main y en la rama. Son 38 archivos de Classic cambiados por PR ya integrados en main (#44–#62: combos, nieve, filtros en URL, promo base tarjeta, mayorista, fotos). La rama es idéntica a main en esos 38. Es **huella desactualizada por cambios legítimos**, no regresión. Con el parche 01 suman `App.tsx` y `StoreProvider.tsx` (la conexión). No se regeneró: necesita aprobación aparte (antecedente: `fix/template-fin0-hashes`).
- **installments-explicit** (1): misma falla en main y en la rama: la config normalizada suma `christmasSnowUntil` (#56, nieve). Huella desactualizada por cambio legítimo. Sin tocar.
- **shipping-promise-explicit**: «Classic no cambia» falla igual que en main (`christmasSnowUntil`). Había otra falla PROPIA de la rama desde af02e24: `mostrador/Home.tsx` pasaba `hideTrustBadges: true` y la protección dice que sólo Atelier 2 oculta insignias. **Arreglada en el código de Mostrador** (sin efecto en producción: Mostrador no declara insignias y el gate deja esas tiendas en Classic).
- **classic-fix-01-c / -d**: ya pasan. Fallaban sólo con el merge sin commitear (la base común era 3de43db y contaba commits de main como de la rama). En main se saltean («rama ya integrada»).

### Parche 01 aplicado (archivos)
`src/App.tsx` (dos bloques, detrás de `VITE_TEMPLATE_APPS`), `src/RecipeStoreApp.tsx` (NUEVO), `src/context/StoreProvider.tsx` (caché v25), `src/lib/storeConfig.ts` y `src/lib/types.ts` (`templateRef`), `src/templates/registry/catalog.ts` (mostrador@1 piloto, sólo minorista), `src/templates/registry/recipes.ts`, `scripts/template-catalog.lock.json`.
- **Cambio respecto del parche:** `RecipeStoreApp` vive en `src/` junto a App.tsx y no en `src/templates/`: como montaje tiene que llamar `useClarityDisponible` (C15 PV-3) y las plantillas no pueden importar Clarity (privacidad P3.3, que no se toca). Mismo criterio que `dev/recipe/RecipeMount`.

### Protecciones actualizadas (autorizadas)
C3.1 (lista cerrada con los 4 imports del montaje + carga diferida obligatoria + nadie lo importa estático), C15 EN-1 (App igual a la base salvo los dos bloques exactos de H9) y PV-3 (montajes = producción + desarrollo), C16 RG-3 (sólo mostrador@1 piloto/minorista en catálogo, tabla y lock), RG-7 (importadores del registro + el montaje), RG-13 (la tabla baja sólo Mostrador, un único import()), template-app (caché v25 y no v24), store-templates (referencia con forma válida e inexistente: misma config + `templateRef`; mal formada: sin la clave). Mutantes de RG-3 re-anclados. Ninguna se debilitó ni se borró.

### Pendientes de OK (preparados, SIN aplicar)
- `04-tienda-c11-c3.4-c17-propuesta.patch`: C11 (types.ts sólo puede sumar el bloque exacto de `templateRef`), C3.4 (la tabla de recetas puede bajar `../<kit>/recipe` sólo con import() diferido), C17 (la tabla nombra Mostrador sólo en su cargador). Con el 04: vis03a 153/153 y mutantes 386/386. Sin él: 150/153 y 382/386 (los 4 controles que dependen de C11/C17).
- `03-erp-rg10-propuesta.patch` (procurva2): RG-10 pasa de «espejo vacío» a «sólo mostrador@1 piloto». Con el 03: 42/42 con STOREFRONT_DIR (41/41 + 1 salteada sin él) y mutantes 23/23. Sin él: 40/41. (Corrección 14/12: decía 24/24; el total de mutantes es 23.)

### Pruebas (14/12 noche)
- tsc y typecheck:recipe OK; check:template-catalog con el ERP: canónico y espejo idénticos.
- Suites: preview-channel 41, templates 32, template-app 16, template-cart 18, tier-purchase 10, cart-pricing 17, cart-amounts 17, cart-cash-recovery 12, combos 79, purchase-options 25, clarity 52, foto-contrato 76, classic-fix b/c/d/cobros, outfits-gate, layout-plan, list-filters, pay-methods, header, home-order y más, en verde. Rojos: los heredados de arriba.
- **Build de producción apagado:** main y rama idénticos salvo el index (+24 B gz, normalización de `templateRef`); sin rastros de Mostrador.
- **Build prendido:** RecipeStoreApp 5,2 KB gz + receta 19,5 KB gz + CSS 6,2 KB, sólo en la tienda piloto. Ojo: al prender, Rollup reparte distinto los chunks de Classic; la ficha de Classic pasa a bajar `ProductDetail` 11,3 KB + `productLayoutPlan` 11,0 KB (antes 20,9 KB en uno): +1,4 KB gz y un pedido más para todas las tiendas. Medir antes de prender en producción.
- **Conexión en build de producción** (ms-conexion): 60/60 (10 casos × Chromium/WebKit/Firefox × Rosario y Las Popas). Las Popas con su config real monta Mostrador; Rosario cae a Classic (outfits e insignias); sin referencia (= rollback SQL 4), mayorista, con insignias, versión inexistente, id desconocido y referencia rota: Classic sin bajar la receta.
- **Recorrido de compra en build de producción** (Las Popas, referencia inyectada): 17 pantallas por motor en los 3 motores (portada, catálogo, filtros, ficha, bolsa, carrito con checkout, inexistente, búsqueda vacía).
- **Privacidad en build de producción** (Clarity prendido sólo para la prueba; plan y popup forzados porque Las Popas no es Profesional y su popup está apagado): 30/30 en los 3 motores.
- **Combos** (arnés de main sobre Mostrador): 86/86 × 3 motores. **Reglas:** Classic 79/79, Mostrador 68/68 (sin los 4 casos mayoristas, que en Mostrador caen a Classic); 25 pedidos idénticos campo por campo (2.257 valores).
- **Mutantes:** 382/386 (386/386 con el parche 04).

### ERP (procurva2, `wt/vis03a8-erp`, rama `feat/vis03a8-catalogo-erp`)
- 8b65ddc2: merge de main 5df69dad (285 commits, sin conflictos); contra main la rama sólo suma espejo, galería sin conectar, pruebas y script.
- 537ba110: parche 02 (mostrador@1 piloto en el espejo).
- typecheck OK, build OK, test:templates 40/41 (RG-10 pendiente), mutantes 20/23 sin el 03 (los 3 dependen del espejo vacío).
- Nadie puede aplicar Mostrador desde el diseñador: la galería no está conectada (RG-12), una piloto nunca se ofrece a una empresa que no es piloto (RG-11) y la lista blanca SQL no incluye mostrador.

## 12. Parches 03 y 04 aplicados y verificación final (14/12, LOCAL, sin push)

- **04 (tienda)**: aplicados solo los tres cambios con contenido: C11 (bloque exacto `templateRef` en types.ts), C3.4 (exención del cargador diferido en registry/recipes.ts), C17 (la línea exacta del cargador). El cuarto bloque del archivo .patch reescribía dos pruebas de C17 sin cambiar nada (solo fin de línea): NO se aplicó.
- **03 (ERP)**: aplicado tal cual (263e547d).
- **Misma exigencia**: 13 sondas de borde en la tienda (otro campo junto a templateRef, cambio de tipo, bloque duplicado, otra línea de types.ts, cart.ts, import estático de Mostrador o de una receta en recipes.ts, import() diferido de algo que no es la receta, otro archivo del registro con cargador, otra mención de Mostrador, cargador duplicado, clase ms-, segunda receta diferida) → 13/13 atrapadas. En el ERP: Mostrador «disponible», con mayorista o versión 2 → 3/3 atrapadas.
- **Tienda**: test:vis03a 153/153, mutantes 386/386 (árbol restaurado), tsc y typecheck:recipe OK.
- **ERP**: test:templates 42/42 con STOREFRONT_DIR, mutantes 23/23, typecheck y build OK.
- **Builds**: apagado = main salvo `index` +24 B gz. Sin minificar, solo dos diferencias: `templateRef` en normalizeStoreConfig (nadie lo lee con el interruptor apagado: el bloque H9 de App.tsx es código muerto y no está en el build) y la clave de caché `procurva_store_config_v25` (sessionStorage: solo las pestañas abiertas durante el deploy piden la config una vez más). El resto es renombre de variables del minificador.
- **Conexión** (build de producción encendido, ms-conexion): 60/60 (3 motores × Las Popas/Rosario).
- **Classic encendido vs apagado** (config real sin tocar; portada, listado y ficha; escritorio y celular): 35/36 iguales en texto, secciones, pedidos a Supabase y sin descargar la receta. El caso distinto (Rosario, Chromium, ficha de escritorio: 2 botones de flecha de la galería) es ruido de tiempos: el mismo build apagado contra sí mismo da la misma diferencia, y en otras dos corridas la comparación dio igual.
- Con el interruptor encendido, Classic descarga más archivos chicos (por ejemplo productLayoutPlan, storeFacts y listFilters en la ficha). Ya pasa en main encendido por TemplateApp; la rama suma el reparto de la ficha (+1,4 KB gz, un pedido más).
- **Huellas heredadas**: propuesta separada en `huellas/` (05 template-fin0 main, 06 installments, 07 shipping-promise opcional, 08 parte H9 de la rama). Sin aplicar.
- **Textos de los PR**: `PR-TIENDA-MOSTRADOR.md` y `PR-ERP-MOSTRADOR.md`.

## 13. Huellas aplicadas y bloqueo de C8 (14/12, LOCAL, sin push)

- Huellas aplicadas (c225ec4): template-fin0 grupo A (21) + grupo B (17, revisado, controles-grupo-b 10/10) + parche 08 (H9), installments (06) y shipping-promise (07). Las tres en verde. Detalle en `huellas/VIS03-HUELLAS-HEREDADAS-PROPUESTA.md` §6.
- Batería completa de la tienda en verde, salvo:
  - `test:atelier2-identidad`: es un comparador de navegador que necesita `--par`, no una falla.
  - `test:cache`: e2e con servidor, no corrido.
  - turnstile: 33/33 con PW_DEPS.
- Mutantes 386/386. ERP: 42/42, 23/23, typecheck y build OK.
- **C8 (`check:classic-bundle`) en ROJO: bloquea la publicación (decisión de Agus: no publicar todavía).**
  - La línea base `classic-bundle.base.json` sigue grabada desde main **3de43db**: no se regrabó al integrar main 9d480f9 (434768b).
  - Con una línea base de 9d480f9 grabada en un clon descartable (`huellas/c8/classic-bundle.base.main-9d480f9.json`; evidencia completa en `huellas/c8/C8-EVIDENCIA.md`), la rama da 73 archivos distintos con el interruptor apagado. Todos vienen de `index`: el +24 B del H9 (templateRef + caché v25) cambia su hash, y con él el de cada chunk que lo importa.
  - Con nombres normalizados, la única diferencia es `index` (§12).
  - Para ponerlo en verde hay que regrabar la línea base, que es una referencia protegida y necesita OK aparte. El mecanismo del script, sin cambiarlo: `VIS03A_BASE=<commit de la rama> node scripts/vis03a/classic-bundle.mjs --escribir` (solo graba si src, index.html, public, vite.config y lock son idénticos a ese commit).
