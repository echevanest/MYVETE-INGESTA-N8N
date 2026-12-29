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
// El lector usa normalizarEspecie, que vive en su propio bloque.
const inicioEspecie = fuente.indexOf('// >>> ESPECIE-PURO');
const finEspecie = fuente.indexOf('// <<< ESPECIE-PURO');
assert.ok(inicioEspecie !== -1 && finEspecie > inicioEspecie, 'marcadores ESPECIE-PURO en app.js');
vm.runInContext(fuente.slice(inicioEspecie, finEspecie) + fuente.slice(inicio, fin), contexto);
const { extraerDatosEKG, ekgNumero, ekgFechaHora, ekgAutocompletados, ekgFilaVacia } = contexto;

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
    qrs_amp_mv: null, t_ms: null, tpf_ms: null, rr_ms: null,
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

// Posiciones y textos de una exportación directa de Biomedic; la negrita sale
// dos veces, corrida 0,2 puntos.
const biomedic = ({ fc = 'FC 139 lpm', conclusion = [[699.6, 80, 'taquicardia sinusal']], vacio = false, especie = '' } = {}) => {
  const v = (texto) => (vacio ? texto.replace(/[\d.]+(?= ?(?:ms|mV|°))/, '--') : texto);
  const negrita = (y, x, texto) => [[y, x, texto], [y, x - 0.2, texto]];
  return [pagina(
    [393.4, 25.4, '25 mm/seg - 10 mm/mV - Filtros: linea eléctrica 50hz, ruido muscular, linea de base'],
    ...negrita(756.1, 96.1, 'Cardiología Veterinaria'), [742.7, 96.1, 'Ana Prueba'],
    ...negrita(659.5, 29.6, 'I'), ...negrita(621.2, 29.6, 'II'), ...negrita(582.9, 29.6, 'III'),
    [661.2, 68.7, '396'], [661.2, 119.8, '540'], [590, 60, '-1.5'], [510, 60, '+1.1'],
    ...(fc ? negrita(647.5, 531.9, fc) : []),
    ...negrita(758.9, 383.2, 'PRUEBA, LOLA - Estudio ECG'),
    [744.9, 317.7, '24/12/2026'], ...negrita(744.9, 286.3, 'Fecha'), ...negrita(744.9, 377.5, 'Edad'),
    ...negrita(731, 317.7, 'Especie/raza'), ...(especie ? [[731, 368, especie]] : []),
    ...negrita(699.6, 28, 'Conclusiones'), ...conclusion,
    ...negrita(691.3, 513.8, 'Ana Prueba'), [677.4, 526.8, 'MN 1111'],
    ...negrita(745, 430.7, 'Mediciones (II)'), [745, 480, v('Int RR: 451 ms.')], [745, 540, v('Eje QRS: 43°')],
    [735.7, 430.7, v('Int PR: 96 ms.')], [735.7, 479.6, v('Int QRS: 67 ms.')], [735.7, 545, v('Amp QRS: 1.28 mV')],
    [726.4, 430.7, v('Int QT: 195 ms.')], [726.4, 485, v('Int TPf: 24 ms.')], [726.4, 545, v('Amp P: 0.08 mV')],
    [717.1, 430.7, v('Dur P: 44 ms.')], [717.1, 479.6, v('Dur T: 51 ms.')], [717.1, 545, 'Amp T: -- mV'],
  )];
};

test('biomedic: todas las medidas, Amp QRS aparte de R, y nada de los números rojos', () => {
  const r = extraerDatosEKG(biomedic());
  assert.equal(r.ok, true);
  assert.equal(r.aviso, null);
  assert.deepEqual(JSON.parse(JSON.stringify(r.estudio)), {
    formato: 'biomedic', diagnostico: 'taquicardia sinusal', comentario: null, fecha_estudio: '2026-12-24', hora_estudio: null,
    codigo_referencia: null, pdf_nombre: 'PRUEBA, LOLA', pdf_tutor: null, pdf_especie: null, pdf_raza: null, pdf_sexo: null,
    pdf_edad: null, pdf_peso_kg: null, velocidad_mm_s: 25, fc_promedio: 139, fc_minima: null, fc_maxima: null,
    p_ms: 44, pr_ms: 96, qrs_ms: 67, qt_ms: 195, qtc_ms: null, t_ms: 51, tpf_ms: 24, rr_ms: 451,
    p_mv: 0.08, q_mv: null, r_mv: null, s_mv: null, qrs_amp_mv: 1.28, t_mv: null, st_mv: null, eje_qrs: 43, eje_p: null,
  });
});

test('biomedic: la FC se calcula con Int RR solo si el PDF no la trae', () => {
  const r = extraerDatosEKG(biomedic({ fc: null }));
  assert.equal(r.estudio.fc_promedio, 133);
  assert.match(r.aviso, /60000 \/ 451/);
  const sinMedidas = extraerDatosEKG(biomedic({ fc: 'FC 118 lpm', vacio: true, conclusion: [] })).estudio;
  assert.deepEqual([sinMedidas.fc_promedio, sinMedidas.rr_ms, sinMedidas.diagnostico, sinMedidas.qrs_amp_mv], [118, null, null, null]);
  assert.equal(extraerDatosEKG(biomedic({ fc: null, vacio: true, conclusion: [] })).ok, false);
});

test('biomedic: la especie se lee del encabezado y se normaliza', () => {
  const especie = (texto) => extraerDatosEKG(biomedic({ especie: texto })).estudio.pdf_especie;
  assert.equal(especie('Canino/Caniche'), 'canino');
  assert.equal(especie('PERRA / Mestizo'), 'canino');
  assert.equal(especie('Gato/Siamés'), 'felino');
  assert.equal(especie('Felino'), 'felino');
  assert.equal(especie('Conejo/Enano'), 'Conejo'); // desconocida: tal cual, no genera aviso
  assert.equal(especie('/Caniche'), null);
  assert.equal(especie(''), null);
});

test('FC promedio en cascada: PDF > Int RR > examen clínico > vacía', () => {
  const fc = (opciones, fcClinica) => {
    const { estudio } = extraerDatosEKG(biomedic(opciones));
    return ekgAutocompletados(estudio, { especie: 'canino', fcClinica }).fc_promedio ?? estudio.fc_promedio;
  };
  assert.equal(fc({}, '100'), 139); // a) informada
  assert.equal(fc({ fc: null }, '100'), 133); // b) 60000 / 451
  assert.equal(fc({ fc: null, vacio: true }, '100'), 100); // c) clínica
  assert.equal(fc({ fc: null, vacio: true }, ''), null); // d) vacía
});

test('biomedic: conclusiones en varios renglones, sin la firma; y página girada', () => {
  const paginas = biomedic({ conclusion: [[699.6, 80, 'taquicardia sinusal'], [690.5, 28, 'Sin arritmias'], [681, 28, 'EEM conservado']] });
  const esperado = 'taquicardia sinusal\nSin arritmias\nEEM conservado';
  assert.equal(extraerDatosEKG(paginas).estudio.diagnostico, esperado);
  for (const signo of [1, -1]) {
    const girada = paginas.map((p) => p.map((i) => {
      const [x, y] = i.transform.slice(4);
      return { ...i, transform: [0, signo, -signo, 0, -signo * y, signo * x] };
    }));
    const { estudio } = extraerDatosEKG(girada);
    assert.deepEqual([estudio.diagnostico, estudio.pdf_nombre, estudio.qt_ms, estudio.fecha_estudio],
      [esperado, 'PRUEBA, LOLA', 195, '2026-12-24']);
  }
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

const auto = (datos, origen) => ({ ...ekgAutocompletados(datos, origen) });

test('autocompletado: valores de la carga manual según la especie', () => {
  const manual = { formato: 'manual' };
  assert.deepEqual(auto(manual, { especie: 'canino', fcClinica: '100' }), {
    fc_promedio: 100, velocidad_mm_s: 25, posicion: 'Estación', ritmo_base: 'Arritmia sinusal',
  });
  assert.deepEqual(auto(manual, { especie: 'felino', fcClinica: '' }), {
    fc_promedio: null, velocidad_mm_s: 25, posicion: 'Decúbito esternal', ritmo_base: 'Taquicardia sinusal',
  });
  // Sin especie reconocida no se supone posición ni ritmo.
  assert.deepEqual(auto(manual, { especie: '', fcClinica: '' }), {
    fc_promedio: null, velocidad_mm_s: 25, posicion: null, ritmo_base: null,
  });
});

test('autocompletado: la FC del PDF le gana a la clínica, y con PDF no hay defaults', () => {
  const origen = { especie: 'canino', fcClinica: '100' };
  assert.deepEqual(auto({ formato: 'generico', fc_promedio: 78 }, origen), {});
  assert.deepEqual(auto({ formato: 'biomedic', fc_promedio: 133, rr_ms: 451 }, origen), {}); // calculada
  assert.deepEqual(auto({ formato: 'biomedic', fc_promedio: null }, origen), { fc_promedio: 100 });
});

test('una fila sin ningún dato no viaja', () => {
  assert.equal(ekgFilaVacia({ formato: 'manual', principal: true, r_mv: null }), true);
  assert.equal(ekgFilaVacia({ formato: 'manual', principal: true, r_mv: 0 }), false);
  assert.equal(ekgFilaVacia({ formato: 'manual', principal: true, posicion: 'Estación' }), false);
});
