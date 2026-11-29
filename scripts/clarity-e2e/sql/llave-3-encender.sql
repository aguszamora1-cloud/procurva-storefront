-- ============================================================================
-- CLARITY · ENCENDER la llave de Clarity en la tienda MINORISTA de Rosario Sportwear
-- (v2, 28/11/2026) · ESCRIBE. NO EJECUTAR TODAVÍA.
-- Es el último paso de la activación comercial (C2): sólo con todos los requisitos
-- cumplidos y el OK explícito de Agus. Lo ejecuta Agus.
-- Base: producción ProCurva (kmafsugiixkpmqxgetug).
--
-- Antes: correr scripts/clarity-e2e/sql/llave-1-ver-solo-lectura.sql. Tiene que dar
-- rpc_publicas_usan_payload = true, pasa_settings_entero = true,
-- funciones_que_nombran_clarity = NULL, hay_otra_firma = false y, en la fila retail,
-- origen_settings = 'storefront_config'.
--
-- Escribe en storefront_config.retail.settings (donde la RPC lee la minorista) y lo
-- espeja en catalog_settings (el Guardar del ERP copia retail.settings ahí).
-- Cambio de v1 a v2: si la minorista NO tiene settings propios en storefront_config,
-- NO escribe nada (0 filas):
--   - nunca se crea storefront_config.retail.settings desde cero, porque reemplazaría
--     todos los settings de la tienda por {clarity} y la rompería;
--   - y la llave sólo en catalog_settings no es segura: una pestaña vieja del ERP
--     que guarda después de un apagado la volvería a escribir (en ese camino el ERP
--     no mergea contra la base).
-- Sola, la llave no enciende nada: además hacen falta las variables de build del
-- piloto (VITE_CLARITY_*) en un deploy aprobado.
-- ============================================================================
UPDATE public.companies c
   SET storefront_config = jsonb_set(c.storefront_config, '{retail,settings,clarity}', '"activo"'::jsonb),
       catalog_settings = CASE
         WHEN jsonb_typeof(c.catalog_settings) = 'object' THEN c.catalog_settings || '{"clarity":"activo"}'::jsonb
         ELSE c.catalog_settings END
 WHERE c.id = '71ee0d15-57c6-4f9d-9f3e-0585e2479d71'
   AND jsonb_typeof(c.storefront_config -> 'retail' -> 'settings') = 'object'
RETURNING c.id,
          c.storefront_config -> 'retail' -> 'settings' ->> 'clarity' AS llave_en_storefront_config,
          c.catalog_settings ->> 'clarity' AS llave_en_catalog_settings;
-- Esperado: 1 fila con "activo" en las dos columnas (en catalog_settings, NULL si esa
-- columna no es un objeto: no afecta, la RPC lee storefront_config).
-- 0 filas: la minorista no tiene settings en storefront_config. No se enciende: avisame.
-- Verificación sin SQL: en una pestaña nueva de la tienda,
-- window.__pcClarityDiag.llave === 'activa'.
