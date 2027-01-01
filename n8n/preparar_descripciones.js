// v90 (2027-01-01) - filas para la tabla descripciones, desde payload.descripciones.
// Reglas: docs/APRENDIZAJE-DESCRIPCIONES-PATRONES.md, secciones 2 y 3.
const atencion = $('Insert Atención Cardiología').first().json;
const atencion_id = atencion.id || (atencion[0] && atencion[0].id);
const clave = (v) => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .trim().replace(/\s+/g, '_').toLowerCase() || null;
const opcion = (v) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').toLowerCase();

const filas = $('Webhook').first().json.body.descripciones
  .filter((d) => d && clave(d.grupo) && opcion(d.opcion))
  .map((d) => ({
    atencion_id, grupo: clave(d.grupo), subgrupo: clave(d.subgrupo), opcion: opcion(d.opcion),
    orden: Number.isInteger(d.orden) ? d.orden : 0,
  }));
return filas.length ? [{ json: { filas } }] : [];
