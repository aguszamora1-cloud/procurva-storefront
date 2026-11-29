-- ============================================================================
-- CLARITY · llave de la tienda (apagado de emergencia) · SOLO LECTURA (v2.1, 29/11/2026)
-- Base: producción ProCurva (kmafsugiixkpmqxgetug). Una sola consulta (WITH + SELECT).
-- No escribe nada, no llama funciones de la app y no devuelve el código de las
-- funciones: sólo booleanos, nombres y el valor de settings.clarity.
-- Empresa: Rosario Sportwear (71ee0d15-57c6-4f9d-9f3e-0585e2479d71).
-- Devuelve una fila por tienda de la empresa. Las columnas 1 a 4 son iguales en todas.
--
--   1 rpc_publicas_usan_payload  ¿get_storefront_by_slug DESPLEGADA arma la respuesta con
--                                 storefront_payload, y get_storefront_by_custom_domain la
--                                 usa directo o delegando en get_storefront_by_slug?
--                                 Esperado: true. (v2.1, 29/11: la v2 exigía la llamada
--                                 directa en las dos y daba false por diseño.)
--   2 pasa_settings_entero       ¿storefront_payload DESPLEGADA arma `settings` desde
--                                 s.st->'settings' entero, como 20260928 en el repo?
--                                 Esperado: true. Si da false, hace falta una migración
--                                 y se presenta antes. No ejecutar nada más.
--   3 funciones_que_nombran_clarity  Funciones de public cuyo código menciona "clarity".
--                                 Esperado: vacío (NULL). Si aparece alguna, podría pisar
--                                 o filtrar la llave: avisame antes de seguir.
--   4 hay_otra_firma             ¿Hay más de una storefront_payload (sobrecargas)?
--                                 Esperado: false.
--   5 store_key                  Tienda (retail, wholesale, …).
--   6 origen_settings            De dónde salen hoy sus settings: 'storefront_config', o
--                                 'catalog_settings' (sólo la minorista sin settings propios).
--                                 Para encender el piloto, la minorista TIENE que dar
--                                 'storefront_config' (ver el SQL de encendido).
--   7 llave_storefront_config    settings.clarity en storefront_config.<tienda>.settings.
--   8 llave_catalog_settings     catalog_settings.clarity (sólo en la fila retail).
--                                 Hoy las dos tienen que dar NULL: el piloto nace apagado.
-- ============================================================================
WITH fn AS (
  SELECT p.proname,
         p.oid::regprocedure::text AS firma,
         pg_get_functiondef(p.oid) AS def
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.prokind = 'f'
),
payload AS (
  SELECT * FROM fn WHERE proname = 'storefront_payload'
),
tiendas AS (
  SELECT e.key AS store_key,
         e.value -> 'settings' AS st_settings,
         c.catalog_settings
    FROM public.companies c
    CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(c.storefront_config) = 'object'
                                       THEN c.storefront_config ELSE '{}'::jsonb END) e
   WHERE c.id = '71ee0d15-57c6-4f9d-9f3e-0585e2479d71'
     AND jsonb_typeof(e.value) = 'object'
)
SELECT
  -- slug llama a storefront_payload; custom_domain delega en get_storefront_by_slug (20260922).
  (SELECT count(*) = 2 AND bool_and(CASE WHEN proname = 'get_storefront_by_slug'
                                         THEN def LIKE '%storefront_payload(%'
                                         ELSE def LIKE '%storefront_payload(%' OR def LIKE '%get_storefront_by_slug(%' END)
     FROM fn WHERE proname IN ('get_storefront_by_slug', 'get_storefront_by_custom_domain'))   AS rpc_publicas_usan_payload,
  (SELECT bool_and(def LIKE '%s.st->''settings''%' AND def LIKE '%''settings''%')
     FROM payload)                                                                             AS pasa_settings_entero,
  (SELECT string_agg(firma, ' · ' ORDER BY firma)
     FROM fn WHERE def ILIKE '%clarity%')                                                      AS funciones_que_nombran_clarity,
  (SELECT count(*) > 1 FROM payload)                                                           AS hay_otra_firma,
  t.store_key,
  CASE WHEN jsonb_typeof(t.st_settings) = 'object' THEN 'storefront_config'
       WHEN t.store_key = 'retail' THEN 'catalog_settings'
       ELSE 'ninguno ({})' END                                                                 AS origen_settings,
  CASE WHEN jsonb_typeof(t.st_settings) = 'object' THEN t.st_settings ->> 'clarity' END        AS llave_storefront_config,
  CASE WHEN t.store_key = 'retail' AND jsonb_typeof(t.catalog_settings) = 'object'
       THEN t.catalog_settings ->> 'clarity' END                                               AS llave_catalog_settings
  FROM tiendas t
 ORDER BY t.store_key;
-- Si da 0 filas: la empresa no tiene storefront_config (fila sin migrar). En ese caso
-- el piloto NO se enciende (ver el SQL de encendido): avisame.
