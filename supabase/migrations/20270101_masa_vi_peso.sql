-- 2027-01-01 — Protocolo felino: masa VI / peso (g/kg) en `datos_ecocardiografia`.
-- PREPARADA, SIN APLICAR: requiere la autorización de Marcelo. Solo agrega una
-- columna vacía; no modifica ni borra nada existente.
-- Orden: 1) esta migración, 2) nombre y unidad en el informe de n8n,
-- 3) 'masa_vi_peso' en COLUMNAS_DATOS_ECO (interface/app.js) y publicar.
-- Vuelta atrás: ALTER TABLE public.datos_ecocardiografia DROP COLUMN masa_vi_peso;

begin;

ALTER TABLE public.datos_ecocardiografia ADD COLUMN masa_vi_peso numeric;

COMMENT ON COLUMN public.datos_ecocardiografia.masa_vi_peso IS 'Masa VI / peso (g/kg). Solo felinos; la calcula el panel.';

commit;
