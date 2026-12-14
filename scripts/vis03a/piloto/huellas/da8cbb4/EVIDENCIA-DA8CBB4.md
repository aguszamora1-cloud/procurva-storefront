# Integración de main da8cbb4 (#64–#67) en Mostrador: evidencia y propuesta

Estado: **parches 10, 11 y 12 SIN aplicar**; esperan el OK de Agus. Sin push, PR, merge, deploy ni SQL.

## 1. Qué pasó

Después de aprobar C8 con base f309179, main de la tienda avanzó 12 commits: #64 combos, #65 catálogo, #66 contado online y #67 ocultar Transferencia.

Al integrarlos hubo cuatro conflictos.

- **Caché de config (real).** #66 subió la caché a `v25` para `onlineCashPriceMode`, y Mostrador usaba la misma `v25` para `templateRef`.
  - Si quedaran juntas, una entrada `v25` guardada por un lado no traería el campo del otro, y el primer cuadro saldría mal.
  - **Resuelto: Mostrador pasa a `v26`**, en `StoreProvider.tsx` y en `template-app.test.mjs`. La prueba exige `v26` y que no queden `v24` ni `v25`.
- **`installments-explicit` y `shipping-promise-explicit`.** Las dos ramas habían agregado campos nuevos a la misma comparación.
  - Se juntaron: `onlineCashPriceMode = 'cash'`, `hideTransferOnline = false` y `christmasSnowUntil = undefined`.
  - No se quitó ninguna verificación.

El merge está en el commit 2c8c595.

## 2. Protecciones que quedan en rojo después del merge (por eso estos parches)

| Protección | Por qué | Parche |
|---|---|---|
| `test:vis03a`, mutantes (C9, C11, C15, C16) | comparan contra la base fija 9d480f9 y main cambió `TemplateApp`, `App` y `lib` | **10**: base `9d480f9` → `da8cbb4` en `scripts/vis03a/lib.mjs` |
| `template-fin0` | 17 archivos de Classic cambiados desde la última aprobación. main da8cbb4 **también** tiene esta prueba en rojo por su cuenta | **11** |
| C8 `check:classic-bundle` | la referencia es de f309179 | **12**: referencia regrabada desde 2c8c595 |

Con la base da8cbb4 (variable `VIS03A_BASE`), `test:vis03a` da 153/153 y los mutantes 386/386, **sin cambiar ninguna regla**.

## 3. Parche 11: huellas de template-fin0

- **13 archivos heredados de main: su huella aprueba exactamente el contenido de da8cbb4** (comparado archivo por archivo). Cada uno lleva su PR y sus pruebas.
  - #64 (`purchase-options`): ComboGroupPicker, ComboSheet, PurchaseOptions y ComboPage.
  - #64 y #66: comboPurchase.
  - #65 (`catalog-store`, 18/18): useProducts, Cart y catalogoTienda; nuevos: CatalogoFrescoEnCarrito y catalogStore.
  - #66 (`online-cash`, 11/11): utils; nuevo: onlineCash.
  - #66 y #67 (`online-cash`, `pay-methods`): Checkout.
- **4 archivos con H9** (App, StoreProvider, storeConfig y types). La diferencia con da8cbb4 es la misma que ya estaba aprobada contra 9d480f9 (+33/−2 líneas). El único cambio es `v26` en lugar de `v25`.
- La huella de `payMethods.ts` ya venía actualizada por #67, así que no hace falta tocarla.
- La propuesta se generó con `fin0-da8cbb4.mjs`, en esta carpeta.

## 4. Parche 12: C8 (classic-bundle)

Grabado con el propio script, `--escribir`, en un clon descartable. Las dos corridas dieron lo mismo.

**Mostrador contra main da8cbb4, con el interruptor apagado:**
- 42 de 43 archivos son idénticos con los nombres normalizados, y `index.html` también.
- Solo cambia `index-*.js`: +28 B comprimidos con el entorno de C8.
- En el build sin minificar hay **exactamente dos** diferencias:
  1. `normalizeStoreConfig` suma `templateRef` (la misma línea H9 que ya estaba aprobada).
  2. `procurva_store_config_v25` pasa a `procurva_store_config_v26`.
- En el build no aparecen RecipeStoreApp, recetas, `RECIPE_LOADERS` ni `mostradorRecipe`.

**Heredado de main:**
- Entre la referencia aprobada (f309179) y la propuesta (2c8c595) cambian 26 archivos. Son **exactamente los mismos 26** que cambian entre main 9d480f9 y main da8cbb4.
  - Los cambios grandes vienen de combos (#64): ComboGroupPicker +450 B, ComboSheet +393 B, useComboLine +618 B y ComboPage +108 B.
  - También crecen Cart +31 B y Checkout +26 B, y el CSS +74 B.
  - `index` crece +1.038 B por catalogStore (#65) y onlineCash (#66).
  - El resto son renombres en cascada.

**El worktree real** construye byte a byte la referencia propuesta: 45 archivos apagado y 66 prendido.

## 5. Suite completa con los tres parches aplicados (en el árbol, y después restaurados)

- **Todo en verde:**
  - C8 idéntico (45 / 66);
  - `test:vis03a` 153/153 y mutantes 386/386;
  - template-fin0 9/9;
  - `online-cash` 11/11 y `catalog-store` 18/18 (nuevas de main);
  - installments, shipping-promise y template-app;
  - turnstile;
  - controles del grupo B 10/10;
  - tsc, `typecheck:recipe` y build.
- `test:cache` y `test:atelier2-identidad` son bancos de medición que necesitan argumentos.

## 6. Cómo aplicar después del OK

```
git apply scripts/vis03a/piloto/huellas/da8cbb4/10-vis03a-base-da8cbb4.patch
git apply scripts/vis03a/piloto/huellas/da8cbb4/11-template-fin0-da8cbb4.patch
git apply scripts/vis03a/piloto/huellas/da8cbb4/12-c8-classic-bundle-base-da8cbb4.patch
```

El parche 12 es lo mismo que correr `VIS03A_BASE=2c8c595 node scripts/vis03a/classic-bundle.mjs --escribir`.

## 7. ERP

- main del ERP (192b5bdd) se integró sin conflictos en el commit 17dd6f1a.
- `test:templates` 41/41, mutantes 23/23 y typecheck OK.
- No hay protecciones que actualizar.
