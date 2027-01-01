// v90 (2027-01-01) - arma asunto/cuerpo de la alerta de fallo al guardar descripciones.
// Se ejecuta SOLO por la rama false de 'IF - ¿Persistieron descripciones?'. Copia de 'Preparar alerta presión'.
const safe = (fn) => { try { return fn(); } catch (e) { return undefined; } };
const j = (nm) => {
  const salida = safe(() => $(nm).first(0).json);
  return salida !== undefined ? salida : safe(() => $(nm).item.json);
};
const rowId = (o) => o && (o.id || (Array.isArray(o) && o[0] && o[0].id));
const detalle = (o) => (o && o.error ? ' - ' + JSON.stringify(o.error).slice(0, 300) : '');
const estado = (o, ok) => o === undefined ? 'no ejecutado' : (ok ? 'OK' : 'FALLO' + detalle(o));

const body = (j('Webhook') || {}).body || {};
const filiacion = body.filiacion || {};
const paciente = (filiacion.mascota && filiacion.mascota.nombre) || 'paciente s/d';
const especie = (filiacion.mascota && filiacion.mascota.especie) || '';
const tutor = (filiacion.tutor && filiacion.tutor.nombre) || 's/d';
const idMyvete = (filiacion.tutor && filiacion.tutor.id_myvete) || 's/d';
const fecha = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });

const tut = j('Upsert Tutor');
const mas = j('Upsert Mascota');
const atn = j('Insert Atención Cardiología');
const atencionId = rowId(atn);

const guardado = j('Guardar Descripciones');
const textos = (body.descripciones || []).map((d) => '- ' + (d && d.opcion));
const errorCrudo = JSON.stringify((guardado && guardado.error) || guardado || null).slice(0, 900);

const asunto = '[MYVETE][ALERTA] Persistencia de la descripción morfológica FALLÓ - ' + paciente + ' - ' + fecha;
const cuerpo = [
  'La descripción morfológica NO se guardó en Supabase (tabla descripciones).',
  'Textos que no se guardaron:',
  ...textos,
  atencionId
    ? 'La atención principal SÍ se guardó (id ' + atencionId + '): el fallo es solo de la descripción morfológica.'
    : 'La atención principal TAMPOCO se guardó: sin atención no se puede guardar la descripción. Ver la alerta de persistencia de Supabase.',
  'El informe PDF se genera después de este paso: esta alerta no conoce su estado.',
  '',
  'Paciente:    ' + paciente + (especie ? ' (' + especie + ')' : ''),
  'Tutor:       ' + tutor,
  'ID MyVete:   ' + idMyvete,
  'Atención ID: ' + (atencionId || 's/d'),
  'Fecha:       ' + fecha,
  '',
  'ESTADO POR PASO:',
  'Upsert Tutor:     ' + estado(tut, rowId(tut)),
  'Upsert Mascota:   ' + estado(mas, rowId(mas)),
  'Insert Atención:  ' + estado(atn, atencionId),
  'Guardar Descripciones: FALLO',
  '',
  'Error crudo al guardar las descripciones:',
  errorCrudo,
].join('\n');

return [{ json: { alerta_asunto: asunto, alerta_cuerpo: cuerpo } }];
