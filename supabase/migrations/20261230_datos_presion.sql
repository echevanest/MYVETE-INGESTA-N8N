-- 2026-12-30 — Módulo Presión Arterial: tabla `datos_presion`.
-- ESTADO: aplicada el 2026-12-30 por el conector MCP (excepción autorizada por Marcelo).
-- Crea 1 tabla, 1 función y 1 trigger; RLS habilitado sin políticas, igual que
-- datos_ekg. En atenciones_cardiologia solo agrega un comentario a pas/pam/pad:
-- no borra ni cambia columnas ni filas.
-- Una sola fila por atención (atencion_id único): n8n guarda con
-- on_conflict=atencion_id, así que un nuevo envío para la misma atención reemplaza.

begin;

CREATE TABLE public.datos_presion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atencion_id uuid NOT NULL UNIQUE REFERENCES public.atenciones_cardiologia(id) ON DELETE CASCADE,
  profesional_id uuid NOT NULL REFERENCES public.profesionales(id) ON DELETE RESTRICT,

  -- Medias (mmHg), como quedaron en el panel
  pas_media numeric,
  pam_media numeric,
  pad_media numeric,

  -- Desvíos (mmHg), tal como vienen en el PDF; NULL sin PDF o con una sola medición
  pas_desvio numeric,
  pam_desvio numeric,
  pad_desvio numeric,

  -- Textos del PDF. No se muestran en el informe.
  comentarios text,
  conclusions text,

  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.datos_presion IS
  'Presión arterial: una fila por atención. Única fuente de PAS/PAM/PAD.';
COMMENT ON COLUMN public.datos_presion.profesional_id IS
  'Firmante: profesional identificado en el SPA. No se extrae del PDF.';
COMMENT ON COLUMN public.datos_presion.pas_media IS
  'Media de PAS como quedó en el panel; si se editó, puede no coincidir con el PDF anexado.';

ALTER TABLE public.datos_presion ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.set_actualizado_en()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.actualizado_en = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER datos_presion_set_actualizado_en
  BEFORE UPDATE ON public.datos_presion
  FOR EACH ROW
  EXECUTE FUNCTION public.set_actualizado_en();

COMMENT ON COLUMN public.atenciones_cardiologia.pas IS 'DEPRECADA: usar datos_presion.pas_media.';
COMMENT ON COLUMN public.atenciones_cardiologia.pam IS 'DEPRECADA: usar datos_presion.pam_media.';
COMMENT ON COLUMN public.atenciones_cardiologia.pad IS 'DEPRECADA: usar datos_presion.pad_media.';

commit;
