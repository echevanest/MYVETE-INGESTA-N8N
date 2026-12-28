// Tests del lector de PDF de electrocardiograma (app.js Sección 8.bis).
// Corre con: node --test tests/*.test.mjs
// Los datos son inventados; imitan la disposición de los PDF reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const fuente = readFileSync(new URL('../interface/app.js', import.meta.url), 'utf8');
const inicio = fuente.indexOf('// >>> PARSER-EKG-PURO');
const fin = fuente.indexOf('// <<< PARSER-EKG-PURO');
assert.ok(inicio !== -1 && fin > inicio, 'marcadores PARSER-EKG-PURO en app.js');
const contexto = vm.createContext({});
vm.runInContext(fuente.slice(inicio, fin), contexto);
const { extraerDatosEKG, ekgNumero, ekgFechaHora } = contexto;

// Cada renglón: [y, x1, texto1, x2, texto2, ...] -> items de PDF.js.
const pagina = (...renglones) => renglones.flatMap(([y, ...celdas]) => {
  const items = [];
  for (let i = 0; i < celdas.length; i += 2) {
    items.push({ str: celdas[i + 1], width: celdas[i + 1].length * 4, transform: [1, 0, 0, 1, celdas[i], y] });
  }
  return items;
});

const generico = ({ conclusion = [[260, 59, 'Arritmia sinusal']], medidas, extra = [] } = {}) => [pagina(
  [780, 270, 'ACIVET'],
  [743, 199, 'Informe de Electrocardiograma'],
  [718, 43, 'Identificación'],
  [671, 59, 'Responsable del examen: Ana Prueba'],
  [657, 59, 'Fecha: 10/6/26 a las 17:51', 307, 'Código de referencia: 2026_06_10__17_51'],
  [630, 43, 'Paciente'],
  [597, 59, 'Nombre: DON LOLO SEGUNDO', 307, 'Sexo: Macho'],
  [584, 59, 'Species: Perro', 307, 'Raza: Sin raza definida (SRD)'],
  [571, 59, 'Edad: 6 años y 2 meses', 307, 'Peso (kg): 10.5 kg'],
  [557, 59, 'Tutor: Juan De Prueba'],
  [529, 43, 'Observaciones'],
  ...(medidas || [
    [499, 83, 'FC Mínimo : 59bpm', 252, 'FC promedio : 78bpm', 437, 'FC Máximo : 90bpm'],
    [486, 70, 'Duración de P : 30ms', 246, 'Amplitud de P : 0.14mV', 437, 'Eje P : -36°'],
    [473, 70, 'Intervalo de PQ : 54ms', 246, 'Duración del QRS : 36ms', 437, 'Eje QRS : -7°'],
    [460, 70, 'Amplitud de Q : -0.13mV', 246, 'Amplitud de R : 0.45mV', 437, 'Amplitud de S : -0.03mV'],
    [447, 70, 'Intervalo de QT : 109ms', 246, 'Amplitud de T : -0.24mV', 437, 'Desnivel ST : -0.06mV'],
  ]),
  ...extra,
  [320, 43, 'Comentarios'],
  [300, 59, 'Estudio en estación'],
  [280, 43, 'Conclusión'],
  ...conclusion,
  [120, 240, 'Ana Prueba'],
  [108, 200, 'CRMV: Especialista'],
  [40, 220, 'Generado el 10/6/26 a las 17:55', 540, '1/2'],
)];

test('genérico: medidas con signo, identificación completa y fecha', () => {
  const r = extraerDatosEKG(generico());
  assert.equal(r.ok, true);
  const esperado = {
    formato: 'generico', diagnostico: 'Arritmia sinusal', comentario: 'Estudio en estación',
    fecha_estudio: '2026-06-10', hora_estudio: '17:51', codigo_referencia: '2026_06_10__17_51',
    pdf_nombre: 'DON LOLO SEGUNDO', pdf_tutor: 'Juan De Prueba', pdf_especie: 'canino',
    pdf_raza: 'Sin raza definida (SRD)', pdf_sexo: 'Macho', pdf_edad: '6 años y 2 meses', pdf_peso_kg: 10.5,
    fc_minima: 59, fc_promedio: 78, fc_maxima: 90, p_ms: 30, pr_ms: 54, qrs_ms: 36, qt_ms: 109, qtc_ms: null,
    p_mv: 0.14, q_mv: -0.13, r_mv: 0.45, s_mv: -0.03, t_mv: -0.24, st_mv: -0.06, eje_qrs: -7, eje_p: -36,
  };
  assert.deepEqual(JSON.parse(JSON.stringify(r.estudio)), esperado);
});

test('el diagnóstico conserva los renglones y no incluye la firma, aunque falte CRMV', () => {
  const paginas = generico({ conclusion: [[260, 59, 'BAV 2º 2:1'], [247, 59, 'Sin CPV. No se observan pausas']] });
  paginas[0] = paginas[0].filter((i) => !i.str.startsWith('CRMV'));
  assert.equal(extraerDatosEKG(paginas).estudio.diagnostico, 'BAV 2º 2:1\nSin CPV. No se observan pausas');
});

test('QT y QTc no se mezclan', () => {
  const solo = extraerDatosEKG(generico({ medidas: [[499, 83, 'QTc : 240ms']] })).estudio;
  assert.equal(solo.qt_ms, null);
  assert.equal(solo.qtc_ms, 240);
  const ambos = extraerDatosEKG(generico({ medidas: [[499, 83, 'Intervalo de QT : 200ms', 300, 'Intervalo de QTc : 240ms']] })).estudio;
  assert.equal(ambos.qt_ms, 200);
  assert.equal(ambos.qtc_ms, 240);
});

test('variante "(D2)": etiqueta partida en dos renglones y columnas pegadas', () => {
  const { estudio } = extraerDatosEKG(generico({ medidas: [
    [499, 70, '(D2) Intervalo de', 150, ': 74.0ms', 246, '(D2) Duración del', 318, ': 56.0ms'],
    [488, 90, 'PQ', 266, 'QRS'],
    [475, 70, '(D2) Amplitud de Q : -0.149mV (D2) Amplitud de R : 0.735mV'],
    [462, 70, '(D2) Intervalo de', 150, ': 204.0ms', 246, '(D2) Amplitud de T : -0.414mV'],
    [451, 90, 'QT'],
  ] }));
  assert.deepEqual(
    [estudio.pr_ms, estudio.qrs_ms, estudio.q_mv, estudio.r_mv, estudio.qt_ms, estudio.t_mv],
    [74, 56, -0.149, 0.735, 204, -0.414],
  );
});

test('acivet: "Parámetros observados", Brecha ST y peso 0,0 kg vacío', () => {
  const r = extraerDatosEKG([pagina(
    [720, 216, 'Electrocardiograma'],
    [688, 82, 'Identificación'],
    [660, 42, 'Identificación: ---', 262, 'Fecha: 05/12/2025 15:53:05', 462, 'Peso: 0,0 kg'],
    [640, 42, 'Paciente: LUNITA', 262, 'Edad: ---', 462, 'Sexo: Hembra'],
    [620, 42, 'Especie: Gato', 262, 'Raza: ---'],
    [600, 42, 'Propietario: ---', 262, 'Solicitante: ---'],
    [568, 82, 'Parámetros observados'],
    [544, 42, 'FC Media: 104 bpm', 217, 'Intervalo QT: 222 ms', 392, 'Eje P: -107.67 °'],
    [524, 42, 'Duración de QRS: 94 ms', 217, 'Segmento ST: 32 ms', 392, 'Brecha ST: -0.22 mV'],
    [418, 82, 'Comentarios'],
    [394, 52, 'dld'],
    [348, 82, 'Conclusiones'],
    [324, 52, 'Arritmia sinusal'],
    [62, 389, 'Ana Prueba'],
    [48, 94, 'Firmado electrónicamente por:'],
  )]);
  assert.equal(r.ok, true);
  const e = r.estudio;
  assert.deepEqual(
    [e.formato, e.pdf_nombre, e.pdf_especie, e.pdf_peso_kg, e.pdf_edad, e.pdf_tutor, e.pdf_raza, e.fecha_estudio, e.hora_estudio],
    ['acivet', 'LUNITA', 'felino', null, null, null, null, '2025-12-05', '15:53:05'],
  );
  assert.deepEqual([e.fc_promedio, e.qt_ms, e.eje_p, e.qrs_ms, e.st_mv], [104, 222, -107.67, 94, -0.22]);
  assert.deepEqual([e.diagnostico, e.comentario], ['Arritmia sinusal', 'dld']);
});

test('PDF ajeno, sin texto o EKG vacío: avisa y no devuelve datos', () => {
  const presion = [pagina([717, 215, 'Informe de presión arterial'], [683, 43, 'Identificación'], [590, 97, '16:14', 212, '128 mmHg'])];
  const vacio = generico({ medidas: [], conclusion: [] });
  for (const paginas of [presion, [[]], vacio]) {
    const r = extraerDatosEKG(paginas);
    assert.equal(r.ok, false);
    assert.ok(r.motivo);
    assert.equal(r.estudio, undefined);
  }
});

test('ekgNumero y ekgFechaHora: casos límite', () => {
  assert.equal(ekgNumero('−0,14 mV'), -0.14);
  assert.equal(ekgNumero('---'), null);
  assert.equal(ekgNumero(''), null);
  assert.equal(ekgNumero('0.00mV'), 0);
  assert.deepEqual({ ...ekgFechaHora('2026-04-15 a las 9:05') }, { fecha: '2026-04-15', hora: '09:05' });
  assert.deepEqual({ ...ekgFechaHora('sin fecha') }, { fecha: null, hora: null });
});
