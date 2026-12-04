# VIS-03.A · Contratos de plantillas (etapas A.0 y A.1)

Pruebas y scripts para que el núcleo comercial, las piezas y las recetas de plantillas puedan construirse **sin cambiar Classic, las v1 ni el comportamiento de Atelier 2**. No tocan código de la tienda.

| Comando | Qué es | Tipo |
|---|---|---|
| `npm run test:vis03a` | Todos los contratos de abajo, con `node --test` | — |
| `v1-congeladas.test.mjs` (C9) | Atelier 1, Distrito, Momentum v1 y TemplateApp idénticos al commit base `8ef09c1`; el lock y el registro v1 sin cambios. Sin git falla (no se saltea) | estricta |
| `privacidad.test.mjs` (P3) | En cada montaje, ClarityLoader y AvisoPrivacidad van juntos o no va ninguno; si hay aviso, el pie ofrece «Preferencias de privacidad»; sólo ClarityLoader entrega la empresa; elegibilidad de Clarity (sin empresa, sin consentimiento, rechazado, vista previa, iframe o automatizado no carga) | estricta |
| `c4-precio.test.mjs` (C4) | La plantilla arma la línea del carrito con las mismas expresiones y argumentos que la ficha de Classic (precio por talle, promo por color, contado, categorías, foto); escalones con el mismo hook; ninguna plantilla calcula precios fuera de `shared/commerce.ts` y `shared/Price.tsx` | estricta |
| `c5-eventos.test.mjs` (C5) | Sólo `shared/commerce.ts` dispara eventos; mismos valores que Classic (ViewContent, product_view, AddToCart); el montaje pone la analítica una vez y nunca en la vista previa de desarrollo; checkout de Classic | estricta |
| `c3-aislamiento.test.mjs` (C3) | Classic sólo entra a `src/templates` por TemplateApp (diferido) y `storeFacts` (puro); carrito directo sólo en commerce/ui/montaje; piezas y recetas sin contextos; sin Supabase ni escrituras; sin imports entre kits; sin emojis; CSS acotado al prefijo de cada kit; el núcleo (`core/`) sin CSS, sin depender de kits/piezas/recetas/hosts y sin prefijos de plantilla (C3.7) | estricta |
| `c6-editor.test.mjs` (C6) | Las secciones etiquetadas del diseñador; Classic y las secciones extra pasan por PreviewSection; las recetas tienen que envolver cada bloque propio. Informe por kit | estricta + informe |
| `c11-extracciones.test.mjs` (C11) | Cada extracción al núcleo: la versión del commit base y la actual del archivo de Atelier 2 dan los mismos resultados (A.2: paleta con 1.811 paletas, incluido el orden de las variables CSS; cuotas y promesa de envío con 96 + 144 combinaciones) y el archivo del kit sólo reexporta | estricta |
| `c2-paridad.test.mjs` (C2) | Matriz de paridad (`paridad.json`, 61 funciones). Valida el manifiesto, la evidencia de Classic y que los detectores coincidan con el estado declarado de Atelier 2. Con `VIS03A_PARIDAD_ESTRICTA=1` exige todas las obligatorias (para las recetas, desde A.10) | informe con guardas |
| `c1-c7-informe.test.mjs` (C1, C7) | Registro (esquema, recetas, lock) y accesibilidad por kit. Estricto: lock completo y la cobertura de paletas y 44 px de Atelier 2 no se reduce | informe con guardas |
| `npm run check:classic-bundle` (C8) | `vite build` con entorno fijo y falso; huella de cada archivo contra `classic-bundle.base.json`. **Apagado** (lo que sirve producción) tiene que ser idéntico byte por byte; **prendido** se informa. `--dos-veces` comprueba el determinismo; `--escribir` regraba la base (sólo con el código igual al commit base) | estricta |
| `npm run test:atelier2-identidad -- --par tienda=URLcontrol,URLcandidato …` (C10) | Navegador: identidad de Atelier 2 entre dos servidores (texto, estructura y píxeles en inicio, catálogo, categoría, ficha y bolsa, en 1440 y 390 px), más la misma línea de carrito y los mismos eventos del píxel en Classic y Atelier 2. Sólo lectura (escrituras, funciones y terceros cortados). `--mutante css\|texto\|precio` prueba que detecta un cambio. Opciones de A.3: `--producto tienda=/producto/<id>[:Color]` suma fichas extra (con escalones, con promo) y compara su carrito y eventos; `--promo-color tienda=<productId>\|<Color>\|<pct>` agrega una promo por color sintética sólo en la respuesta de lectura de `ecommerce_promotions` (nada se escribe); con producto hay además bolsa precargada (`bolsa`, `bolsa-lateral`, `bolsa-mas` con cambio de cantidad) y se compara el carrito final. Las diferencias intermitentes de píxeles que también aparecen control contra control son R16; no se relaja el comparador | estricta |
| `npm run test:vis03a-mutantes` | Aplica cambios chicos y temporales y comprueba que cada contrato estricto los atrapa; restaura todo y lo verifica con git. `--build` suma los mutantes de C8 | — |

## Uso en las etapas siguientes (A.2+)
1. `npm run test:vis03a` y `npm run check:classic-bundle` en verde.
2. Comparador de identidad: control = worktree en el commit base, candidato = la rama, los dos con el mismo `VITE_DEV_SLUG` y al mismo tiempo. Sin diferencias.
3. `npm run test:vis03a-mutantes` si se tocaron las pruebas.
4. Si una etapa agrega paridad a Atelier 2 (A.9), se actualiza `paridad.json` en el mismo commit: el detector lo exige.
