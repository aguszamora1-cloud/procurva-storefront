# Huellas heredadas de main: propuesta (SIN aplicar)

14/12/2026 · base main `9d480f9` · rama `feat/vis03-mostrador`.
Estado: **propuesta**. No se regeneró ni modificó ninguna huella protegida en ningún repositorio.
Todo se verificó en un clon descartable (scratch) y se restauró.

## 1. Diagnóstico

| Protección | En main 9d480f9 | Causa | Tipo |
|---|---|---|---|
| `template-fin0` «Classic no cambia» | falla (38 archivos) | 20 PR de main (#44–#62) cambiaron archivos de Classic sin actualizar su huella | huella desactualizada |
| `installments-explicit` «Classic no cambia» | falla | PR #56 (nieve navideña) agregó `christmasSnowUntil` a la config normalizada | expectativa desactualizada |
| `shipping-promise-explicit` «Classic no cambia» | falla | misma causa (#56) | expectativa desactualizada |

Las tres fallan **igual** en main y en la rama: no son regresiones de Mostrador.
En la rama, `template-fin0` suma 2 archivos propios de H9 (`App.tsx`, `StoreProvider.tsx`).
Además, en la rama cambia el contenido de otros dos que ya fallaban en main: `types.ts` y `storeConfig.ts`.

Hay dos frentes de otra sesión sobre lo mismo, **sin push**, que no se tocaron:
- `fix/template-fin0-hashes` (226b2a4): aprueba solo ProductGallery y StoreImage (#48/#49) con las huellas de ese momento. Este parche 05 los cubre con las huellas de 9d480f9: si se aprueba el 05, ese commit queda superado.
- `fix/vis03-rojos-heredados` (e6283ac): evidencia de 12/12, solo documentos.

## 2. Parches

| Archivo | Dónde va | Qué hace | Verificado |
|---|---|---|---|
| `05-main-template-fin0-propuesta.patch` | PR propio contra main | 16 huellas reemplazadas + 22 archivos nuevos en `CLASSIC_APPROVED` | template-fin0 9/9 en main |
| `06-main-installments-explicit-propuesta.patch` | mismo PR | separa `christmasSnowUntil` de la comparación **y exige que valga `undefined`** (estas configs no traen nieve) | 6/6 en main |
| `07-main-shipping-promise-explicit-propuesta-opcional.patch` | mismo PR (opcional) | igual que el 06 en su prueba gemela | 4/4 en main |
| `08-rama-h9-template-fin0-propuesta.patch` | PR de Mostrador, después del 05 | 4 huellas: App.tsx, StoreProvider.tsx, types.ts, storeConfig.ts con el H9 | 9/9 sobre ebe6763 |

Ningún parche borra una comparación ni relaja una regla.
- La huella sigue siendo el sha256 exacto del archivo: cualquier byte de más vuelve a fallar.
- `06` y `07` agregan una afirmación nueva en lugar de ignorar el campo.

## 3. Evidencia archivo por archivo (05)

`fin0-evidencia.json` trae, por archivo:
- la versión de partida: la que coincide con la huella aprobada; si nunca se aprobó, la base 6feaeac;
- las líneas +/−;
- los PR;
- la huella anterior y la propuesta.

`fin0-diffs.patch` tiene el diff exacto desde esa versión de partida hasta 9d480f9, para los 23 archivos que existían. Los 15 nuevos se leen completos con `git show 9d480f9:<archivo>`.
Se regenera con `node fin0-evidencia.mjs <repo en 9d480f9> <lista> <salida>`.

| PR | Qué cambió | Archivos | Pruebas del PR (en verde en 9d480f9) |
|---|---|---|---|
| #44, #48, #49 | VIS-02 fotos | ProductGallery, StoreImage, customSectionNode, ProductList | foto-contrato 76/76 |
| #46, #53 | desempate de orden; mayorista por pack | useProducts, useHeaderNav, productFilter | products-order 6/6 · #53 **sin prueba propia** |
| #47 | LEG A1 datos del checkout | Checkout | datos-recordados 12/12 |
| #50 | «Powered by» ocultable | storeConfig | powered-by 3/3 |
| #51, #54 | pack de modelos surtidos; «pack» y no «bulto» | WholesalePurchasePanel, WholesalePricingContext, complementarios, orders, packs, types, Checkout | **sin prueba propia** (classic-fix-01-cobros controla orders/Checkout) |
| #52, #55 | Producto destacado | CustomFeaturedProductSection (nuevo), customSectionNode, types | **sin prueba propia** |
| #56, #57, #58 | nieve navideña | Hero, ChristmasSnow (nuevo), christmasSnow.css (nuevo), christmasSnow.ts (nuevo), customSectionNode, storeConfig, types | **sin prueba propia** |
| #59 | filtros en el link | listFilters (nuevo), ProductList | list-filters 10/10 |
| #60 | combos | ComboGroupPicker, ComboSuggestionList, cart, orders, types, Checkout, ComboPage, ProductDetail | cart-combos 28/28, combo-engine 21/21, combo-promotions 24/24, combo-texts 6/6 |
| #61 | promo por cantidad base tarjeta | cart, promotions | cart-pricing 17/17 |
| #62 | experiencia de combos y cupones | 13 nuevos + ComboGroupPicker, ComboSuggestionList, useCartPromos, ComboPage, ProductDetail | purchase-options 25/25, classic-fix-01-c 10/10, classic-fix-01-d 13/13 |

**Para revisar con atención**: los PR #51–#58 no trajeron pruebas propias. Aprobar su huella es aceptar su contenido tal como está en producción. El diff exacto está en `fin0-diffs.patch`.
Si preferís, el 05 se puede partir en dos:
- 05a: PR con pruebas;
- 05b: #51–#58, después de mirar los diffs.

## 4. Parte H9 (08)

| Archivo | Cambio sobre 9d480f9 | Efecto con VITE_TEMPLATE_APPS apagado |
|---|---|---|
| `src/App.tsx` | +17: dos bloques H9 (carga diferida + montaje condicionado) | código muerto: el build no lo contiene |
| `src/context/StoreProvider.tsx` | clave de caché v24 → v25 (+3 de comentario) | la caché de config está en sessionStorage: solo las pestañas abiertas durante el deploy la piden una vez más |
| `src/lib/types.ts` | +7: campo opcional `templateRef` | ninguno (tipos) |
| `src/lib/storeConfig.ts` | +4/−1: `templateRef` solo si `template` es una referencia válida que no es de las v1 | Classic y v1 normalizan igual (store-templates); nadie lee `templateRef` con el switch apagado |

## 5. Orden sugerido

1. OK de Agus a 05 (o 05a/05b), 06 y, si querés, 07.
2. PR chico contra main con esos parches (no cambia código de la app).
3. Después del merge, la rama de Mostrador incorpora main y aplica el 08 con OK aparte.

## 6. Aplicado el 14/12 (aprobación de Agus: 05 en dos grupos, 06, 07 y 08)

Se aplicó en la rama `feat/vis03-mostrador`, no en un PR aparte contra main.

**Atribución exacta**: se miró cada commit que cambió el archivo desde su versión aprobada, no los PR en el rango.
- Main 9d480f9 no tiene commits directos (todo entró por PR).
- Ningún merge agregó contenido propio (`git log --cc` sin hunks de resolución).
- En la rama, los 38 archivos son idénticos a main, salvo storeConfig.ts y types.ts (H9).

| Grupo | Archivos | PR | Control |
|---|---|---|---|
| A | 21 | #48 #49 #59 #61 #62 | sus pruebas en verde sobre la rama: foto-contrato 76, list-filters 10, cart-pricing 17, purchase-options 25, cart-combos 28, combo-engine 21, combo-promotions 24, combo-texts 6, classic-fix-01-c 11, classic-fix-01-d 14 |
| B | 17 | #50–#58 (con #60 en orders/types/Checkout) | diff revisado archivo por archivo + `controles-grupo-b.test.mjs` 10/10. Huellas tomadas del contenido de **main 9d480f9** (no de la rama) |
| 08 | 4 | H9 | App.tsx, StoreProvider.tsx, storeConfig.ts y types.ts pasan a la versión con la conexión |

**Revisión del grupo B: no hay cambios injustificados.**
- #51 es la única lógica de compra: pack de modelos surtidos.
  - Solo se activa con `pack_type = 'mixed_models'`.
  - En el carrito usa una clave sintética `mix-<id>`.
  - Al pedido y al control de stock viaja con `variant_id: null`.
  - No entra en combos ni en la recuperación de precio contado.
  - **No verificado acá**: cómo arma el servidor las prendas al confirmar (SQL ya publicado, fuera de esta huella).
- #53 deja igual el filtro minorista; en mayorista suma los productos de venta solo por pack.
- #56–#58: la nieve está apagada por defecto. Prendida, no toma clics, queda oculta para lectores de pantalla y respeta «reducir movimiento».
- #52 y #55: la sección solo aparece si está configurada.
- #54 cambia solo un texto.
- #50 está cubierto por powered-by.

Que siguen siendo estrictas lo comprueban 7 sondas, todas atrapadas:
- un comentario en un archivo de cada grupo y del H9;
- la nieve prendida por defecto, en installments y en shipping-promise;
- otro campo nuevo en la config.

**Solapamiento con otra sesión**: la rama `fix/template-fin0-hashes` (226b2a4, local, sin push) aprueba ProductGallery.tsx y StoreImage.tsx con las huellas del 09/12. Esta rama ya las aprueba con las de main 9d480f9.
- **No integrar las dos**: si se integra esta, aquella queda superada y no debe abrirse como PR.
- Si se integrara aquella primero, chocaría en esas dos líneas de `template-fin0.test.mjs`; la de esta rama es la vigente.
- No se tocó esa rama ni su worktree (`wt/fin0-hashes`), ni `fix/vis03-rojos-heredados`.
