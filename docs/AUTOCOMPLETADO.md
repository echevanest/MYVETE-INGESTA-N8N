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

## Aplicado en la presión arterial (`app.js`, Sección 8.ter, 2026-12-30)

- **PDF de InPulse:** sus medias reemplazan lo que haya en PAS/PAM/PAD y se pueden editar. Se guarda lo que quede.
- **✕:** quita todo lo que vino del PDF, aun editado, y devuelve lo escrito a mano antes de cargarlo.
- **Sugerencias sin PDF:** canino 145/115/95, felino 150/135/95. Excepción a la regla de "se da por aceptado": acá
  no son valores cargados; si no se editan, no se guardan ni salen en el informe.
- **Perfiles clínicos:** su PAS/PAM/PAD se muestra como sugerencia, en lugar de la de la especie; lo que el perfil no
  trae sigue con la de la especie. Nunca se carga como valor. "Guardar perfil" guarda lo editado en el formulario y,
  si un campo no se editó, conserva la sugerencia que el perfil ya tenía.
- **PDF que no coincide** (paciente, especie o tutor): el aviso queda a la vista y no bloquea. Al enviar pregunta "¿Estás
  seguro?"; "Sí, enviar igual" manda todo, con el anexo. "Cancelar" no envía ni cambia nada.
