# Tienda de ejemplo de ProCurva

El selector del ERP abre Ribera en un iframe con sandbox. Usa productos simulados, fotografías de demostración, enrutamiento en memoria y revisión de compra simulada. El ejemplo funciona con Classic, Mostrador V2 y Galería V2. El navegador descarga el documento al elegir la muestra. El catálogo de la muestra nunca se incorpora al diseño de un comercio.

Para Galería deben coincidir la receta solicitada y el mensaje de inicio del ERP. La respuesta simulada de permisos se limita a la empresa ficticia de ejemplo y su canal minorista. El ejemplo no otorga acceso al piloto de ningún comercio. Para revisar versiones coordinadas, actualizar primero el HTML de storefront y luego el selector del ERP.

## Construcción y revisión

En un entorno de compilación limpio con las dependencias de storefront, npm run build ejecuta postbuild. Para la compilación del piloto, el proceso de Node debe recibir VITE_DESIGN_PILOT igual a 1. El script no lee archivos de entorno. Una compilación limpia sin esa variable o con valor 0 omite el HTML. El proceso de revisión no debe cambiar variables de producción.

El artefacto autónomo queda en dist/plantillas/ejemplo.html. Se sirve como archivo estático de storefront, sin indexación solicitada. El archivo es público si se distribuye. No debe contener datos privados. La interfaz inicia únicamente tras el mensaje del padre de confianza del ERP o del entorno local de prueba. El sandbox usa origen opaco y la política del documento bloquea conexiones y formularios. No abrir la muestra en el sitio real hasta verificar el alojamiento, la respuesta HTML y las políticas de ambos clientes.

## Procedencia y mantenimiento

Los quince WebP de media corresponden a originales generados para demostraciones de ProCurva del comercio ficticio Bruma. El nombre Ribera identifica la puesta en escena de ejemplo. El registro provenance.json conserva la declaración de origen, las dimensiones y los SHA-256 del original y del derivado. No se necesitan fotografías de comercios para construir la muestra. No sustituir archivos sin acreditar procedencia, revisar el encuadre y actualizar el registro. El compilador controla el hash de cada WebP y la cantidad de recursos. Las fuentes incluyen sus licencias en el documento.

En revisión, comprobar tipos con node node_modules/typescript/bin/tsc -p showcase/tsconfig.json. Probar las dos vistas, comparación, navegación móvil, carrito y checkout simulado desde el ERP. Verificar que volver a Mis productos conserve el catálogo propio y que no haya llamadas de red desde el documento de ejemplo.
