# CLAUDE.md

Instrucciones para Claude Code en el storefront de ProCurva (tiendas online).

## Reglas de UI (evitar aspecto genérico de IA)

Aplicar estas reglas en todos los módulos nuevos y en cualquier pantalla existente que se modifique:

1. **Sin bordes izquierdos de color:** no usar franjas verticales de colores en el borde izquierdo de cards o filas de listas/tablas.
2. **Sin textos de ayuda obvios:** evitar subtítulos largos debajo de encabezados y textos explicativos innecesarios debajo de cada input. Dejar etiquetas claras y concisas.
3. **Nunca anidar modales:** no abrir un modal sobre otro ni sumar modales de confirmación encadenados. Resolver búsquedas, selecciones o agregados inline (dropdown/autocomplete) dentro del mismo modal o vista.
4. **Copy simple y estándar:** usar nombres directos y reconocibles de ERP (`Ventas`, `Stock`, `Caja`, `Pedidos`, `Clientes`). Prohibidas las frases poéticas, motivacionales o conversacionales en encabezados y secciones.
5. **Cortar ruido visual:** no agregar saludos genéricos («Bienvenido de nuevo...») ni metadatos redundantes en cada fila; mostrar solo los datos necesarios para operar.
6. **Badges solo para excepciones:** los estados normales o esperados (`Entregado`, `Pagado`, `Activo`, `Al día`) van en texto gris plano. Reservar pills/badges de color únicamente para excepciones o alertas que requieren acción (`Pendiente`, `Demorado`, `Sin stock`, `Error`).
7. **Sin layout shift:** reservar siempre dimensiones fijas (alto/ancho o aspect-ratio) para imágenes, fotos de productos y bloques asíncronos antes de que carguen.
8. **Filas completas clickeables:** en listas y tablas de navegación, evitar botones repetitivos de «Ver» al final de cada fila; hacer clickeable toda la fila con hover sutil y un chevron (`>`) a la derecha.
9. **Respetar convenciones reales:** ubicar totales y resúmenes justo arriba del botón de acción principal (por ejemplo, `Total` pegado arriba de `Confirmar` o `Cobrar`), siguiendo patrones conocidos de apps reales.
10. **Skeletons fieles al layout real:** no usar bloques genéricos iguales para todas las cargas; cada skeleton debe imitar la geometría real de la vista que está cargando (miniaturas, filas, columnas, líneas de texto).
