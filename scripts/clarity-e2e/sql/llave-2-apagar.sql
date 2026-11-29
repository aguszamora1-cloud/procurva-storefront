-- ============================================================================
-- CLARITY · APAGADO DE EMERGENCIA de Clarity en Rosario Sportwear (v2, 28/11/2026)
-- Base: producción ProCurva (kmafsugiixkpmqxgetug). ESCRIBE. Lo ejecuta Agus.
-- Preparado, NO ejecutado. Hoy no hace falta: Clarity está apagado en producción.
--
-- Qué hace: pone settings.clarity = "apagado" en TODAS las tiendas de la empresa que
-- tienen settings (storefront_config.<tienda>.settings) y en catalog_settings. No toca
-- ninguna otra clave. La tienda carga Clarity sólo con el valor exacto "activo".
--
-- Por qué "apagado" y no borrar la clave (cambio de v1 a v2): el Guardar del ERP
-- (OnlineCatalog.tsx, mergeSettings) parte de lo que hay en la base y sólo pisa lo que
-- ESA pestaña cambió desde que cargó. Si una pestaña del ERP abierta ANTES del apagado
-- guarda DESPUÉS:
--   - con la clave borrada, la pestaña todavía tiene "activo" en memoria y lo vuelve a
--     escribir: Clarity se reencendería solo;
--   - con "apagado", el valor de la pestaña es igual al que tenía al cargar, así que el
--     merge conserva el de la base: "apagado" sobrevive.
--
-- Efecto:
--   - cada documento nuevo deja de cargar Clarity apenas se guarda;
--   - una pestaña abierta con Clarity sigue grabando hasta su próxima carga completa
--     (la entrada al checkout ya es una carga completa). No es instantáneo.
-- Es idempotente: correrlo dos veces no cambia nada.
-- Revertir = scripts/clarity-e2e/sql/llave-3-encender.sql (sólo con OK, en la activación).
-- ============================================================================
UPDATE public.companies c
   SET storefront_config = COALESCE(
         (SELECT jsonb_object_agg(x.k,
                   CASE WHEN jsonb_typeof(x.v) = 'object' AND jsonb_typeof(x.v -> 'settings') = 'object'
                        THEN jsonb_set(x.v, '{settings,clarity}', '"apagado"'::jsonb)
                        ELSE x.v END)
            FROM jsonb_each(c.storefront_config) AS x(k, v)),
         c.storefront_config),
       catalog_settings = CASE WHEN jsonb_typeof(c.catalog_settings) = 'object'
                               THEN c.catalog_settings || '{"clarity":"apagado"}'::jsonb
                               ELSE c.catalog_settings END
 WHERE c.id = '71ee0d15-57c6-4f9d-9f3e-0585e2479d71'
   AND jsonb_typeof(c.storefront_config) = 'object'
RETURNING c.id,
          (SELECT count(*) FROM jsonb_each(c.storefront_config) x(k, v)
            WHERE x.v -> 'settings' ->> 'clarity' = 'activo') AS tiendas_con_llave_activa_despues,
          c.catalog_settings ->> 'clarity' AS llave_catalog_settings_despues;
-- Esperado: 1 fila, tiendas_con_llave_activa_despues = 0 y llave_catalog_settings_despues
-- = 'apagado'. Si da 0 filas: storefront_config no es un objeto; avisame antes de seguir.
-- Verificación sin SQL: en una pestaña nueva de la tienda,
-- window.__pcClarityDiag.llave === 'cerrada' y ningún pedido a clarity.ms.
