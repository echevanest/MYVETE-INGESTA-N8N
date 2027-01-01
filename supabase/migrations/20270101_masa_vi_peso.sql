-- 2027-01-01 — Protocolo felino: masa VI / peso (g/kg) en `datos_ecocardiografia`.
-- Aplicada el 2027-01-01 por el conector (MCP) de Supabase, autorizada por Marcelo.
-- Solo agrega una columna vacía; no modifica ni borra nada existente.
-- Vuelta atrás: ALTER TABLE public.datos_ecocardiografia DROP COLUMN masa_vi_peso;

begin;

ALTER TABLE public.datos_ecocardiografia ADD COLUMN masa_vi_peso numeric;

COMMENT ON COLUMN public.datos_ecocardiografia.masa_vi_peso IS 'Masa VI / peso (g/kg). Solo felinos; la calcula el panel.';

commit;
