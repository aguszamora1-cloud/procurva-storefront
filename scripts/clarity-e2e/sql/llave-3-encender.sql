-- ============================================================================
-- CLARITY-1C.4 · ENCENDER la llave de Clarity en la tienda MINORISTA de Rosario
-- Sportwear (28/11/2026) · ESCRIBE. NO EJECUTAR TODAVÍA.
-- Es el paso C2 de la activación comercial: sólo después de A1–A5, B1–B3, B5 y C1,
-- con el OK explícito de Agus. Lo ejecuta Agus.
-- Base: producción ProCurva (kmafsugiixkpmqxgetug).
--
-- Antes: correr llave-1-ver-solo-lectura.sql. Tiene que dar
-- pasa_settings_entero = true y llave_actual = NULL.
--
-- La llave se escribe donde la RPC lee hoy los settings de la minorista:
--   - si storefront_config.retail.settings es un objeto: ahí, y también en
--     catalog_settings (el Guardar del ERP copia retail.settings a catalog_settings;
--     revisado 28/11: todos los guardados del ERP conservan claves desconocidas en
--     storefront_config, y el auto-guardado de settings toca otra columna);
--   - si no, la RPC usa catalog_settings: sólo ahí. NUNCA se crea
--     storefront_config.retail.settings desde cero: eso reemplazaría todos los
--     settings de la tienda por {clarity} y la rompería.
-- Sola, la llave no enciende nada: además hacen falta las variables de build del
-- piloto (VITE_CLARITY_*) en un deploy aprobado.
-- ============================================================================
UPDATE public.companies c
   SET storefront_config = CASE
         WHEN jsonb_typeof(c.storefront_config -> 'retail' -> 'settings') = 'object'
         THEN jsonb_set(c.storefront_config, '{retail,settings,clarity}', '"activo"'::jsonb)
         ELSE c.storefront_config END,
       catalog_settings = CASE
         WHEN jsonb_typeof(c.catalog_settings) = 'object' THEN c.catalog_settings || '{"clarity":"activo"}'::jsonb
         ELSE c.catalog_settings END
 WHERE c.id = '71ee0d15-57c6-4f9d-9f3e-0585e2479d71'
RETURNING c.id,
          c.storefront_config -> 'retail' -> 'settings' ->> 'clarity' AS llave_en_storefront_config,
          c.catalog_settings ->> 'clarity' AS llave_en_catalog_settings;
-- Esperado: 1 fila; "activo" en llave_en_storefront_config (si la consulta 1 dio
-- origen_settings = 'storefront_config') y en llave_en_catalog_settings. Si las dos
-- dan NULL: no hay dónde escribirla; avisame.
-- Verificación sin SQL: en la tienda, window.__pcClarityDiag.llave === 'activa'.
