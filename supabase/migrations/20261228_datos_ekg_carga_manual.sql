-- 2026-12-28 — Módulo EKG: columnas de la carga manual en `datos_ekg`
-- (decisiones de Marcelo del 28/12/2026). Solo agrega 10 columnas, todas
-- opcionales: no modifica ni borra nada existente.
-- Las opciones de las listas las define el panel (CAMPOS_EKG en interface/app.js)
-- y se guardan tal cual, igual que las del examen clínico.

begin;

ALTER TABLE public.datos_ekg
  ADD COLUMN posicion text,
  ADD COLUMN velocidad_mm_s numeric,
  ADD COLUMN ritmo_base text,
  ADD COLUMN disrritmias text,
  ADD COLUMN desnivel_st boolean,
  ADD COLUMN slurring boolean,
  ADD COLUMN defecto_conduccion_iv boolean,
  ADD COLUMN eem text,
  ADD COLUMN atriograma text,
  ADD COLUMN ventriculograma text;

COMMENT ON COLUMN public.datos_ekg.velocidad_mm_s IS 'Velocidad de corrido del papel, en mm/seg.';
COMMENT ON COLUMN public.datos_ekg.disrritmias IS 'Disrritmias y/o trastornos de la conducción.';
COMMENT ON COLUMN public.datos_ekg.desnivel_st IS
  'Casilla del profesional: true = presente; NULL = sin marcar (no equivale a ausente). La medida en mV va en st_mv.';
COMMENT ON COLUMN public.datos_ekg.slurring IS 'true = presente; NULL = sin marcar.';
COMMENT ON COLUMN public.datos_ekg.defecto_conduccion_iv IS
  'Defecto de conducción intraventricular: true = presente; NULL = sin marcar.';
COMMENT ON COLUMN public.datos_ekg.eem IS 'Eje eléctrico medio: Conservado / Izquierdo / Derecho.';

commit;
