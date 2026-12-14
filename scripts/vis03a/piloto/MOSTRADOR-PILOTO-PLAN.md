# Mostrador V2: preparación del piloto (14/12/2026)

Rama `feat/vis03-mostrador`. El HEAD local es `6531d3d`, sin push. Nada de lo que sigue está publicado, aplicado ni ejecutado.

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

## 2. Integración de main: DETENIDA

- **Estado de las ramas:** la base de la rama es `3de43db` y `origin/main` está en `9d480f9`, 25 commits adelante (combos, #62 y siguientes).
- **Conflictos de `git merge` (probado en copia y descartado):**
  - `package.json`;
  - `templates/atelier2/Cart.tsx`;
  - `templates/atelier2/Product.tsx`;
  - `templates/shared/ClassicExtras.tsx`;
  - `templates/shared/cartRows.ts`.
- **Por qué no se resolvió:** el conflicto no es de texto. Main metió combos en código que esta rama había extraído a `core/cart/rows`, `usePdpView` y `ClassicExtras`. Además, main suma la ruta `/combo/:slug` y `CombosProvider` en TemplateApp. Con eso, el contrato C15 HO-2 exige la misma ruta en RecipeApp.
- **Mostrador hoy no muestra combos.** Por eso los SQL exigen que la tienda piloto no tenga combos activos.
- **Para seguir:** decidir si se lleva combos a Mostrador o se integra main sin combos en recetas, con el combo protegido por el gate. Después hay que repetir toda la batería y comprobar que Classic y v1 quedan idénticos a la nueva base.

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

**Ambos parches** pasan `git apply --check` limpio. Aplicarlos: `git apply scripts/vis03a/piloto/01-…patch`.

**Comportamiento probado** (build de producción con el parche, `ms-conexion.mjs`): Rosario 10/10 y Las Popas 10/10.
- La config real de Las Popas monta Mostrador.
- La de Rosario cae a Classic, porque tiene 1 outfit activo e insignias.
- Las referencias v2, desconocida o rota, una tienda mayorista y una con insignias u outfits muestran Classic, sin bajar la receta.
- La analítica queda activa.

**Peso:**
- Con el interruptor apagado, solo cambia el index: +54 B gz.
- Con el interruptor prendido, RecipeStoreApp pesa 5,1 KB gz y la receta 19,4 KB gz + 6 KB de CSS. Los baja solo la tienda piloto.

**Protecciones que el parche obliga a actualizar (necesitan OK de Agus antes de tocarlas):**
- C3.1 (registro del catálogo);
- C15 EN-1 y PV-3;
- C16 RG-3, RG-7 y RG-13;
- template-app «caché de config v24»;
- store-templates «referencia inválida o inexistente: misma config que sin plantilla» (ahora agrega `templateRef` solo si la referencia no es v1).

## 4. SQL (raíz de ProCurva, uno por corrida, NINGUNO ejecutado)

1. `MOSTRADOR-PILOTO-1-PREVIO-SOLO-LECTURA.sql`: candidatas y 9 controles BIEN/MAL. Revisa T6 presente, lista blanca sin Mostrador, settings, minorista, compatibilidad, insignias apagadas, sin plantilla previa y sin combos.
2. `MOSTRADOR-PILOTO-2-ACTIVAR.sql`: una transacción.
   - Repite los controles y exige el editor SQL (contexto `interna`).
   - Guarda la referencia en una sola empresa y deja registro.
   - **No toca la lista blanca.** Ningún usuario puede aplicar Mostrador desde el ERP.
3. `MOSTRADOR-PILOTO-3-POSTERIOR-SOLO-LECTURA.sql`: referencia guardada, ninguna otra empresa con Mostrador, registro, intentos restituidos, compatibilidad y pedidos. Correrlo también a las 24 h y a los 7 días.
4. `MOSTRADOR-PILOTO-4-VOLVER-A-CLASSIC.sql`: rollback.
5. `MOSTRADOR-PILOTO-5-VOLVER-POSTERIOR-SOLO-LECTURA.sql`: control del rollback.

## 5. Orden de publicación (cada paso con OK de Agus)

1. Resolver la integración de main y la cuestión de combos (punto 2). Repetir la batería completa.
2. Aplicar el parche 01, actualizar las protecciones listadas con OK y hacer el commit. Después, push y PR a `main` de procurva-storefront, con revisión y aprobación.
3. Merge. Recién entonces poner `VITE_TEMPLATE_APPS=1` en Vercel (Production) y redeploy desde main, nunca con `vercel --prod`.
   - Antes de activar: comprobar que todas las tiendas siguen en Classic, porque nadie tiene referencia de receta.
4. Parche 02: PR del espejo del ERP en procurva2, con aprobación y merge.
5. SQL 1, después 2 y después 3, con el company_id de la piloto.
6. Si el piloto lo requiere, S3 estricto para esa tienda (aparte).

## 6. Tienda piloto

- **Recomendada: Las Popas.** Es minorista, la config real monta Mostrador y no tiene outfits ni insignias. Antes de activar hay que confirmar en SQL 1 que tampoco tiene combos.
- **Rosario no es elegible hoy:** tiene outfits activos, combos en producción e insignias.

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

## 9. Riesgos que quedan

- Si el chunk del aviso tarda, el primer clic en «Preferencias de privacidad» del pie puede perderse. Classic se comporta igual. Es menor.
- Combos: no están soportados (punto 2).
- Los pendientes previos R16-c y Murcia siguen abiertos. No afectan a la piloto recomendada.
- template-fin0 8/9 es previo: hay que regenerar la huella con la nueva base.
- La lista de `storefront_template_status` no incluye mostrador, así que el selector del ERP no la ofrece. Es a propósito durante el piloto.
