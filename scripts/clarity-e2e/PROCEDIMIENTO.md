# Clarity: procedimiento ante cambios y apagado de emergencia

Piloto de Microsoft Clarity en la tienda. Lo usan quien recibe un aviso del control diario y quien opera el piloto.

## 0. Cómo está protegido

Clarity carga sólo si se cumplen **todas** estas condiciones:

1. **Build:** las variables `VITE_CLARITY_*` permiten el par empresa + dominio, y la búsqueda está resuelta.
2. **Llave de la tienda:** el payload *fresco* de la tienda trae `settings.clarity === "activo"`. No vale la caché de sessionStorage. Ver `src/lib/clarity/llave.ts`.
3. **Consentimiento:** el visitante aceptó en el aviso. La publicidad siempre va denegada.
4. **Ruta y parámetros:** fuera de checkout y reseñas, sin parámetros sensibles, sin vista previa ni iframe.

Si cualquiera de las cuatro falla, Clarity no se carga, y la tienda funciona igual.

## 1. Avisos del control diario

El control corre en GitHub Actions todos los días a las 09:00 ART (`.github/workflows/clarity-vigilancia.yml`). También se puede correr a mano:

```
node scripts/clarity-e2e/vigilancia.mjs --todos
```

| Código | Qué significa | Qué hacer |
|---|---|---|
| `10` | Microsoft cambió la versión, el contenido o la plantilla del tag | El workflow ya corrió P1–P8 sobre la tienda sintética. Si dieron BIEN: revisar la evidencia (artefacto) y registrar (§4). Si sólo falló P8: repetir P8 en el laboratorio local antes de decidir. |
| `20` · `track: true` | Alguien volvió a encender Cookies en el panel: reaparecen MUID y `c.gif` | Apagar Cookies en el panel. Hasta que esté hecho: apagado de emergencia. |
| `20` · faltan parámetros | Se borraron parámetros enmascarados del panel | Volver a cargarlos. El código igual bloquea los 52: no hace falta apagar. |
| `20` · host de subida | Microsoft cambió el destino de los envíos | Si no es `*.clarity.ms`: apagado de emergencia. |
| `30` | El tag no tiene configuración: proyecto borrado, ID equivocado o caída de Microsoft | Clarity no carga y la tienda funciona igual. Revisar el panel. |
| `40` | Regresión de privacidad confirmada | Apagado de emergencia, guardar el artefacto de la corrida, avisar a Microsoft. No reactivar hasta que una verificación dé BIEN. |

Mientras haya un `10` sin registrar, la versión **no** está validada. El aviso se repite todos los días en el mismo issue (etiqueta `clarity-vigilancia`). Se cierra a mano cuando el registro entra a `main`.

### Entre la detección y la validación

El piloto no fija ni aloja el script: carga el de Microsoft. Cuando Microsoft publica una versión nueva:

1. **Desde que Microsoft la publica hasta el control siguiente** (hasta 24 h, porque el control corre una vez por día): los visitantes que aceptaron reciben la versión nueva, sin verificar. Nadie lo sabe todavía.
2. **Control (09:00 ART):** detecta el cambio (`10`) y corre P1–P8 en el acto, en menos de una hora:
   - Si falla la privacidad (P1–P7), el código es `40`: issue y apagado de emergencia (§2), que ejecuta una persona.
   - Si sólo falla el rendimiento (P8), el código sigue en `10`: se repite P8 en local y se decide.
   - Si da BIEN, el código sigue en `10` hasta el registro.
3. **Hasta el registro:** la versión sigue cargando en producción. Las pruebas BIEN dan evidencia de que respeta la privacidad, pero **no** la validan. La valida una persona al registrarla (§4).

Lo que siempre vale, valide o no la versión:
- el consentimiento;
- las rutas y los parámetros excluidos;
- la configuración del panel (Cookies apagadas, parámetros enmascarados);
- el bloqueo por código de los 52 parámetros.

La ventana sin verificar es como máximo de 24 h más el tiempo de reacción de una persona. Para achicarla, se puede subir la frecuencia del control (`cron` del workflow). El control sin pruebas tarda menos de un minuto.

**Límite conocido:** Microsoft puede servir versiones distintas a cada proyecto. El control **lee** todos los proyectos del registro, pero las **pruebas** corren sólo sobre el de laboratorio, para no ensuciar las grabaciones reales. Si el proyecto de producción recibe una versión que el laboratorio todavía no tiene, el aviso `10` lo muestra, pero no se puede probar hasta que llegue al laboratorio. En ese caso, decidir si se apaga.

## 2. Apagado de emergencia (sin deploy)

1. Ejecutar `scripts/clarity-e2e/sql/llave-2-apagar.sql` en Supabase. Lo hace el dueño: una persona, nunca un script automático. Pone `clarity: "apagado"` en los settings de las tiendas de la empresa.
   - **No borrar la clave a mano.** Una pestaña del ERP abierta antes del apagado que guarda después volvería a escribir `"activo"`. Con `"apagado"`, el Guardar del ERP conserva el valor de la base (probado con el `mergeSettings` real de `OnlineCatalog.tsx`).
2. **Efecto (no es instantáneo):** la llave se lee una sola vez por carga completa de la página. No hay intervalo de comprobación.
   - Los documentos nuevos dejan de cargar Clarity apenas se guarda el cambio.
   - Una pestaña ya abierta con Clarity, en primer o segundo plano, sigue grabando mientras navega por la SPA. Deja de grabar en su próxima carga completa: recargar, abrir un enlace en una pestaña nueva o entrar al checkout (que ya es una carga completa).
   - Una página restaurada con «Atrás» desde la caché del navegador usa la llave que tenía en memoria. Si tenía Clarity, sigue hasta la próxima carga completa.
   - Sin conexión, Clarity no puede enviar. Al volver la conexión, la pestaña sigue con la llave que tenía.
   - Si una pestaña recibe la llave cerrada con Clarity presente, avisa la revocación a Clarity, borra `_clck` y `_clsk`, y recarga.
3. **Verificar:** en la tienda, `window.__pcClarityDiag` tiene que mostrar `llave: 'cerrada'` y `motivo: 'llave_cerrada'`. Además, no tiene que haber pedidos a `clarity.ms`.
4. **Si hace falta cortar también las pestañas ya abiertas:** borrar el proyecto en el panel de Microsoft. Es irreversible y se pierden las grabaciones. Después de borrarlo, el tag pasa a responder vacío y Clarity no carga en ningún lado. Las pestañas que ya tienen el script lo tienen en memoria, y Microsoft no documenta si dejan de enviar.

Un payload que llega sin el campo, con otro valor o con la RPC caída también apaga Clarity. Un error nunca lo enciende.

## 3. Pruebas obligatorias ante un cambio de versión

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

## 5. Cambios en el código del piloto

Cada PR que toca Clarity, el aviso, la llave o el registro corre `.github/workflows/clarity-pr.yml`: pruebas unitarias, rutas excluidas y tipos. Las E2E con la tienda grabada se corren en el laboratorio local, y su resultado va en el PR:

- `e2e.mjs`
- `aviso.mjs`
- `llave.mjs`
- `llave-limites.mjs` (pestañas abiertas, segundo plano, «Atrás», sin conexión)
- `gestor.mjs` (LEG B2: con el gestor de consentimiento prendido, Clarity sólo carga con «Uso de la tienda» y las rutas legales, `token` y el checkout siguen excluidos; necesita `dist-C` construido además con `VITE_LEG_TIENDA=1` y `VITE_LEG_CONSENT=1`, y la tienda grabada, no la sintética)
- `real.mjs`

Todas aceptan la carpeta `sintetica` en lugar de una grabación.
