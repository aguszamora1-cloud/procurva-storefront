# FIN0 · Propuesta de revisión independiente

**Sin aplicar.** Archivo de protección original y huellas intactos. Referencia histórica 6feaeac, base de integración 79b5b60, código verificado 05b4ca9. Método de FIN0 sobre el contenido UTF-8, convertir CRLF en LF y calcular SHA-256. Cuando hay claves repetidas en CLASSIC_APPROVED se toma sólo la última. Los archivos sin clave se controlan por igualdad con 6feaeac y necesitarían una entrada individual aprobada.

## Evidencia de ejecución

Se ejecutó node --test scripts/template-fin0.test.mjs sin definir FIN0_BASE y con GIT_TRACE2_EVENT en archivo local. Se verificó en cada traza la ejecución de git diff --name-only 6feaeac -- src/components src/pages src/lib src/context src/hooks src/App.tsx src/main.tsx, seguida de exit 0 del mismo proceso. El código cero corresponde al diff, no a la prueba.

| Momento | Evento start UTC | Salida de git | Aprobadas | Diferencias bloqueantes |
|---|---|---|---|---|
| Antes, 71ce704 | 2026-12-20T22:09:00.434248Z | 0 | 8 de 9 | ComboGroupPicker |
| Después, 05b4ca9 | 2026-12-20T22:14:19.538438Z | 0 | 8 de 9 | ComboGroupPicker más 15 archivos |

Trazas locales precontrato.jsonl y postcontrato.jsonl con sus resultados .txt. Los archivos de evidencia completos no se versionan por contener rutas del equipo.

## Grupo 1 · Diseñador

Revisar el diff completo frente a main además de las huellas. La prueba independiente de scripts/ensayo-diseno.mjs verifica el aporte línea a línea contra la propuesta original. Para la guarda de arranque comprueba también la diferencia específica de Classic con catálogo deshabilitado.

| Ruta | Huella FIN0 vigente | SHA-256 de main | SHA-256 propuesto | Motivo y comprobación |
|---|---|---|---|---|
| `src/App.tsx` | 381ca5788146d7feca56c6f69d54931b526d3a08999ded3e12e432dfd6e284c9 | `381ca5788146d7feca56c6f69d54931b526d3a08999ded3e12e432dfd6e284c9` | `d843be7b79e7f254eaf7335c80547c64b63fd1fcb064e2059404b278e2257f78` | Confirmación de montaje Classic. Rechazo de Classic como respaldo de otra receta. |
| `src/components/Hero.tsx` | d1ffd2d792567eaa50e7143663cf11711d0fae9c559671250113eb1b8c471348 | `d1ffd2d792567eaa50e7143663cf11711d0fae9c559671250113eb1b8c471348` | `b7929af48aca012b333a6d79c54848f6a239731987d2fe1defc804216b55c8bb` | Posición opcional por dispositivo. Prueba de foco ausente, inválido y por imagen. |
| `src/components/PreviewSection.tsx` | Sin entrada en CLASSIC_APPROVED. Archivo controlado por igualdad con 6feaeac. | `e416f3246ab28ccb06c8619b2979b6a55a9b75c387f314c62987c83f45b296dc` | `e418c3c1d04bc165467d01c7d877d2294814692cf365d108b2612d9317cd8b26` | Identificador DOM en el diseñador para instancias custom válidas. La tienda sin marco conserva el árbol anterior. |
| `src/components/header/useHeaderNav.ts` | 753877aa223b5ab21e27cde10d404ca9fe06e1ebf76f5515deae4203b693568d | `753877aa223b5ab21e27cde10d404ca9fe06e1ebf76f5515deae4203b693568d` | `e2636c1dbe277127b55d35c34c4e6a51bc4ea70d65b456c1d40d5d317be642b3` | Menú visual ordenado por el diseño. Prueba de C14 sin override, con conteos originales. |
| `src/components/home/CustomProductsSection.tsx` | Sin entrada en CLASSIC_APPROVED. Archivo controlado por igualdad con 6feaeac. | `ec9e6697db3399d4ecfd7963e246cac66be47b2bafaf80afa4919ea3bc6033b0` | `12d98cdc30b892387b9d2c3e3e577282708dc19ff508ba25a21ea818bd4ef369` | Selección de productos manuales y en oferta. Espejo de selección original y pruebas de catálogo visible, orden y agotados. |
| `src/context/CartContext.tsx` | 174e8d650d7b815c2f79222a9f17699a3e66ced77a01d69b2b7851d4e901ab0e | `174e8d650d7b815c2f79222a9f17699a3e66ced77a01d69b2b7851d4e901ab0e` | `869bed91dbf746000f8dfdef0f3abfef44306ee8a48772671cbd1d7aa27d7f3c` | Carrito efímero del comparador. El diff no modifica totales ni lógica de líneas. Revisar también la protección Classic D. |
| `src/context/CouponContext.tsx` | Sin entrada en CLASSIC_APPROVED. Archivo controlado por igualdad con 6feaeac. | `b201b79b93824abc556ed1eaa3d053d3712ce2b6479bb895353ca8b4eac0c108` | `4be29c06dbfb31ef8a7035d0b255815d92cf3b87dff3588d377f437139fe7f55` | Aislar lectura y persistencia de cupones en el marco de comparación. Sin cambios en la validación del cupón. |
| `src/context/StoreProvider.tsx` | c7116beba5258fee5d52d0240e1f702452930c36a4dded6c1a1886617e1a85af | `c7116beba5258fee5d52d0240e1f702452930c36a4dded6c1a1886617e1a85af` | `68b75a912641d8f2c805a42eb8e7f7aedb3b3c68bd91d5a12bdf16290dce533d` | Presentación por objeto autorizado y borrador tipado. Pruebas de acceso rechazado por empresa y tienda. |
| `src/hooks/useBanners.ts` | Sin entrada en CLASSIC_APPROVED. Archivo controlado por igualdad con 6feaeac. | `8e88b419147c55cb47efffd55fc5987e8693693863c5be46861c7b6e135df014` | `eba3fb47a566da369ee5cfa5a29fa797fee0b4af0b06e4c70448e50b7fada7d9` | Banners efectivos del diseño. Prueba de fotos móviles y ausencia de override. |
| `src/hooks/useCategories.ts` | Sin entrada en CLASSIC_APPROVED. Archivo controlado por igualdad con 6feaeac. | `fa3b8d780dc74ce2caac2260d4c78684becfa3dc77956e829285bd037baf6f2f` | `b18691e74bac50377ae1ec35b45dad16c8ed374328d1cc7eb1cfde180eeab107` | Orden visual opcional. Prueba de inmutabilidad del contexto de escalas de categoría. |
| `src/hooks/useCustomSections.ts` | Sin entrada en CLASSIC_APPROVED. Archivo controlado por igualdad con 6feaeac. | `f190a6b237e95e2b32661ea5939370e8b8c96d0dcab4a5f35918a84baab20e51` | `5e09061208b81f1a9700b04b0463784d603cfcd5080590178e4c3820b486900b` | Secciones del borrador. Prueba de filtrado del contenido y clave de tienda. |
| `src/lib/datosRecordados.ts` | 957b8c475b6aa961217609c71d6b29f58d5acec8d8c35190ae2b8b8e224b6e5d | `957b8c475b6aa961217609c71d6b29f58d5acec8d8c35190ae2b8b8e224b6e5d` | `67fa10ad81ee171bf759551be2faca574f7ea679f2fe2b16efd1396639edafc8` | Sin acceso a almacenamiento de comprador en el marco. Suite LEG A1 sobre almacenamiento normal. |
| `src/lib/previewChannel.ts` | Sin entrada en CLASSIC_APPROVED. Archivo controlado por igualdad con 6feaeac. | `c29ab1ca0a328e3f45afcbf7b15afef91799b280b7c042163a543067bfadf9ed` | `3f89a68a970044d0f5ee2df4f301ef6fc546b9d48087d75b3004224511bcbea3` | Validar el emisor, origen, empresa, tienda, canal y documento del borrador. Pruebas de rechazo. |
| `src/lib/templatePreviewGuard.ts` | ba591a3c14941947daf9b2ecd35d5dbf9494fa4294165233e2ed04ec2d1aad60 | `ba591a3c14941947daf9b2ecd35d5dbf9494fa4294165233e2ed04ec2d1aad60` | `516efdd768f9ec46de84d0710ca09e52e7b01e00ef1dd2258b5943920c8175d7` | Cubrir Classic en el comparador aunque el build de plantillas esté apagado. Seis escenarios de arranque con fetch y beacon locales. |
| `src/lib/writeGuard.ts` | bb06bc243cc19a925294c0cb5b5215f2a0da8fcf54f432e26af00ef3cacdb4ae | `bb06bc243cc19a925294c0cb5b5215f2a0da8fcf54f432e26af00ef3cacdb4ae` | `5bd9ba0002a9e5e19cb6949f6457ba83bc48bd9d51e4ef766e6d128ca6883480` | Añadir sólo dos RPC booleanas de lectura. Pruebas de rechazo de escritura y creación de pedido. |

## Grupo 2 · Incidencia histórica de combos

| Ruta | Huella FIN0 vigente | SHA-256 de main | SHA-256 propuesto | Motivo y comprobación |
|---|---|---|---|---|
| `src/components/combo/ComboGroupPicker.tsx` | 493ad3b12db14e592dc68cee8d2464ec5909ba0e84222d99c8ffd3d1e439a840 | `b565a8ef95e592db7a92c0eedc42bcdd98caee6d2bd169163c3d3b168242064a` | `b565a8ef95e592db7a92c0eedc42bcdd98caee6d2bd169163c3d3b168242064a` | Tarjeta por color en combos. Archivo idéntico a main. |

Origen 8798c1e8d48fa38b74c4f8fcd8ac958514d4bc9e. La grilla pasó de una tarjeta por producto a una por color con imagen y stock de las variantes del grupo. En productos de un color o sin color conserva la tarjeta única. No se modificó el archivo durante la integración. La suite de combos verifica reglas comerciales, no cubre por sí sola todas las combinaciones visuales de este componente.

Revisar por separado git show 8798c1e -- src/components/combo/ComboGroupPicker.tsx. Antes de autorizar la huella de main comprobar selección de color fijo, filtros por talle, agotados parciales, descuento de unidades ya elegidas y producto de un solo color. Si se acepta el comportamiento, aprobar la sustitución de la huella únicamente en un cambio separado y repetir FIN0. Si se rechaza, corregir ese componente en un ciclo propio y obtener otra aprobación. No revertir automáticamente la mejora.

Ambos grupos están pendientes de aprobación independiente. Una discrepancia adicional detiene el proceso. Conservar además los controles de arquitectura y las pruebas de compatibilidad.

**Actualización posterior a la prueba por talle.** La reproducción detectó un error preexistente de disponibilidad. Ver [diagnóstico y candidato separado](COMBO-REVISION.md). No aprobar el hash de main como resolución de este caso.
