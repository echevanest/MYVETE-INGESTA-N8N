# Autocompletado entre módulos del panel

Decidido por Marcelo el 2026-12-29. Vale para los módulos nuevos; los existentes no se rehacen por esto.

**Prioridad:** lo que escribe el profesional > el valor del PDF > lo ya cargado en un módulo anterior.

- Un campo vacío con un valor equivalente ya cargado más arriba aparece completado y se puede editar.
- Si el profesional lo edita (o lo borra), no se vuelve a completar solo.
- Si cambia el valor de origen, el campo se actualiza mientras nadie lo haya editado.
- La especie sale siempre de la filiación, también para cálculos o referencias futuras.
- Un valor que venía puesto y no se cambió se da por aceptado, sin aviso.

## Aplicado en el electrocardiograma (`app.js`, Sección 8.bis)

- **FC promedio:** la del PDF; si falta, la calculada con Int RR (60000 / RR); si tampoco hay, la del examen clínico.
  Se copia también cuando el examen clínico conserva el 120 que viene puesto.
- **Carga manual, canino:** Estación, Arritmia sinusal. **Felino:** Decúbito esternal, Taquicardia sinusal.
  Velocidad 25 mm/seg en ambos. Sin especie reconocida, posición y ritmo quedan vacíos.
- **PDF y carga manual son excluyentes.** Con PDF se deshabilitan los datos del registro que el PDF no trae.
- **Omitir:** no se guarda la fila ni sale la sección en el informe.
