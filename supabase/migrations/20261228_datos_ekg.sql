-- 2026-12-28 — Módulo EKG: tablas `datos_ekg` y `datos_ekg_imagenes`.
-- Decisiones de Marcelo del 28/12/2026. Solo crea (2 tablas, 3 índices, RLS sin
-- políticas): no modifica ni borra nada existente.
-- Ejecutada por el conector (MCP) de Supabase, como excepción autorizada por
-- Marcelo para esta migración: el token de la API de administración
-- (docs/SUPABASE-DDL.md) no estaba cargado en la PC.
--
-- Modelo: atención -> N imágenes de trazado; atención -> estudio principal, que
-- es el que lleva las medidas, el diagnóstico y el comentario.
-- Paciente y tutor: por atencion_id -> atenciones_cardiologia.mascota_id, igual
-- que datos_ecocardiografia. Los pdf_* son lo que decía el PDF, para comparar.
--
-- PENDIENTE de decisión, NO creado:
--   - solicitante, responsable del examen
--   - QTc separado del QT
--   - carga de imágenes en esta etapa y dónde se guardan (no se crea bucket)
-- DESCARTADO: nivel1/2/3, ritmo_base, tipo_as, fuzzy, normalización de raza,
--   firmante del PDF, check_x / "<<<".

begin;

CREATE TABLE public.datos_ekg (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atencion_id uuid NOT NULL REFERENCES public.atenciones_cardiologia(id) ON DELETE CASCADE,
  profesional_id uuid NOT NULL REFERENCES public.profesionales(id) ON DELETE RESTRICT,
  principal boolean NOT NULL DEFAULT true,

  -- Texto del informe
  diagnostico text,
  comentario text,

  -- Origen
  fecha_estudio date,
  hora_estudio time,
  codigo_referencia text,
  formato text,
  archivo_original text,

  -- Identificación tal como figura en el PDF
  pdf_nombre text,
  pdf_tutor text,
  pdf_especie text,
  pdf_raza text,
  pdf_sexo text,
  pdf_edad text,
  pdf_peso_kg numeric,

  -- Frecuencia (lpm)
  fc_promedio numeric,
  fc_minima numeric,
  fc_maxima numeric,

  -- Tiempos (ms)
  p_ms numeric,
  pr_ms numeric,
  qrs_ms numeric,
  qt_ms numeric,

  -- Amplitudes (mV), con signo
  p_mv numeric,
  q_mv numeric,
  r_mv numeric,
  s_mv numeric,
  t_mv numeric,
  st_mv numeric,

  -- Ejes (grados), con signo
  eje_qrs numeric,
  eje_p numeric,

  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT datos_ekg_id_atencion_unique UNIQUE (id, atencion_id)
);

CREATE INDEX idx_datos_ekg_atencion ON public.datos_ekg (atencion_id);
CREATE UNIQUE INDEX datos_ekg_un_principal_por_atencion
  ON public.datos_ekg (atencion_id) WHERE principal;

COMMENT ON COLUMN public.datos_ekg.principal IS
  'Estudio elegido por el profesional; las medidas corresponden solo a este. Máximo uno por atención.';
COMMENT ON COLUMN public.datos_ekg.profesional_id IS
  'Firmante: profesional identificado en el SPA. No se extrae del PDF.';
COMMENT ON COLUMN public.datos_ekg.pr_ms IS 'Intervalo PR o PQ, según lo nombre el PDF.';
COMMENT ON COLUMN public.datos_ekg.qt_ms IS 'QT sin corregir. QTc: pendiente de decisión, no guardarlo acá.';

ALTER TABLE public.datos_ekg ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.datos_ekg_imagenes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atencion_id uuid NOT NULL REFERENCES public.atenciones_cardiologia(id) ON DELETE CASCADE,
  ekg_id uuid,
  archivo text NOT NULL,
  orden integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),

  -- La imagen y el estudio tienen que ser de la misma atención.
  CONSTRAINT datos_ekg_imagenes_ekg_fkey FOREIGN KEY (ekg_id, atencion_id)
    REFERENCES public.datos_ekg (id, atencion_id) ON DELETE SET NULL (ekg_id)
);

CREATE INDEX idx_datos_ekg_imagenes_atencion ON public.datos_ekg_imagenes (atencion_id, orden);

COMMENT ON COLUMN public.datos_ekg_imagenes.ekg_id IS
  'Estudio al que pertenece la imagen; NULL si no se asoció a ninguno.';
COMMENT ON COLUMN public.datos_ekg_imagenes.archivo IS
  'Ruta del archivo. Almacenamiento pendiente de decisión.';

ALTER TABLE public.datos_ekg_imagenes ENABLE ROW LEVEL SECURITY;

commit;
