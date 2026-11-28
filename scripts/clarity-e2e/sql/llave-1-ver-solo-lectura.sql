-- ============================================================================
-- CLARITY-1C.4 · llave de la tienda (apagado de emergencia) · SOLO LECTURA (28/11/2026)
-- Base: producción ProCurva (kmafsugiixkpmqxgetug). Una sola consulta. No escribe nada.
-- Empresa: Rosario Sportwear (71ee0d15-57c6-4f9d-9f3e-0585e2479d71).
--
-- Contesta tres preguntas antes de implementar el apagado sin migración:
--   pasa_settings_entero  ¿La storefront_payload DESPLEGADA arma `settings` con
--                          `s.st->'settings'` entero (como 20260928 en el repo)? Si da
--                          false, hace falta una migración y se presenta antes.
--   origen_settings        De dónde salen hoy los settings de cada tienda de RSW:
--                          'storefront_config' o 'catalog_settings' (sólo minorista,
--                          cuando storefront_config no tiene settings). La llave se
--                          escribe en ESE lugar.
--   llave_actual           El valor actual de settings.clarity (tiene que dar NULL:
--                          el piloto nace apagado).
-- No devuelve credenciales, datos bancarios ni datos de compradores.
-- ============================================================================
WITH fn AS (
  SELECT p.oid::regprocedure::text AS firma,
         pg_get_functiondef(p.oid) AS def
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'storefront_payload'
),
tiendas AS (
  SELECT c.id, e.key AS store_key,
         e.value -> 'settings' AS st_settings,
         c.catalog_settings
    FROM public.companies c
    CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(c.storefront_config) = 'object'
                                       THEN c.storefront_config ELSE '{}'::jsonb END) e
   WHERE c.id = '71ee0d15-57c6-4f9d-9f3e-0585e2479d71'
     AND jsonb_typeof(e.value) = 'object'
)
SELECT (SELECT string_agg(firma, ' · ') FROM fn)                                  AS funciones,
       (SELECT bool_and(def LIKE '%s.st->''settings''%' AND def LIKE '%''settings''%') FROM fn) AS pasa_settings_entero,
       t.store_key,
       CASE WHEN t.st_settings IS NOT NULL AND jsonb_typeof(t.st_settings) = 'object' THEN 'storefront_config'
            WHEN t.store_key = 'retail' THEN 'catalog_settings'
            ELSE 'ninguno ({})' END                                               AS origen_settings,
       COALESCE(t.st_settings ->> 'clarity',
                CASE WHEN t.store_key = 'retail' AND t.st_settings IS NULL
                     THEN t.catalog_settings ->> 'clarity' END)                    AS llave_actual
  FROM tiendas t
 ORDER BY t.store_key;
