# Cierre de LEG y Microsoft Clarity · 21/12/2026

## Entrega progresiva contra fd7cfe4

El candidato excluye las leyendas adicionales de LEG-6, que permanecen en el commit 69fa651 junto con su ensayo. Mantener VITE_LEG_COMERCIAL apagado. El acceso al arrepentimiento vive en FirstPaintContext, antes del contenido de Classic y las plantillas. App, los selectores de combos, los carritos y los archivos de plantillas coinciden con main.

La configuración de esta entrega se comprueba con `node e2e/leg-integ/showroom.mjs --sin-comercial`. Verifica además que no se consulta la RPC comercial ni se muestran las leyendas. Resultado 14/14. El ensayo con leyendas en 69fa651 también pasó 14/14. No habilitar impuestos con este candidato.

El contrato del diseñador pasó 17/17 con PROCURVA2_DIR apuntando al ERP integrado. [FIN0](scripts/template-fin0.test.mjs) conserva la comparación con 6feaeac. Se registraron exactamente 18 huellas revisadas de LEG y Clarity en 348c689. El contrato del diseñador fija el cambio exacto y comprueba que la lógica se conserva. Se rechazaron mutaciones en las 18 rutas, en App y en la guarda. Al restaurar los originales pasaron ambas comprobaciones.

Contra 2c8c595, main y bcee992 daban 101 diferencias con las plantillas apagadas y 137 informativas encendidas. Clarity está compilado en C8. En el [cotejo de las 101 entradas](scripts/vis03a/C8-leg-pares.csv) hay 60 cambios idénticos por ruta y resultado y 41 distintos. Las celdas de huella vacías indican archivo ausente. Por recurso lógico, 23 coinciden, 63 se explican por referencias con hash, 11 por alias de compilación y 4 por cambios en la entrada, AvisoPrivacidadTarjeta y GestorConsentimientoPanel. Sólo se normalizó para el diagnóstico.

Se regeneró exclusivamente classic-bundle.base.json desde el commit revisado bcee9921f17ddea456716500d84051a94e257007, con dos compilaciones por modo. Los 65 archivos apagados y 86 encendidos coinciden con el candidato registrado antes de cambiar la referencia. El comparador y las otras bases siguen intactos. La prueba de mutantes C8 rechazó el cambio del pie y conservó los dos casos sin efecto sobre Classic. Se rechazó además un cambio de título que sólo alteró index.html. Tras restaurar, `node scripts/vis03a/classic-bundle.mjs --prendido-estricto` pasó en ambos modos.

[0.8.81-beta](scripts/clarity-e2e/evidencia/2026-12-21/REVISION.md) completó P1–P8 en el laboratorio sintético. Se conserva el código 10 hasta la decisión humana.

Conservar las llaves cerradas. Publicar LEG sin activar Clarity ni cambiar la versión global del gestor. Usar el consentimiento v3 para Clarity sólo después de validar acuse, textos, proyecto y firmas individuales. Sin autorización de versiones, datos reales ni decisiones jurídicas en esta rama.

## Evidencia histórica del 20/12, anterior a la integración

Trabajo local en `fix/cierre-leg-clarity` a partir de `79b5b60` en tienda y `26af6bcf` en ERP. Sin publicación ni cambios de estado en servicios reales. Las órdenes siguientes son para reproducir una comprobación cuando cambie la superficie afectada.

## Showroom sin servidor de producción

En el worktree de la tienda, con dependencias instaladas y Chromium disponible, ejecutar `node e2e/leg-integ/showroom.mjs`. Si Playwright está en otro proyecto, definir PW_DIR con su directorio absoluto. El comando crea un build temporal en node_modules con Supabase simulado y sólo showroom.test en el alcance B2. No requiere cambiar DNS, Vercel ni la tienda real. El script anterior de Chrome manual quedó fuera de este circuito.

En el worktree del ERP, con PG17_BIN y PGTEST_DEPS del laboratorio PostgreSQL 17, ejecutar lo siguiente en PowerShell.

```powershell
$env:LEG_INTEG_SOLO = '1'
node supabase/verificaciones/pg_real_leg_integ/run.mjs --showroom
node supabase/verificaciones/pg_real_clarity_6c/run.mjs
```

| Cobertura | Evidencia |
|---|---|
| ERP | 38/38 con las nueve migraciones juntas. 24 controles del piloto en transacción revertida. A2 comprobado en réplica de Showroom, incluida invalidación al editar razón social, reconfirmación y retiro. Reemplaza la prueba de Elevel. |
| Solicitudes y documentos | Acceso sin pedido por correo simulado, host y bandeja aislados, arrepentimiento con pedido ficticio vinculado, borrador de privacidad visible en vista previa y ausente en tienda. Nunca aprobar documentos de ensayo. La entrega de correo real requiere una casilla interna. |
| Tienda | 14/14 en Chromium a 390 px. Classic, Mostrador 1 sin insignias, su respaldo Classic con insignias, Mostrador 2, Atelier 1, Distrito 1 y Momentum 1, como diseñador y visitante. En el marco se verifican el formulario, las escrituras, funciones, pedidos, beacon, atribución y etiquetas. En Classic se alternan dos talles excluyentes. Fuera del marco se comprueban el formulario, correo simulado, aviso único, rechazo, combo, carrito, checkout, pedido único y vínculo del consentimiento. El importe se lee cuando aparece la fila de ahorro. |
| Atelier 2 | 86/86 en el ensayo de combos para escritorio y celular. Verificado el pedido armado y bloqueado en desarrollo. La matriz visual general de Atelier 2 quedó omitida por falta de ATELIER2_URL. |
| Precios | Importe de demostración sin impuestos de $24.793 para un combo de $30.000 en carrito y checkout. La leyenda sólo se muestra con LEG-6 y configuración válida del servidor. En el ensayo se usó una cadena ficticia. No cambian cobros, descuentos ni contrato del pedido. |
| Privacidad | Build, 222/222 pruebas de tienda y contratos, 155/155 VIS-03A. Se verificó que una autorización almacenada espera la respuesta de B2 y respeta la vigencia del comercio. En G7, antes de la corrección se reprodujeron dos envíos periódicos del simulador con #token durante una espera de 1,9 s. Después hubo cero. El destino sensible pasa a otro documento y el anterior pierde la URL sensible mientras espera. Para reproducir sólo G7 se puede anexar `--solo-g7` a gestor.mjs. |
| WhatsApp | Pruebas de la función con LEG_BAJAS apagado contra main y la referencia histórica, dos empresas con distinto alcance, exclusión comercial y avisos transaccionales. Un error de lectura deja el comercial aprobado para reintentar. Recepción y baja por enlace verificadas con dobles. |
| Clarity | 297/297 en PostgreSQL 17, incluida la protección de las propuestas SQL. En tienda, 14/14 casos G1–G10 con el doble local. Dos pruebas del registro en copia temporal. Ver [evidencia con los fallos intermitentes](scripts/clarity-e2e/evidencia/2026-12-20/REVISION.md) y [procedimiento ante cambios de Microsoft](scripts/clarity-e2e/PROCEDIMIENTO.md). Se conserva la validación previa de V2. |

## Alcance del piloto

- Antes de publicar o cambiar un dominio, cotejar `supabase/verificaciones/leg_cierre_hosts_SOLO_LECTURA.sql` del ERP con los dominios actuales de cada comercio y el valor exacto del build. Verificar cada titular, incluida la tienda mayorista si comparte empresa. El alcance de consentimiento por empresa y el de Clarity por host son diferentes.
- Con `VITE_LEG_CONSENT=1`, usar `VITE_LEG_CONSENT_HOSTS` con hosts exactos separados por coma. Candidatos a verificar para esta entrega, sin esquema ni puerto, con www normalizado.

```text
prueba-etapa-a-borrar-2.procurva.app,rosariosportwear.com,rosariosportwear.procurva.app,mayoristarosario.procurva.app
```

- Usar `solo_habilitadas` y comprobar los modos efectivos. Evitar cualquier dominio activo fuera de la lista porque una primera visita allí omitiría el gestor. Agregar alias antes de publicarlos. Ante lista ausente o inválida, el comportamiento histórico consulta a todas. Si el almacenamiento no es accesible o consta modo activo previo se consulta igualmente. En piloto acotado, un fallo inicial de la RPC impide emitir. Mantener apagado el resto de los comercios y verificar uno de control.
- `VITE_LEG_TIENDA=1` habilita las lecturas diferidas y las rutas compartidas. Validar las respuestas públicas y el correo de Showroom antes de habilitar solicitudes para Rosario. El caso sin pedido para el correo es acceso a datos. Arrepentimiento requiere pedido. No crear ventas reales de prueba.
- Para bajas, desplegar la función corregida antes de permitir `LEG_BAJAS=1`. Comprobar ruta /baja y webhooks. Hacen falta los permisos de plataforma y de la empresa. Verificar el estado de todas las empresas antes de cualquier cambio global. LEG-6, publicación de plantillas, auditoría global y purgas conservan sus propias condiciones. No son requisitos para encender Clarity.
- Para Rosario validar la política visible y completa que menciona Microsoft Clarity, el preflight `clarity_v1_report_5_antes_de_activar_SOLO_LECTURA.sql`, aprobación puntual (archivo 6), lecturas y estado (7) y finalmente «Activar en mi tienda». Mantener la mayorista fuera. Comprobar en iPhone físico con Safari, Android y PC, incluidos rechazo, aceptación, rutas sensibles, checkout, revocación y enmascarado en el panel. Para V2 verificar primero el alcance de la llave general, el desafío del token del propio proyecto y los datos de la misma ventana. La aprobación manual del origen es una alternativa excepcional del piloto.
- Tras validar Rosario, conservar los controles por empresa. Antes de suspender la lista de hosts para una oferta general medir la demora de la consulta común en comercios sin activar. La oferta comercial no necesita activar automáticamente negocios, nuevas versiones ni funciones opcionales.

## Comprobaciones focalizadas del cierre

- Gestor y Clarity 133/133. Se cubre el vencimiento con el documento abierto y sin cambio de proyecto, con la vigencia del gestor y con el aviso anterior. También la baja en otra pestaña. Los límites de configuración y el control de rutas se conservan.
- En el build nuevo G1–G10 dieron 14/14 y L9–L15 dieron 7/7. La primera ejecución de límites fue 0/7 porque el laboratorio anterior carecía de leg_consent_config y el piloto se cerró. El laboratorio de límites ahora responde con B2 activo. En la primera ventana de un minuto se observaron 9, 6 y 3 envíos del simulador en navegación, segundo plano y reconexión. Al consultar de nuevo se corta. L14 y L15 confirmaron recarga y cero envíos tras detectar el cierre. La prueba de Atrás recargó el documento. La restauración desde caché se cubrió con el doble unitario. No prometer apagado instantáneo.
- La conexión de Showroom se verificó por host e identificador. El envío directo de prueba recibió HTTP 401 antes del despacho. Ningún mensaje registrado ni cola procesada. Se requiere resolver el permiso del canal interno antes de acreditar entrega.

## Revisión histórica de Classic del 20/12

FIN0 sigue en rojo por 14 archivos (49/50 con el canal de vista previa). No se modificó CLASSIC_APPROVED. Se conserva el cambio anterior de tarjeta por color en main (8798c1e). La solución de a6a67c3 y la prueba de 5a17b81 de la rama del diseñador se comparten sin alterar su lógica. Frente a esa rama sólo se agregan el import y la leyenda en el selector y la página. VIS-03 C8 contra 2c8c595 también falla tanto en main como en el PR, con 84 diferencias de rutas o bytes con catálogo apagado y 120 informativas con catálogo prendido. Antes de integrar revisar las dos guardas por separado. No reemplazar huellas en bloque.

| Archivos protegidos | Motivo |
|---|---|
| src/lib/previewMode.ts, src/lib/templatePreviewGuard.ts, src/lib/attribution.ts | Detectar al diseñador antes de crear el cliente y evitar escrituras y atribución. |
| src/lib/legal/bajas.ts, src/lib/legal/solicitudes.ts | Cortar operaciones legales en la vista previa. |
| src/lib/clarity/index.ts, src/lib/clarity/navegacionSegura.ts | Evitar iniciar Clarity en marcos, esperar la configuración de consentimiento y cerrar el intervalo de exposición de un fragmento sensible. |
| src/lib/consent/bandera.ts, src/lib/consent/estado.ts | Acotar el piloto y no liberar eventos ante configuración ausente en un host incluido. |
| src/components/LegComercial.tsx, src/components/combo/ComboGroupPicker.tsx, src/pages/Cart.tsx, src/pages/ComboPage.tsx | Reusar la leyenda de LEG-6 junto al importe y respetar el marcado de botones y textos. |
| src/components/combo/ComboSheet.tsx | Compartir las reservas por variante con el selector y la página. No duplicar la última unidad. |

Las tres V1 congeladas, main.tsx y la guarda compartida se mantienen intactos. El subtotal de V1 y Atelier 2 usa el punto compartido ClassicExtras. Mostrador lo presenta en su propio resumen.
