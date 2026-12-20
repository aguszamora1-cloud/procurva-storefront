# Cierre de LEG y Microsoft Clarity · 20/12/2026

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
| Tienda | Diez recorridos en Chromium a 390 px. Classic, Mostrador 2, Atelier 1, Distrito 1 y Momentum 1, como diseñador y como visitante. En el marco, intento real de enviar formulario, sondas de escrituras, funciones, pedidos y beacon, comprobación de atribución y etiquetas. Fuera del marco, formulario, llamada al correo simulado, aviso único, rechazo, combo, carrito, checkout, pedido único y vínculo del consentimiento. |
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

## Revisión de Classic

La prueba de integridad de Classic permanece en rojo (137 de 138 en el grupo). No se modificó CLASSIC_APPROVED. La revisión debe incluir la tarjeta por color de ComboGroupPicker que ya había cambiado en main (8798c1e). Revisar cada diferencia contra la última versión aprobada y, con autorización del dueño, registrar sólo las huellas de los contenidos revisados. Si hubo cambios concurrentes revisar la versión integrada. No reemplazar la lista en bloque.

| Archivos protegidos | Motivo |
|---|---|
| src/lib/previewMode.ts, src/lib/templatePreviewGuard.ts, src/lib/attribution.ts | Detectar al diseñador antes de crear el cliente y evitar escrituras y atribución. |
| src/lib/legal/bajas.ts, src/lib/legal/solicitudes.ts | Cortar operaciones legales en la vista previa. |
| src/lib/clarity/index.ts, src/lib/clarity/navegacionSegura.ts | Evitar iniciar Clarity en marcos, esperar la configuración de consentimiento y cerrar el intervalo de exposición de un fragmento sensible. |
| src/lib/consent/bandera.ts, src/lib/consent/estado.ts | Acotar el piloto y no liberar eventos ante configuración ausente en un host incluido. |
| src/components/LegComercial.tsx, src/components/combo/ComboGroupPicker.tsx, src/pages/Cart.tsx, src/pages/ComboPage.tsx | Reusar la leyenda de LEG-6 junto al importe y respetar el marcado de botones y textos. |

Las tres V1 congeladas, main.tsx y la guarda compartida se mantienen intactos. El subtotal de V1 y Atelier 2 usa el punto compartido ClassicExtras. Mostrador lo presenta en su propio resumen.
