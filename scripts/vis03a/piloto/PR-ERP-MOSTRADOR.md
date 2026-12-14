# PR ERP · feat/vis03a8-catalogo-erp → main (procurva2)

**Título:** VIS-03: mostrador@1 (piloto) en el espejo del catálogo de plantillas

## Qué hace

- Agrega `mostrador@1` al espejo del catálogo de plantillas (`components/catalog/editor/templateCatalog.ts`). Es byte-idéntico al catálogo de la tienda.
- Estado **piloto**, solo minorista.
- **Ningún comercio puede activarla desde el diseñador**:
  - hoy ningún componente de la interfaz importa `templateCatalog.ts` ni `templateGallery.ts` (solo los usan las pruebas), así que el diseñador no la muestra;
  - aun cuando se conecte la galería, una piloto solo es elegible con `es_piloto` del servidor (`canSelectTemplate`, RG-11).
  - La activación del piloto es un SQL aparte.
- Incluye los merges de main 5df69dad (8b65ddc2) y 192b5bdd (17dd6f1a), los dos sin conflictos.

## Protecciones

- RG-10 pasa de exigir un catálogo vacío a exigir exactamente `['mostrador@1:piloto:retail']` (OK de Agus 14/12).
- Su mutante se reubicó para seguir insertando una plantilla extra.
- Sondas de borde: pasar Mostrador a «disponible», sumarle mayorista o cambiarle la versión hacen fallar la prueba.

## Pruebas

- `test:templates` 42/42 (con `STOREFRONT_DIR` apuntando a la rama de la tienda: espejo byte-idéntico).
- Mutantes de la galería 23/23.
- `typecheck` (incluye `check-store-templates-mirror`) y `build` OK.

## Orden

Se integra junto con el PR de la tienda. Sin `VITE_TEMPLATE_APPS` en la tienda y sin el SQL del piloto, no cambia nada para los comercios.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
