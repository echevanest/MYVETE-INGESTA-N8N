// >>> INFORME-EKG
// 2026-12-28: sección ELECTROCARDIOGRAMA del informe, desde payload.datos_ekg
// (PDF o carga manual). Solo se imprime lo que tiene valor; sin datos devuelve
// '' y la sección no aparece. Con varios estudios salen todos, el principal
// primero. rr_ms no se informa. Fuente: n8n/seccion_ekg.js (tests/ekg_informe.test.mjs).
function seccionEKG(datosEkg, separador) {
  // Google Docs descarta los caracteres de control y los de uso privado: si
  // quedaran en el texto, firma_index se correría.
  const texto = (v) => String(v == null ? '' : v)
    .replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\uE000-\uF8FF]/g, '').trim();
  const fechaHora = (e) => [texto(e.fecha_estudio).split('-').reverse().join('/'), texto(e.hora_estudio).slice(0, 5)]
    .filter(Boolean).join(' ');

  const lineasDe = (e) => {
    const lineas = [];
    const agregar = (etiqueta, columna, unidad) => {
      if (texto(e[columna])) lineas.push(etiqueta + ': ' + texto(e[columna]) + (unidad || ''));
    };
    // Varias medidas en un renglón: [[nombre, columna], ...]
    const grupo = (etiqueta, unidad, medidas) => {
      const conValor = medidas.filter(([, columna]) => texto(e[columna]))
        .map(([nombre, columna]) => nombre + ' ' + texto(e[columna]) + unidad);
      if (conValor.length) lineas.push(etiqueta + ': ' + conValor.join(', '));
    };
    agregar('Diagnóstico', 'diagnostico');
    agregar('Comentario', 'comentario');
    agregar('Posición', 'posicion');
    agregar('Velocidad de corrido', 'velocidad_mm_s', ' mm/seg');
    grupo('FC', ' lpm', [['promedio', 'fc_promedio'], ['mínima', 'fc_minima'], ['máxima', 'fc_maxima']]);
    agregar('Ritmo de base', 'ritmo_base');
    agregar('Disrritmias y/o trastornos de la conducción', 'disrritmias');
    grupo('Tiempos', ' ms', [['P', 'p_ms'], ['PR', 'pr_ms'], ['QRS', 'qrs_ms'], ['QT', 'qt_ms'], ['QTc', 'qtc_ms'],
      ['Dur T', 't_ms'], ['TPF', 'tpf_ms']]);
    grupo('Amplitudes', ' mV', [['P', 'p_mv'], ['Q', 'q_mv'], ['R', 'r_mv'], ['S', 's_mv'], ['T', 't_mv'],
      ['Amp QRS', 'qrs_amp_mv']]);
    // La medida en mV manda; la casilla sola se informa como "presente".
    if (texto(e.st_mv)) agregar('Desnivel ST', 'st_mv', ' mV');
    else if (e.desnivel_st === true) lineas.push('Desnivel ST: presente');
    if (e.slurring === true) lineas.push('Slurring: presente');
    if (e.defecto_conduccion_iv === true) lineas.push('Defecto de conducción intraventricular: presente');
    agregar('EEM', 'eem');
    grupo('Ejes', '°', [['QRS', 'eje_qrs'], ['P', 'eje_p']]);
    agregar('Atriograma', 'atriograma');
    agregar('Ventriculograma', 'ventriculograma');
    return lineas;
  };

  const estudios = (Array.isArray(datosEkg) ? datosEkg : [])
    .filter((e) => e && typeof e === 'object')
    .map((e) => ({ principal: e.principal === true, fecha: fechaHora(e), lineas: lineasDe(e) }))
    .filter((e) => e.lineas.length)
    .sort((a, b) => Number(b.principal) - Number(a.principal));
  if (!estudios.length) return '';

  return 'ELECTROCARDIOGRAMA\n' + separador + '\n' + estudios.map((e, i) => {
    const encabezado = estudios.length > 1
      ? ['Estudio ' + (i + 1) + (e.principal ? ' (principal)' : ''), e.fecha].filter(Boolean).join(' - ')
      : e.fecha && 'Fecha del estudio: ' + e.fecha;
    return [encabezado, ...e.lineas].filter(Boolean).join('\n');
  }).join('\n\n') + '\n\n';
}
// <<< INFORME-EKG
