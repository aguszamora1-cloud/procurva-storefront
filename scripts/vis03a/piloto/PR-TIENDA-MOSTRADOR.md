# PR tienda · feat/vis03-mostrador → main

**Título:** VIS-03: plantilla Mostrador V2 (piloto, apagada) detrás de VITE_TEMPLATE_APPS

## Qué hace

Suma Mostrador, la primera plantilla del sistema nuevo de recetas (núcleo + piezas + receta).
Queda registrada como `mostrador@1` en estado **piloto**, solo para tiendas minoristas.
**No cambia nada en producción** mientras `VITE_TEMPLATE_APPS` no esté encendido:
- con el interruptor apagado el build es idéntico a main, salvo `index` (detalle abajo);
- con el interruptor encendido, solo cambia una tienda que tenga `settings.template = {id:'mostrador', version:1}`. Hoy ninguna lo tiene: se carga con SQL aparte, en el piloto.

Classic sigue siendo el respaldo ante cualquier duda: referencia rota, versión inexistente, tienda mayorista, outfits activos, insignias de confianza o error al cargar la receta.
Mostrador no aparece en la selección pública de plantillas.

## Cambios en Classic (mínimos, auditados)

- `src/App.tsx`: 2 bloques H9. La carga es diferida y el montaje queda condicionado al interruptor. Con el interruptor apagado es código muerto.
- `src/lib/storeConfig.ts` / `types.ts`: campo opcional `templateRef`. Solo aparece si `template` es una referencia válida que no es de las v1.
- `src/context/StoreProvider.tsx`: clave de caché v25 → v26 (sessionStorage). #66 ya había usado v25 para `onlineCashPriceMode`, así que Mostrador sube a v26.
- `src/RecipeStoreApp.tsx` (nuevo, junto a App.tsx): punto de montaje. No vive en `templates/` porque las plantillas no pueden importar Clarity (P3.3).

## `index` con el interruptor apagado

Comparé el build sin minificar contra main da8cbb4: solo hay **dos** diferencias en `index` (+28 B gzip con el entorno de C8).
1. `normalizeStoreConfig` suma `templateRef` con la condición de arriba. Con el interruptor apagado nadie lo lee.
2. La clave de caché `procurva_store_config_v26`.

El resto de la diferencia en el build minificado es solo el renombre de variables. Los otros 42 archivos son idénticos.

## Protecciones

- Actualizadas con OK de Agus: C3.1, C15 EN-1/PV-3, C16 RG-3/RG-7/RG-13 (+ sus mutantes), template-app caché v26, store-templates referencia inválida, C11, C3.4, C17.
- Las excepciones nuevas son exactas: un bloque o una línea literal, en un archivo nombrado. 13 sondas de borde (abrir el hueco de al lado) quedan atrapadas.
- Huellas heredadas de main y del H9 aplicadas con OK de Agus (template-fin0 grupos A y B + H9, installments-explicit, shipping-promise-explicit). Evidencia y revisión del grupo B en `scripts/vis03a/piloto/huellas/`.
- **Integración de main da8cbb4 (#64–#67)** con OK de Agus: base de vis03a → da8cbb4, 17 huellas de template-fin0 (13 con el contenido exacto de main y sus pruebas, 4 H9) y C8. Evidencia en `scripts/vis03a/piloto/huellas/da8cbb4/`.
- **C8 (classic-bundle)**: referencia regrabada con OK de Agus desde 2c8c595 (main da8cbb4 + Mostrador). Antes: f309179 y, más atrás, main 3de43db.
  - Lo heredado son los mismos 26 archivos que cambian entre main 9d480f9 y main da8cbb4 (más #60–#63 antes).
  - De Mostrador cambia solo `index` (templateRef y caché v26); el resto son renombres por hash.
  - Con el interruptor apagado y una tienda con `templateRef` de Mostrador, Classic es idéntico en 36/36 casos (2 tiendas × 3 motores × 3 páginas × escritorio y celular) en texto, archivos, pedidos de datos y errores, sin pedir código de Mostrador. Las fotos diferidas varían por tiempo de carga igual que en el control sin referencia.
  - Evidencia en `scripts/vis03a/piloto/huellas/c8/`.

## Pruebas

- Suite completa de la tienda en verde: C8 idéntico apagado (45) y prendido (66), `test:vis03a` 153/153, mutantes 386/386, template-fin0, installments y shipping-promise, turnstile 33/33, tsc, `typecheck:recipe` y build.
  - `test:cache` y `test:atelier2-identidad` son bancos de medición que necesitan argumentos.
- Build de producción, conexión, 3 motores × 2 tiendas (Las Popas, Rosario): 60/60.
  - Las Popas monta Mostrador.
  - Rosario queda en Classic (outfits, combos, insignias).
  - Referencia rota, versión inexistente y vuelta atrás: Classic, sin descargar la receta.
- Classic con el interruptor encendido vs apagado: misma página, mismo texto, mismas secciones y mismos pedidos (ver el plan, sección 12).
- Combos 86/86 × 3 motores · reglas Classic 79/79 y Mostrador 68/68 (25 pedidos comunes idénticos) · privacidad 30/30.

## Huellas heredadas de main (arregladas en este PR)

- `template-fin0`, `installments-explicit` y `shipping-promise-explicit` venían en rojo en main por los PR #44–#62.
  - Quedan actualizadas con revisión del diff de cada PR, sin tocar Classic.
  - `christmasSnowUntil` se exige `undefined` en esas pruebas.
- **Solapamiento:** la rama `fix/template-fin0-hashes` (226b2a4) arregla lo mismo. No integrar las dos; ver `huellas/VIS03-HUELLAS-HEREDADAS-PROPUESTA.md` §6.

## Para activar (NO es parte de este PR)

1. Merge de este PR y del PR del ERP (espejo del catálogo).
2. `VITE_TEMPLATE_APPS=1` en Vercel y nuevo build desde main.
3. SQL del piloto 1 → 2 → 3 (raíz de ProCurva). Para volver: 4 y 5.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
