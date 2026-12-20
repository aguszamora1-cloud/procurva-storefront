# Revisión de Clarity del 20 de diciembre de 2026

**Dos candidatas pendientes de firma.** El registro Git, la autorización del ERP y la aprobación de Rosario son independientes. No se ejecutó ninguna de las tres. El control diario terminó con código 10 por cambios pendientes de registro, aunque el laboratorio dio bien.

| Archivo y SHA-256 del script | Corrida | Propuesta ERP en supabase/verificaciones |
|---|---|---|
| [0.8.78](0.8.78.json) · 74.021 bytes · `485ac38df16d60e1a055fc05662d6eea1e91b52c49adeffb03fc8e886da645e5` | [20/12](https://github.com/aguszamora1-cloud/procurva-storefront/actions/runs/50652347249) | `clarity_cierre_0_8_78_NO_EJECUTAR_SIN_OK.sql` |
| [0.8.82-beta](0.8.82-beta.json) · 74.256 bytes · `1c4cd64e037adfa8b32f7691c7a27001c9fdf23cbfa7896dcfdb276a6a61f868` | [19/12](https://github.com/aguszamora1-cloud/procurva-storefront/actions/runs/50511209885) | `clarity_cierre_0_8_82-beta_NO_EJECUTAR_SIN_OK.sql` |

Los JSON reproducen verificacion.json con dos diferencias. La ruta local del runner se sustituyó por el enlace del artefacto y se añadió digestZip verificado. Ambos provienen de la tienda sintética sobre `79b5b60`, con el mismo tag normalizado `d37f218ed601955cbbbd8f1969dc3cc6f33b48871ed3ae27a7d87e764b3d65aa`, ya reconocido por el ERP, y sincronización condicionada. Los informes de cookies y tienda real corresponden a las versiones indicadas. P8 se atribuye a la corrida, sin hash por muestra. No se incluyeron cookies de sesión ni grabaciones.

| Control | Resultado de ambas corridas |
|---|---|
| P1–P4 | Cero c.gif, cero cookies de terceros o Set-Cookie de Microsoft, sólo _clck y _clsk propias. Señal [5,0,1]. |
| P5 | Siete pasos con muestras. Misma sesión en navegación y recarga. Mismo usuario al abrir pestaña y al volver. |
| P6 | Los 50 parámetros del panel se enmascaran antes del envío. Las exclusiones del código son adicionales. |
| P7 | 10/10 con script real y datos ficticios, R1–R6, R9–R11 y R13. |
| P8 | Ocho corridas, sin cobertura insuficiente, fallos ni reintentos. Cargó en la tienda de prueba y quedó fuera de la tienda de control. |

## Resultados intermitentes

[14/12](https://github.com/aguszamora1-cloud/procurva-storefront/actions/runs/49203565979) y [17/12](https://github.com/aguszamora1-cloud/procurva-storefront/actions/runs/50116020401), misma huella 0.8.78. P5 falló en ambos. Faltan por completo 6-pestana y 8-vuelve en porPaso. Las muestras restantes mantienen el usuario y no hubo cargas sin decodificar. Esas corridas no permiten comprobar continuidad, tampoco demuestran por qué faltaron envíos. El 14 además P8 tuvo sólo 3/8 muestras en otra tienda, escritorio, repetida. Se excluyen ambas corridas. [15/12](https://github.com/aguszamora1-cloud/procurva-storefront/actions/runs/49507771721) y 20/12 sí cubren las pruebas. Ante recurrencia, conservar la pausa e inspeccionar envíos y decodificación antes de aceptar el caso.

No extender el resultado a 0.8.83-beta, 0.8.84-beta ni a otra huella. El [historial diario](https://github.com/aguszamora1-cloud/procurva-storefront/issues/39) conserva los avisos. Los estados antiguos de 0.8.77 y 0.8.80-beta en Git son distintos de los del ERP. Mantener su historial y revisar si vuelven a servirse.

## Alcance en la tienda actual

La revisión local detectó un caso distinto de P5. Durante un cambio a #token con Clarity ya cargado, el simulador emitió la URL mientras llegaba el HTML. Con una demora deliberada de 1,9 s se reprodujeron dos envíos periódicos. El cambio en navegacionSegura.ts retira la dirección sensible antes de la espera. G7 quedó con cero envíos de esa URL y sin tag en el documento de destino. El control local usa un doble, sin tráfico a Microsoft. Para publicar debe incluirse la corrección en el build y conservarse G7. P1–P8 califican el script en la corrida indicada y no certifican por sí solas el build de la tienda.

## Registro manual tras revisar

Ensayo local sin modificar el registro real con `node --test scripts/clarity-e2e/registro.test.mjs`. Para registrar, la persona responsable sustituye el nombre y ejecuta únicamente la línea correspondiente a cada versión que apruebe. Revisar el diff y enviar por PR. Confirmar por separado la beta.

```sh
node scripts/clarity-e2e/vigilancia.mjs --registrar=scripts/clarity-e2e/evidencia/2026-12-20/0.8.78.json --responsable="<nombre>"
node scripts/clarity-e2e/vigilancia.mjs --registrar=scripts/clarity-e2e/evidencia/2026-12-20/0.8.82-beta.json --responsable="<nombre>"
```

Las propuestas de base de datos vienen deshabilitadas con responsable NULL. Aplicar el [procedimiento](../../PROCEDIMIENTO.md) sólo tras verificar lo servido a fecha de ejecución. El control de Microsoft puede cambiar entre revisiones. Si alterna una versión sin aprobar, se mantiene el riesgo de pausa global.
