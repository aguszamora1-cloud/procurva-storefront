# Microsoft Clarity en ProCurva

## 0. Quién puede recibir el script

La tienda necesita `VITE_CLARITY_ENABLED=1`, búsqueda resuelta (`VITE_CLARITY_BUSQUEDA_RESUELTA=1`), una respuesta fresca válida de `clarity_config_tienda(host)` y una elección vigente que permita el análisis de comportamiento. Con LEG B2 activo decide la categoría «Uso de la tienda». Publicidad para Clarity siempre denegada. Siguen todas las exclusiones de ruta, parámetros sensibles, vista previa y marcos. La llave antigua en settings quedó obsoleta.

El servidor exige plataforma habilitada, comercio autorizado según el alcance, conexión verificada, activación solicitada, host admitido y lectura vigente. Una versión sin autorización pausa preventivamente las conexiones vigentes. Con la configuración actual, el control corre cada 10 minutos y la autorización caduca a los 30 minutos sin renovación. Para recuperarse hacen falta al menos tres lecturas buenas que cubran 10 minutos o más. El cron y la tienda no comprueban el hash de cada descarga. Microsoft puede alternar versiones entre lecturas y proyectos.

## 1. Operación ante cambios de Microsoft

Mantener los dos controles. El responsable técnico revisa el aviso diario de GitHub Actions a las 09:00 ART y las versiones en revisión del ERP antes de habilitar un comercio o investigar una pausa. El workflow `.github/workflows/clarity-vigilancia.yml` lee los proyectos del registro, hoy el laboratorio. El control de producción consulta cada conexión. Una corrida verde en GitHub no demuestra cuál es la versión que recibe Rosario.

| Código | Acción |
|---|---|
| 10 | Cambió la versión, el hash o la plantilla del tag. Examinar P1–P8 del artefacto. Si cambió contenido bajo el mismo número, suspender la autorización previa y revisar el reemplazo sin dejar dos hashes vigentes. |
| 20 | Revisar Strict, Cookies OFF, track, content, destinos y lista de parámetros. Si hay riesgo de transmisión, aplicar §2. Corregir la configuración antes de registrar. |
| 30 | Tag ausente o inválido. Mantener la pausa, revisar estado del proyecto y volver a leer. |
| 40 | Falló P1–P7. Aplicar §2, guardar evidencia, distinguir una muestra faltante de una fuga. Escalar a Microsoft si se confirma la regresión. |

El issue `clarity-vigilancia` concentra las alertas. Por cada versión observada cotejar versión exacta, SHA-256 y bytes del script, hash normalizado del tag, destinos (incluido report) y configuración. Conservar el resumen y el digest del ZIP antes de su vencimiento. Si alternan estable y beta se evalúa cada una por separado. Ante una versión ausente del laboratorio, usar el procedimiento forzado de §3. Nunca probar con compradores.

Una ausencia de muestras no demuestra una fuga ni aprueba. Conservar los fallos. Para P5 comprobar la misma sesión en SPA y recarga y el mismo usuario en nueva pestaña y perfil reabierto. Para P8, descartar mediciones incompletas y repetir en laboratorio si no existe ya otra corrida válida. Reutilizar evidencia completa posterior para el mismo archivo y configuración si no hay regresión sin explicar. Un resultado positivo aislado no invalida una fuga confirmada. Si cambian los controles afectados, repetirlos. Los umbrales siguen en §3.

## 2. Emergencia y recuperación

El responsable autorizado pausa el comercio afectado o, para riesgo compartido, usa `supabase/verificaciones/clarity_v1_8_APAGADO_GLOBAL_emergencia.sql` del ERP. Verificar con `clarity_v1_7_estado_piloto_SOLO_LECTURA.sql`, respuesta NULL del host y cero tráfico a Clarity en una carga nueva. Las pestañas visibles con el script consultan cada cinco minutos y al recuperar visibilidad con límite de frecuencia. Una pestaña suspendida o sin red puede demorar. No prometer apagado instantáneo.

Recuperar sólo tras resolver el incidente y revisar la evidencia. Si hubo apagado global, autorización expresa para reabrir en `solo_aprobadas` con el archivo 5. Verificar nuevamente el archivo 7, el estado solicitado por cada comercio y las exclusiones. Mantener pedidos y pagos disponibles. No modificar settings históricos ni borrar proyectos.

## 3. Pruebas obligatorias ante un cambio de versión

Evidencia individual con los mismos umbrales para [0.8.78 y 0.8.82-beta](evidencia/2026-12-20/REVISION.md) y [0.8.81-beta](evidencia/2026-12-21/REVISION.md). Ninguna se registra por superar las pruebas. Comprobar de nuevo el contenido que se sirve al decidir.

| Prueba | Dónde | Qué verifica |
|---|---|---|
| P1–P5 (`cookies.mjs`, configuración B) | GitHub Actions y laboratorio local | Sin `c.gif`, sin cookies de terceros, sólo `_clck` y `_clsk`, señal `[5,0,1]`, continuidad de sesión |
| P6 (`parametros.mjs`) | GitHub Actions y laboratorio local | Los parámetros del panel se enmascaran antes de transmitir |
| P7 (`real.mjs`) | GitHub Actions y laboratorio local, sobre la **tienda sintética** | La tienda con el script real: aislamiento, checkout, rechazo, revocación, Strict, caída del script |
| P8 (`perf-real.mjs`) | GitHub Actions y laboratorio local, sobre la tienda sintética | LCP +100 ms, INP +20 ms en escritorio y +35 ms en celular (excepción aprobada el 29/11), TBT +50 ms, CLS 0; p75 ≤ 1,5 × límite. INP absoluto con Clarity: p75 ≤ 200 ms. Una tienda sin Clarity habilitado no paga costo ni pide el script. Una medición incompleta es inválida y no aprueba |

La tienda sintética (`tienda-sintetica.mjs`, carpeta `sintetica/`) tiene todos los datos inventados. No hay grabaciones, respuestas de APIs ni datos de comercios. Nunca se suben grabaciones al repositorio.

En el laboratorio local corre todo junto:

```
node scripts/clarity-e2e/vigilancia.mjs --verificar --forzar --dists=<dir con lab-real y lab-A> --sintetica --cert=<dir> --rendimiento
```

`--har=<grabación local>` sigue sirviendo para contrastar con la tienda real en la PC, sin subirla.

Para generar un certificado descartable: `node scripts/clarity-e2e/cert-laboratorio.mjs <dir>`.

### Probar una versión que el laboratorio todavía no recibe

Microsoft puede servirle a producción una versión que al proyecto de laboratorio no le llegó (pasó el 04/12/2026 con `0.8.80-beta`: el servidor la recibía y esta PC no). Para probarla igual:

```
node scripts/clarity-e2e/tag-forzado.mjs <dir cert> <versión> [--report=<url>]     # queda escuchando en 127.0.0.1:443
CLARITY_E2E_TAG_FORZADO=1 CLARITY_E2E_VERSION_FORZADA=<versión> node scripts/clarity-e2e/vigilancia.mjs --verificar --forzar ...
```

`tag-forzado.mjs` responde el tag real de Microsoft cambiando sólo la versión del script (y, si se pide, el destino `report`). El script y los envíos siguen yendo a Microsoft. La evidencia queda con `forzada: true` y el sha256 del script de esa versión.

### El destino `report`

`report` es una clave opcional del tag: la dirección donde `clarity.js` avisa a Microsoft de sus propios errores. Manda `{v, p, u, s, n, m, e}` (versión, proyecto, usuario, sesión, número de página, mensaje y pila). Ese envío **no** pasa por el enmascarado ni por la lista de parámetros del panel.

```
CLARITY_E2E_TAG_FORZADO=1 node scripts/clarity-e2e/reporte.mjs <projectId> <dist lab-real> <dir cert> <salida>
```

El servidor (ERP, `clarity_evaluar_lectura`) acepta sólo las rutas verificadas con esta prueba. Una ruta nueva pausa todas las conexiones hasta correrla con `--report=<ruta nueva>` y agregarla por migración.

## 4. Registrar una versión

Lo hace una persona, después de revisar la evidencia:

```
node scripts/clarity-e2e/vigilancia.mjs --registrar=<verificacion.json> --responsable="<nombre>"
```

- El registro modifica `versiones-verificadas.json` y entra por PR.
- Sólo con P1–P8 la versión queda «validada».
- Con P1–P7 queda «privacidad validada, falta rendimiento».
- Con P1–P6 queda «privacidad sintética validada, faltan P7 y rendimiento».
- En los tres casos se registra sólo si la verificación dio BIEN. Si no queda «validada», el control sigue avisando.

El registro en Git y la autorización en la base son decisiones diferentes. La persona revisora comprueba los resultados brutos, confirma que no hay señales de incumplimiento y firma con su nombre. El comando rechaza pruebas incompletas que se presenten como completas, contradicciones y configuración insegura. Ningún proceso automático firma ni escribe en la base.

Después del PR, con permiso explícito por versión, volver a cotejar lo servido y aplicar una propuesta individual del ERP con su evidencia, sólo si sigue en revisión y la plantilla sigue reconocida. Si ya está bloqueada, si cambió el hash o apareció otro destino, detener la propuesta. Validar una fila, auditoría y recuperación por lecturas. La aprobación de versión puede reanudar otras conexiones ya solicitadas. No habilita nuevos comercios. Cerrar el aviso tras conciliar el registro con el control del ERP. Para retirar una autorización usar el control administrativo de versión y verificar las conexiones. Mantener independiente la analítica V2.

Ver [revisión y propuestas del 20/12/2026](evidencia/2026-12-20/REVISION.md).

## 5. Cambios en el código del piloto

Cada PR que toca Clarity, el aviso, la llave o el registro corre `.github/workflows/clarity-pr.yml`: pruebas unitarias, rutas excluidas y tipos. Las E2E con la tienda grabada se corren en el laboratorio local, y su resultado va en el PR:

- `e2e.mjs`
- `aviso.mjs`
- `llave.mjs`
- `llave-limites.mjs` (pestañas abiertas, segundo plano, «Atrás», sin conexión)
- `gestor.mjs` (LEG B2: con el gestor de consentimiento prendido, Clarity sólo carga con «Uso de la tienda» y las rutas legales, `token` y el checkout siguen excluidos; necesita `dist-C` construido además con `VITE_LEG_TIENDA=1` y `VITE_LEG_CONSENT=1`, y la carpeta de datos sintéticos o la grabación local)
- `real.mjs`

Usar la carpeta `sintetica` para G1–G10. Reservar las grabaciones locales para contrastes puntuales.
