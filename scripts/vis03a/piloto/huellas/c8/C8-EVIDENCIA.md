# C8 (classic-bundle): evidencia para actualizar la referencia — SIN aplicar

14/12/2026 · rama `feat/vis03-mostrador` (código de la tienda idéntico desde 576a8d9) · main `9d480f9`.

C8 construye la tienda con `vite build` y un entorno fijo y falso. Después compara el sha256 de **cada archivo** contra `scripts/vis03a/classic-bundle.base.json`:
- con el interruptor apagado, la igualdad es estricta;
- con el interruptor encendido, es solo un informe.

No se desactivó, relajó ni salteó. No se tocó Classic.

## 1. Por qué está en rojo

La referencia vigente dice `"base": "3de43db"`.
- Reconstruida en un clon descartable con el propio script, da **0 diferencias** en 36 + 49 archivos: es exactamente el build de main 3de43db.
- Al integrar main 9d480f9 (merge 434768b), las otras bases de vis03a pasaron a 9d480f9, pero esta no se regrabó.

## 2. Referencias generadas con el propio script (deterministas)

Todas con `--escribir --dos-veces`: dos corridas idénticas en cada caso.

| Commit | Apagado | Encendido | Cómo |
|---|---|---|---|
| 3de43db (vigente) | 36 | 49 | `VIS03A_BASE=3de43db … --escribir` (igual a la referencia actual) |
| **9d480f9 (main exacto)** | 45 | 58 | `… --escribir` con el código de main |
| **f309179 (rama, propuesta)** | 45 | 66 | `VIS03A_BASE=f309179 … --escribir` |

El worktree real de la rama construye **byte a byte** la referencia propuesta: 45/45 apagado y 66/66 encendido.

## 3. Diferencias separadas (interruptor APAGADO)

**Heredadas de main (3de43db → 9d480f9)**: PR #60, #61, #63 y #62, todos entrados por PR, sin commits directos.
- Archivos nuevos de combos: ComboGroupPicker, ComboPage, ComboRows, ComboSheet, ComboSuggestionList, cartCombos, comboTexts, purchaseOptions, useComboLine.
- Archivos que crecen: Checkout +597 B gz, ProductDetail +3.315 B, Cart +77 B, CSS +515 B.
- El resto son renombres.
- Esos cambios de código ya están aprobados archivo por archivo en template-fin0 (grupo A, con sus pruebas).

**Introducidas por Mostrador (9d480f9 → rama)**: con los nombres de hash normalizados, **42 de 43 archivos son idénticos** y `index.html` también. La única diferencia es `index-*.js` (+33 B gz con el entorno de C8, +24 B con el real). En el build sin minificar es exactamente esto:
1. `normalizeStoreConfig` suma `templateRef` solo si `template` es una referencia válida que no es de las v1. Con el interruptor apagado nadie lo lee.
2. La clave de caché pasa de `procurva_store_config_v24` a `v25` (sessionStorage).

Los otros 72 archivos «distintos» de C8 cambian solo porque importan `./index-<hash>.js`: cuando cambia el hash de `index`, cambia el texto de cada archivo que lo nombra.

## 4. Con el interruptor apagado no se ejecuta ni se descarga Mostrador

- **Estático**: en el build apagado no aparecen `RecipeStoreApp`, `mostrador`, `tpl-mostrador`, `recipe-`, `mostradorRecipe`, `RECIPE_LOADERS` ni `ms-card`, ni hay archivos de receta. El bloque H9 de `App.tsx` (`TEMPLATE_APPS_ENABLED ? lazy(...) : null`) se elimina como código muerto.
- **En el navegador**: build de producción apagado; la tienda con `settings.template = {id:'mostrador', version:1}` contra la misma tienda sin referencia. Se comparan portada, listado y ficha, en escritorio y celular, en 3 motores, para Las Popas y Rosario. Resultado: mismo texto, mismos archivos, mismos pedidos a Supabase, sin errores, ninguna plantilla montada y ningún archivo de Mostrador pedido. Resultados en la sección 6.

## 5. Diff exacto de la referencia

Está en `09-c8-classic-bundle-base-propuesta.patch`: reemplaza `classic-bundle.base.json` por `classic-bundle.base.propuesta.json` y aplica limpio, sin aplicar todavía.
- `base`: `3de43db` → `f309179`.
- Apagado: 45 archivos, todos explicados por el punto 3. Son el build de main 9d480f9 más el cambio de `index` y el renombre que arrastra.
- Encendido (solo informe): 66 archivos. Suma RecipeStoreApp, la receta y su CSS, y el reparto de chunks ya informado (+1,4 KB gz en la ficha de Classic).
- `_comment` sin cambios.

**Cómo aplicarlo, después del OK**: con el código de la tienda idéntico a f309179, sin tocar el script:
`VIS03A_BASE=f309179 node scripts/vis03a/classic-bundle.mjs --escribir`.
Da el mismo archivo que el patch. Después `npm run check:classic-bundle` tiene que dar «apagado: idéntico».

## 6. Resultados en el navegador (apagado + referencia de Mostrador)

**36/36 iguales**: Las Popas y Rosario × Chromium, Firefox y WebKit × portada, listado y ficha, en escritorio y celular.
La config guardada trae `templateRef: {id:'mostrador', version:1}` y `template: null`, y la tienda sigue siendo Classic: mismo texto, mismos archivos, mismos pedidos y sin errores. Ningún pedido de `recipe`, `RecipeStoreApp` ni `TemplateApp`.
Script: `apagado-con-ref.mjs` (copia en esta carpeta).
