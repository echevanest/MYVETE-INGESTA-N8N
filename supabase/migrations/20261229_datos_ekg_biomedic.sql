-- 2026-12-29 — Módulo EKG: amplitud total del QRS y medidas de Biomedic en
-- `datos_ekg` (decisiones de Marcelo del 29/12/2026). Solo agrega 4 columnas
-- opcionales: no modifica ni borra nada existente. La tabla está vacía.

begin;

ALTER TABLE public.datos_ekg
  ADD COLUMN qrs_amp_mv numeric,
  ADD COLUMN t_ms numeric,
  ADD COLUMN tpf_ms numeric,
  ADD COLUMN rr_ms numeric;

COMMENT ON COLUMN public.datos_ekg.r_mv IS 'Solo la onda R. La amplitud total del QRS va en qrs_amp_mv.';
COMMENT ON COLUMN public.datos_ekg.qrs_amp_mv IS
  'Amplitud total del QRS, pico a pico: "Amp QRS" de Biomedic y de la carga manual.';
COMMENT ON COLUMN public.datos_ekg.t_ms IS 'Duración de la onda T.';
COMMENT ON COLUMN public.datos_ekg.tpf_ms IS '"Int TPf" de Biomedic, con su nombre técnico.';
COMMENT ON COLUMN public.datos_ekg.rr_ms IS
  '"Int RR" de Biomedic. Sirve para calcular la FC si el PDF no la trae; no se muestra en el informe.';

commit;
