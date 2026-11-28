-- ============================================================================
-- CLARITY-1C.4 · APAGADO DE EMERGENCIA de Clarity en Rosario Sportwear (28/11/2026)
-- Base: producción ProCurva (kmafsugiixkpmqxgetug). ESCRIBE. Lo ejecuta Agus.
-- Preparado, NO ejecutado. Hoy no hace falta: Clarity está apagado en producción.
--
-- Qué hace: saca `clarity` de los settings de TODAS las tiendas de la empresa
-- (storefront_config.<tienda>.settings y catalog_settings). No toca ninguna otra
-- clave. Sin el campo, la tienda no carga Clarity: es cerrado por defecto.
-- Efecto: cada documento nuevo deja de cargar Clarity apenas se guarda. Una
-- pestaña abierta con Clarity deja de grabar en su próxima carga completa (la
-- entrada al checkout ya es una carga completa).
-- Es idempotente: correrlo dos veces no cambia nada.
-- Revertir = llave-3-encender.sql (sólo con OK, en la activación).
-- ============================================================================
UPDATE public.companies c
   SET storefront_config = COALESCE(
         (SELECT jsonb_object_agg(x.k,
                   CASE WHEN jsonb_typeof(x.v) = 'object' AND jsonb_typeof(x.v -> 'settings') = 'object'
                        THEN jsonb_set(x.v, '{settings}', (x.v -> 'settings') - 'clarity')
                        ELSE x.v END)
            FROM jsonb_each(c.storefront_config) AS x(k, v)),
         c.storefront_config),
       catalog_settings = CASE WHEN jsonb_typeof(c.catalog_settings) = 'object'
                               THEN c.catalog_settings - 'clarity'
                               ELSE c.catalog_settings END
 WHERE c.id = '71ee0d15-57c6-4f9d-9f3e-0585e2479d71'
   AND jsonb_typeof(c.storefront_config) = 'object'
RETURNING c.id,
          (SELECT count(*) FROM jsonb_each(c.storefront_config) x(k, v) WHERE x.v -> 'settings' ? 'clarity') AS tiendas_con_llave_despues,
          c.catalog_settings ? 'clarity' AS catalogo_con_llave_despues;
-- Esperado: 1 fila, tiendas_con_llave_despues = 0, catalogo_con_llave_despues = false.
-- Si da 0 filas: storefront_config no es un objeto; avisame antes de seguir.
