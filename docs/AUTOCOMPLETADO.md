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
  trae sigue con la de la especie. Nunca se carga como valor. "Guardar perfil" no guarda la presión del paciente
  (2027-01-01): el perfil conserva la sugerencia que ya tenía.
- **PDF que no coincide** (paciente, especie o tutor): el aviso queda a la vista y no bloquea. Al enviar pregunta "¿Estás
  seguro?"; "Sí, enviar igual" manda todo, con el anexo. "Cancelar" no envía ni cambia nada.

## Imágenes de ecocardiografía (`app.js`, Sección 8.a, 2026-12-30)

- Al cargar el PDF de eco se extraen sus capturas en tamaño real. Se descartan logos y copias exactas.
- Las casi iguales se agrupan y queda elegida la que tiene medidas; si empatan, la primera. El profesional puede quitar o incluir cualquiera antes de enviar.
- **Parecido:** la imagen se divide en bloques de 40 px. Se cuenta qué parte de los bloques con contenido es igual en las dos, sin los rótulos que se repiten en el estudio. Límite: `ECO_UMBRAL_PARECIDO = 0.3` (medido en 7 PDF: misma captura, 0,40 o más; distintas, 0,20 o menos). Con menos de 3 imágenes, `ECO_UMBRAL_SIN_ROTULOS = 0.6`.
- Los números salen solo del texto del PDF, nunca de la imagen.
- Si el paciente no coincide, avisa en el panel y pregunta “¿Estás seguro?” al enviar, igual que presión.
- El límite de 12 MB del envío suma eco, presión y EKG.

## Puntos de partida y "Limpiar" (`app.js`, Secciones 9 y 11, 2027-01-01)

- **Paciente nuevo:** valores por defecto; los que dependan de la especie van en `DEFECTOS_EXAMEN_ESPECIE`.
- **Consulta anterior:** precarga todo menos imágenes, trazados y gráficos. La filiación solo completa lo vacío: lo que llegó de MyVete prevalece. Falta la fuente (STATUS, ítem 35).
- **Perfil clínico:** ver "Cómo se arma un perfil".
- **PDF nuevo:** borra lo precargado de su sección antes de cargar. En eco, lo precargado que el profesional corrigió queda si el PDF no lo trae. En EKG se reemplaza el estudio entero.
- **Limpiar:** uno por sección, visible si tiene algo cargado. Vacía todo, sin deshacer, y el bloque no sale en el informe. Tutor y mascota no lo tiene: es la identidad del informe.

## Cómo se arma un perfil (regla de Marcelo, 2027-01-01)

**Para la etapa del manual de usuarios: este criterio va en el manual.** Hay dos maneras, y las dos usan "Guardar Perfil":

1. **Perfil mínimo:** completar solo un par de datos del formulario y guardarlo. Se guarda solo lo que cambió respecto de los valores por defecto.
2. **Paciente típico:** cargar un paciente completo que el profesional considera representativo y guardarlo.

En los dos casos se descarta solo lo que no sirve para otro paciente:

- **Guarda:** especie, motivo, anamnesis, FC, FR, casillas del examen, todos los soplos, ACVIM manual, diagnóstico (lista y texto), descripción morfológica, signos visuales de corazón derecho y morfología de los flujos.
- **No guarda:** datos del paciente ni del tutor (salvo la especie), EKG, eco, presión, imágenes, trazados, gráficos, ecografía pulmonar, indicaciones ni medicación. Tampoco "No coincide" de corazón derecho: se refiere a las medidas de ese paciente.
- **Al cargarlo:** reemplaza todo lo que un perfil puede guardar; lo que no trae vuelve a su valor por defecto. No toca lo que un perfil no guarda.
- **Textos libres:** se guardan como están. No escribir ahí el nombre del paciente ni del tutor.
