# Incidencia independiente de combos · propuesta sin aplicar

Archivo protegido `src/components/combo/ComboGroupPicker.tsx`. El cambio 8798c1e8 del historial de main separó las tarjetas de un producto por color. La rama de diseño conserva ese archivo sin tocar. No recomiendo aprobar todavía la huella del archivo existente.

El caso usa un short con dos unidades M azules, una M roja, una S azul y cero S negras. La función de producción filtra las variantes por talle y unidades comprometidas. Cuando quedan cero o un color entra en la misma rama y vuelve a contar todos los talles. La prueba reproduce una tarjeta en XL sin stock y cuatro unidades disponibles en S en lugar de una. El impacto comprobado es de presentación del selector. No demuestra que se pueda vender sin stock.

## Reproducción desde el worktree de tienda

- `node scripts/diagnostico-combo-color.mjs` reproduce el fallo en el código actual. El proceso termina con error deliberadamente al verificar las cantidades esperadas.
- `node scripts/diagnostico-combo-color.mjs --propuesta` evalúa exclusivamente en memoria las dos correcciones funcionales junto con los helpers reales. Pasan la separación por color e imagen, la suma de reservas y carrito, el agotamiento total, los casos de un solo color o sin color, XL sin stock y S con una sola unidad. La propuesta no altera ninguna fuente ni huella.
- El [diff candidato](combo-color-propuesto.patch) elimina el import que queda sin uso, salta productos sin variantes aptas y cuenta únicamente las unidades del subconjunto visible. Se validó su aplicabilidad con git apply --check. La huella candidata está calculada sobre el contenido con LF. No constituye autorización.

## Resolución propuesta

Pedir una aprobación independiente para corregir el componente, manteniendo la tarjeta por color. Una vez integrado, convertir la reproducción en prueba normal del selector y validar en navegador la selección fija, el filtro por talle y la última unidad con dos usuarios. Revisar el hash efectivo después de compilar y probar. Actualizar exclusivamente su entrada de FIN0 si se aprueba explícitamente esa huella. No agrupar con las quince modificaciones del diseñador.

- Archivo de main y de la rama `b565a8ef95e592db7a92c0eedc42bcdd98caee6d2bd169163c3d3b168242064a`
- Candidato sin aplicar `68a3f87c9eb130d3629c693061d78ad3c15ed66a379a967e9438fb0dec3b756a`
