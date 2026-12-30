// Tests de la sección ELECTROCARDIOGRAMA del informe (n8n 'Preparar Datos para PDF').
// Corre con: node --test tests/ekg_informe.test.mjs — datos inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');
const nodo = leer('../n8n/preparar_datos_pdf.v86.js');
const correr = (codigo, body) => {
  const nodos = { Webhook: { body }, 'IA - Estructurar Anamnesis': {} };
  return new Function('$', codigo)((nombre) => ({ item: { json: nodos[nombre] } }))[0].json;
};
const base = {
  profesional: { nombre: 'Ana', apellido: 'Prueba', firma_url: 'x' },
  filiacion: { mascota: { nombre: 'Lola' } },
  datos_ecocardiografia: { dvid: 40 },
  examen_clinico: { diagnostico: 'Sin hallazgos', acvim_estadio: 'A' },
};
const L = '-'.repeat(56);
// Cerraba el informe hasta la v85.
const LEYENDA_VIEJA = `\n\n${L}\nGenerado automaticamente por el sistema de ingesta MyVete.\n`;
const seccion = (datosEkg) => {
  const t = correr(nodo, { ...base, datos_ekg: datosEkg }).doc_content;
  const i = t.indexOf('ELECTROCARDIOGRAMA\n');
  return i === -1 ? null : t.slice(i, t.indexOf('INTERPRETACIÓN DIAGNÓSTICA'));
};

test('el nodo lleva la misma sección que n8n/seccion_ekg.js', () => {
  assert.ok(nodo.includes(leer('../n8n/seccion_ekg.js')));
});

test('sin EKG el informe es idéntico al del nodo anterior (v81), salvo la leyenda final', () => {
  const v81 = JSON.parse(leer('../n8n/workflow_B.post-ekg.json')).nodes
    .find((n) => n.name === 'Preparar Datos para PDF').parameters.jsCode;
  for (const datosEkg of [null, undefined, [], [{ principal: true, diagnostico: null, desnivel_st: false }]]) {
    const body = { ...base, datos_ekg: datosEkg };
    const nuevo = correr(nodo, body);
    const doc_content = nuevo.doc_content + LEYENDA_VIEJA;
    assert.deepEqual({ ...nuevo, doc_content, doc_content_length: doc_content.length }, correr(v81, body));
  }
});

test('un estudio: solo lo completado, sin fecha ni hora; el 0 y los signos se conservan', () => {
  assert.equal(seccion([{
    principal: true, diagnostico: 'Arritmia sinusal\nEEM conservado', comentario: null, fecha_estudio: '2025-10-21',
    hora_estudio: '09:59:00', fc_promedio: 78, p_ms: 30, p_mv: 0, s_mv: -0.14, st_mv: -0.14, desnivel_st: true, eje_qrs: 62,
    slurring: null, archivo_original: 'x.pdf', pdf_nombre: 'OTRO',
  }]), `ELECTROCARDIOGRAMA\n${L}\nDiagnóstico: Arritmia sinusal\nEEM conservado\n`
    + 'FC: promedio 78 lpm\nTiempos: P 30 ms\nAmplitudes: P 0 mV, S -0.14 mV\nDesnivel ST: -0.14 mV\nEjes: QRS 62°\n\n');
});

test('carga manual completa', () => {
  const s = seccion([{
    principal: true, formato: 'manual', posicion: 'Estación', velocidad_mm_s: 25, ritmo_base: 'Sinusal', disrritmias: 'No',
    desnivel_st: true, slurring: true, defecto_conduccion_iv: true, eem: 'Izquierdo', atriograma: 'Conservado',
    ventriculograma: 'Sobrecarga eléctrica izquierda',
  }]);
  assert.equal(s, `ELECTROCARDIOGRAMA\n${L}\nPosición: Estación\nVelocidad de corrido: 25 mm/seg\nRitmo de base: Sinusal\n`
    + 'Disrritmias y/o trastornos de la conducción: No\nDesnivel ST: presente\nSlurring: presente\n'
    + 'Defecto de conducción intraventricular: presente\nEEM: Izquierdo\nAtriograma: Conservado\n'
    + 'Ventriculograma: Sobrecarga eléctrica izquierda\n\n');
});

test('R y Amp QRS por separado, Dur T y TPF; rr_ms no se muestra', () => {
  assert.equal(seccion([{ principal: true, r_mv: 1.1, qrs_amp_mv: 1.28, qrs_ms: 67, t_ms: 51, tpf_ms: 24, rr_ms: 451 }]),
    `ELECTROCARDIOGRAMA\n${L}\nTiempos: QRS 67 ms, Dur T 51 ms, TPF 24 ms\nAmplitudes: R 1.1 mV, Amp QRS 1.28 mV\n\n`);
  assert.equal(seccion([{ principal: true, rr_ms: 451 }]), null);
});

test('varios estudios: todos, el principal primero', () => {
  assert.equal(seccion([
    { principal: false, diagnostico: 'Primero', fecha_estudio: '2026-01-02' },
    { principal: true, diagnostico: 'Segundo' },
  ]), `ELECTROCARDIOGRAMA\n${L}\nEstudio 1 (principal)\nDiagnóstico: Segundo\n\nEstudio 2\nDiagnóstico: Primero\n\n`);
});

test('firma_index sigue apuntando a la línea de la firma', () => {
  const r = correr(nodo, { ...base, datos_ekg: [{ principal: true, diagnostico: 'a\u0001\uE000b\r\nc' }] });
  assert.ok(r.doc_content.includes('Diagnóstico: ab\nc\n'));
  assert.ok(r.doc_content.slice(r.firma_index - 1).startsWith('\t\t\t\tFecha: '));
});

test('v86: el informe termina en la fecha, con y sin profesional', () => {
  for (const profesional of [base.profesional, {}]) {
    assert.match(correr(nodo, { ...base, profesional }).doc_content, /\tFecha: \d{2}\/\d{2}\/\d{4}$/);
  }
});

test('v84: sin anamnesis no sale RESUMEN DE ANAMNESIS, diga lo que diga la IA; con anamnesis sí', () => {
  const informe = (anamnesis) => {
    const nodos = {
      Webhook: { body: { ...base, examen_clinico: { ...base.examen_clinico, anamnesis } } },
      'IA - Estructurar Anamnesis': { output: [{ content: [{ text: { resumen_anamnesis: 'Frase de la IA' } }] }] },
    };
    return new Function('$', nodo)((n) => ({ item: { json: nodos[n] } }))[0].json.doc_content;
  };
  for (const vacia of [null, undefined, '', '   \n']) assert.ok(!informe(vacia).includes('RESUMEN DE ANAMNESIS'));
  assert.match(informe('Tose de noche'), /RESUMEN DE ANAMNESIS\n-+\nFrase de la IA/);
});
