# Verificación comercial de Tienda Online

20 de diciembre de 2026 · `feat/tienda-diseno-integracion` · Node 24.13.0.

## Alcance y reproducción

Desde la raíz del worktree de storefront, con las dependencias ya instaladas, ejecutar `node --test scripts/pilot-commercial.test.mjs` para los ocho casos nuevos. Para repetir la batería completa de este informe se usó el siguiente comando.

```powershell
node --test --test-reporter=spec scripts/cart-amounts.test.mjs scripts/cart-cash-recovery.test.mjs scripts/cart-combos.test.mjs scripts/cart-pricing.test.mjs scripts/check-preview-channel.mjs scripts/combo-engine.test.mjs scripts/combo-promotions.test.mjs scripts/combo-texts.test.mjs scripts/consent.test.mjs scripts/datos-recordados.test.mjs scripts/installments-explicit.test.mjs scripts/online-cash.test.mjs scripts/pay-methods.test.mjs scripts/purchase-options.test.mjs scripts/shipping-promise-explicit.test.mjs scripts/tier-purchase.test.mjs scripts/template-cart.test.mjs scripts/clarity.test.mjs scripts/leg-comercial.test.mjs scripts/vis03a/c5-eventos.test.mjs scripts/vis03a/c13-mayorista.test.mjs scripts/pilot-commercial.test.mjs
```

**Resultado de la batería comercial** · 428 casos aprobados, 0 fallos y 0 omitidos en 28,64 segundos. Incluye los 8 nuevos. La primera corrida de las suites previas registró un fallo en datos-recordados por acceso a VITE_DESIGN_PILOT sin import.meta.env en Node. Después de corregir la lectura del entorno se volvieron a ejecutar todos los archivos de la lista. Esta cifra es parcial respecto de las pruebas de todo el proyecto.

El archivo nuevo carga con esbuild las bibliotecas de la rama en memoria. Habilita los dos interruptores de plantillas y del piloto en ese contexto de prueba. Cada caso usa un documento, almacenamiento, Supabase y transporte HTTP simulados. Las URL de salida son ficticias, la cadena del origen del ERP solo permite identificar el marco. No usa credenciales, datos de una tienda ni un servidor de ensayo. Las líneas de consola de autoconfirmación y bloqueo se producen dentro de esa simulación.

## Qué se verificó

| Caso | Comprobación observable |
| --- | --- |
| Minorista | Dos unidades a $10.000 de lista o $9.000 por transferencia, promoción de 20% sobre cada base y cupón de 10%. Los subtotales dan $16.000 y $14.400. El cupón descuenta $1.440. Con envío de $1.300 el contrato de pedido lleva $14.260. La confirmación simulada usa el identificador devuelto por deduplicación. Se prueban también alcance, mínimo, canal e incompatibilidad del cupón. |
| Cotización | MiCorreo agrupa cantidades, diferencia empresa y CP, rechaza CP inválido y conserva el aislamiento del error de origen. Se verifica tarifa a domicilio y a sucursal, plazo, agencia, costo desconocido, canal, envío gratuito y exclusión del beneficio. |
| Mayorista | El talle limitante habilita dos curvas azules. Negro no tiene stock. Dos curvas y dos packs de tres prendas suman 12 unidades y $55.200. Se verifican escalas, umbrales, retiro, identificadores de variantes, packs mixtos y curvas surtidas. Minorista no hereda el mínimo. Estas rutas compartidas no habilitan Galería para mayorista. |
| Stock y rechazo | La consulta prioriza catalog_stock y cae en stock si falta esa columna. Se validan empresa y variante del aviso de faltantes. Los rechazos de stock, combo y cupón conservan los códigos esperados e impiden autoconfirmar. |
| Cobro | Se prueban oferta explícita de cuotas, transferencia con cuenta propia o por pasarela, preferencia de tarjeta, restricción a saldo de Mercado Pago, GoCuotas, retorno al origen y ausencia de autoconfirmación para pagos online. |
| Analítica | El control público genera eventos locales de prueba solo con tienda resuelta, respeta slug y canal al cambiar de comercio y conserva la empresa del evento publicitario. |
| Vista previa | Un marco reconocido del diseñador con comparar=1 bloquea pedidos, ambas pasarelas, analítica propia y CAPI antes del intercambio de mensajes. La defensa del transporte rechaza escrituras a tabla, RPC y funciones, e intercepta sendBeacon. Cero llamadas a proveedores y sin identificador persistente del visitante. |
| Combo | Camisa y falda de $10.000 forman un combo de $16.000 sin acumular cupón. Se comprueban descuento, grupos, juegos y precio original en la solicitud. |

Las suites previas complementan estos casos con consentimiento, Clarity, datos recordados, eventos, precios, paridad del carrito, compra por escalas, combos y canal de vista previa. Los casos nuevos ejercitan funciones de producción con las entradas que normalmente prepara Checkout.tsx. El total y la modalidad se suministran explícitamente al adaptador. El recorrido visual del formulario, el cálculo dentro de React, la validación transaccional del servidor, RLS y los proveedores conectados requieren evidencia adicional. La rama del ERP y sus pruebas SQL cubren por separado los permisos de edición, almacenamiento y recuperación de diseños.

## Protocolo pendiente para infraestructura conectada

Ejecutar únicamente en un proyecto de pruebas autorizado con dos empresas sintéticas, canales minorista y mayorista, usuarios de permisos distintos y claves de sandbox. Deshabilitar correo, WhatsApp, campañas, etiquetas publicitarias, logística y credenciales reales. Interceptar salidas por defecto y permitir exclusivamente los dobles y sandboxes acordados. Si un proveedor carece de sandbox, registrar el caso como pendiente y mantener el doble. No usar este protocolo sobre producción.

1. Registrar versiones, banderas, configuración efectiva y conteos iniciales de pedidos, stock, movimientos, eventos, canjes y confirmaciones. Abrir cada comercio con el piloto apagado, habilitarlo solo para A y comprobar que B y una sesión sin permiso mantienen su diseño. Repetir con enlace directo, recarga y dos pestañas.
2. En vista previa del ERP abrir inicio, ficha, carrito y checkout. Probar acciones de compra durante carga, tras montaje y después de perder el canal. Verificar en red y en datos de prueba que no hay pedidos, pagos, redenciones, visitantes, eventos, créditos ni comunicaciones. Repetir con empresa o canal incorrectos y exigir que no haya confirmación de montaje para publicar.
3. En tienda pública de ensayo repetir los importes de la tabla desde el navegador. Contrastar carteles, detalle del pedido y desglose recibido en ERP. Validar el mínimo al cruzar el umbral por una unidad y por un peso, promo vencida, cupón de otro canal y cambio de precio de combo entre carrito y confirmación.
4. Cotizar dos códigos postales, una sucursal y retiro. Forzar demora del cotizador y empresa sin origen. Comparar tarifa, plazo, cobertura, código de agencia, envío gratuito y costo cargado en el pedido. No emitir guías.
5. Probar doble envío y reintento de red con la misma orden sintética. Con dos sesiones competir por la última variante. Verificar una sola adjudicación, un solo canje y una sola afectación de inventario de prueba, además del rechazo comprensible en la segunda sesión. Revisar expansión de packs y curvas por depósito y variante.
6. Con pasarelas en sandbox comprobar aprobación, rechazo, abandono, devolución de navegador y webhook duplicado. Al abandonar no debe existir venta confirmada. Un pago aprobado vincula una sola venta. Verificar que saldo no acepta tarjeta y que efectivo y transferencia directa siguen la política del plan.
7. Con recolector local revisar embudo y consentimiento, sin duplicar compra al recargar. Conservar solicitudes y respuestas anonimizadas, identificadores sintéticos, conteos antes/después y capturas. Restaurar instantánea y banderas. Cualquier fuga entre empresas, efecto en vista previa, diferencia de cobro o duplicación bloquea la activación.
