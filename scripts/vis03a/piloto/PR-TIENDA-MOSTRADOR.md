# PR tienda · feat/vis03-mostrador → main

**Título:** VIS-03: plantilla Mostrador V2 (piloto, apagada) detrás de VITE_TEMPLATE_APPS

## Qué hace

Suma Mostrador, la primera plantilla del sistema nuevo de recetas (núcleo + piezas + receta).
Queda registrada como `mostrador@1` en estado **piloto**, solo para tiendas minoristas.
**No cambia nada en producción** mientras `VITE_TEMPLATE_APPS` no esté encendido:
- con el interruptor apagado el build es idéntico a main, salvo `index` con +24 B gzip (detalle abajo);
- con el interruptor encendido, solo cambia una tienda que tenga `settings.template = {id:'mostrador', version:1}`. Hoy ninguna lo tiene: se carga con SQL aparte, en el piloto.

Classic sigue siendo el respaldo ante cualquier duda: referencia rota, versión inexistente, tienda mayorista, outfits activos, insignias de confianza o error al cargar la receta.
Mostrador no aparece en la selección pública de plantillas.

## Cambios en Classic (mínimos, auditados)

- `src/App.tsx`: 2 bloques H9. La carga es diferida y el montaje queda condicionado al interruptor. Con el interruptor apagado es código muerto.
- `src/lib/storeConfig.ts` / `types.ts`: campo opcional `templateRef`. Solo aparece si `template` es una referencia válida que no es de las v1.
- `src/context/StoreProvider.tsx`: clave de caché v24 → v25 (sessionStorage).
- `src/RecipeStoreApp.tsx` (nuevo, junto a App.tsx): punto de montaje. No vive en `templates/` porque las plantillas no pueden importar Clarity (P3.3).

## +24 B gzip con el interruptor apagado

Comparé el build sin minificar contra main 9d480f9: solo hay **dos** diferencias en `index`.
1. `normalizeStoreConfig` suma `templateRef` con la condición de arriba. Con el interruptor apagado nadie lo lee.
2. La clave de caché `procurva_store_config_v25`.

El resto de la diferencia en el build minificado es solo el renombre de variables. Los otros 42 archivos son idénticos.

## Protecciones

- Actualizadas con OK de Agus: C3.1, C15 EN-1/PV-3, C16 RG-3/RG-7/RG-13 (+ sus mutantes), template-app caché v25, store-templates referencia inválida, C11, C3.4, C17.
- Las excepciones nuevas son exactas: un bloque o una línea literal, en un archivo nombrado. 13 sondas de borde (abrir el hueco de al lado) quedan atrapadas.
- Huellas heredadas de main y del H9 aplicadas con OK de Agus (template-fin0 grupos A y B + H9, installments-explicit, shipping-promise-explicit). Evidencia y revisión del grupo B en `scripts/vis03a/piloto/huellas/`.
- **C8 (classic-bundle)**: la línea base necesita regrabarse (quedó desde main 3de43db y el H9 cambia `index`); pendiente de OK separado.

## Pruebas

- `test:vis03a` 153/153 · mutantes 386/386 · tsc y `typecheck:recipe` OK.
- Build de producción, conexión, 3 motores × 2 tiendas (Las Popas, Rosario): 60/60.
  - Las Popas monta Mostrador.
  - Rosario queda en Classic (outfits, combos, insignias).
  - Referencia rota, versión inexistente y vuelta atrás: Classic, sin descargar la receta.
- Classic con el interruptor encendido vs apagado: misma página, mismo texto, mismas secciones y mismos pedidos (ver el plan, sección 12).
- Combos 86/86 × 3 motores · reglas Classic 79/79 y Mostrador 68/68 (25 pedidos comunes idénticos) · privacidad 30/30.

## Fallas heredadas de main (no las introduce este PR)

- `template-fin0` y `installments-explicit`: huellas o expectativas desactualizadas por los PR #44–#62. Propuesta en `scripts/vis03a/piloto/huellas/`.
- `shipping-promise-explicit` «Classic no cambia»: misma causa (#56, `christmasSnowUntil`). Hay propuesta opcional 07.

## Para activar (NO es parte de este PR)

1. Merge de este PR y del PR del ERP (espejo del catálogo).
2. `VITE_TEMPLATE_APPS=1` en Vercel y nuevo build desde main.
3. SQL del piloto 1 → 2 → 3 (raíz de ProCurva). Para volver: 4 y 5.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
