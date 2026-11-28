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
| `10` | Microsoft cambió la versión, el contenido o la plantilla del tag | El workflow ya corrió P1–P6. Si dieron FALLA: apagado de emergencia (§2) el mismo día. Si dieron BIEN: correr P7 y P8 en el laboratorio local (§3) y registrar (§4). |
| `20` · `track: true` | Alguien volvió a encender Cookies en el panel: reaparecen MUID y `c.gif` | Apagar Cookies en el panel. Hasta que esté hecho: apagado de emergencia. |
| `20` · faltan parámetros | Se borraron parámetros enmascarados del panel | Volver a cargarlos. El código igual bloquea los 52: no hace falta apagar. |
| `20` · host de subida | Microsoft cambió el destino de los envíos | Si no es `*.clarity.ms`: apagado de emergencia. |
| `30` | El tag no tiene configuración: proyecto borrado, ID equivocado o caída de Microsoft | Clarity no carga y la tienda funciona igual. Revisar el panel. |
| `40` | Regresión de privacidad confirmada | Apagado de emergencia, guardar el artefacto de la corrida, avisar a Microsoft. No reactivar hasta que una verificación dé BIEN. |

Mientras haya un `10` sin registrar, la versión **no** está validada. El aviso se repite todos los días en el mismo issue (etiqueta `clarity-vigilancia`). Se cierra a mano cuando el registro entra a `main`.

**Límite conocido:** Microsoft puede servir versiones distintas a cada proyecto. El control **lee** todos los proyectos del registro, pero las **pruebas** corren sólo sobre el de laboratorio, para no ensuciar las grabaciones reales. Si el proyecto de producción recibe una versión que el laboratorio todavía no tiene, el aviso `10` lo muestra, pero no se puede probar hasta que llegue al laboratorio. En ese caso, decidir si se apaga.

## 2. Apagado de emergencia (sin deploy)

1. Ejecutar `scripts/clarity-e2e/sql/llave-2-apagar.sql` en Supabase. Lo hace el dueño: una persona, nunca un script automático. Saca `clarity` de los settings de las tiendas de la empresa.
2. **Efecto:**
   - Los documentos nuevos dejan de cargar Clarity apenas se guarda el cambio.
   - Una pestaña ya abierta con Clarity deja de grabar en su próxima carga completa. La entrada al checkout ya es una carga completa.
   - Si una pestaña recibe la llave cerrada con Clarity presente, avisa la revocación a Clarity, borra `_clck` y `_clsk`, y recarga.
3. **Verificar:** en la tienda, `window.__pcClarityDiag` tiene que mostrar `llave: 'cerrada'` y `motivo: 'llave_cerrada'`. Además, no tiene que haber pedidos a `clarity.ms`.
4. **Último recurso** (irreversible, se pierden las grabaciones): borrar el proyecto en el panel de Microsoft. El tag pasa a responder vacío y Clarity no carga en ningún lado.

Un payload que llega sin el campo, con otro valor o con la RPC caída también apaga Clarity. Un error nunca lo enciende.

## 3. Pruebas obligatorias ante un cambio de versión

| Prueba | Dónde | Qué verifica |
|---|---|---|
| P1–P5 (`cookies.mjs`, configuración B) | GitHub Actions y laboratorio local | Sin `c.gif`, sin cookies de terceros, sólo `_clck` y `_clsk`, señal `[5,0,1]`, continuidad de sesión |
| P6 (`parametros.mjs`) | GitHub Actions y laboratorio local | Los parámetros del panel se enmascaran antes de transmitir |
| P7 (`real.mjs`) | Laboratorio local (tienda grabada) | La tienda con el script real: aislamiento, checkout, rechazo, revocación, Strict, caída del script |
| P8 (`perf-real.mjs`) | Laboratorio local | LCP +100 ms, INP +20 ms, TBT +50 ms, CLS 0; p75 ≤ 1,5 × límite |

En el laboratorio local corre todo junto:

```
node scripts/clarity-e2e/vigilancia.mjs --verificar --forzar --dists=<dir con lab-real y lab-A> --har=<grabación> --cert=<dir> --rendimiento
```

Para generar un certificado descartable: `node scripts/clarity-e2e/cert-laboratorio.mjs <dir>`.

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
- `real.mjs`
