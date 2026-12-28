-- 2026-12-28 — Módulo EKG: columna `qtc_ms` en `datos_ekg` (decisión 4 de
-- Marcelo del 28/12/2026). `qt_ms` queda solo para el QT sin corregir.
-- La tabla estaba vacía. No modifica ni borra nada existente.
-- Ejecutada por el conector (MCP) de Supabase, autorizado por Marcelo: el token
-- de la API de administración (docs/SUPABASE-DDL.md) no estaba cargado en la PC.

begin;

ALTER TABLE public.datos_ekg ADD COLUMN qtc_ms numeric;

COMMENT ON COLUMN public.datos_ekg.qtc_ms IS 'QT corregido (QTc), solo cuando el PDF lo trae.';
COMMENT ON COLUMN public.datos_ekg.qt_ms IS 'QT sin corregir. El QTc va en qtc_ms.';

commit;
