// Tests de la interpretación diagnóstica (8.7b), del parser del PDF de eco y de
// los índices calculados (unidades 8.7d: lineales en mm).
// Corre con: node --test tests/
//
// app.js es un script de navegador (toca el DOM al cargar), así que acá se
// recortan solo las secciones puras, entre los marcadores
// `// >>> CLASIFICACION-PURA` / `// <<< CLASIFICACION-PURA`,
// `// >>> PARSER-ECO-PURO` / `// <<< PARSER-ECO-PURO` e
// `// >>> INDICES-ECO-PUROS` / `// <<< INDICES-ECO-PUROS`, y se corren en un
// contexto aislado de `vm`. Los umbrales salen de CRITERIOS DE CLASIFICACION.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const fuente = readFileSync(new URL('../interface/app.js', import.meta.url), 'utf8');

function recortar(marca) {
  const inicio = fuente.indexOf(`// >>> ${marca}`);
  const fin = fuente.indexOf(`// <<< ${marca}`);
  assert.ok(inicio !== -1 && fin > inicio, `marcadores ${marca} en app.js`);
  return fuente.slice(inicio, fin);
}

const contexto = vm.createContext({});
vm.runInContext(recortar('PARSER-ECO-PURO'), contexto);
vm.runInContext(recortar('INDICES-ECO-PUROS'), contexto);
vm.runInContext(recortar('CLASIFICACION-PURA'), contexto);
vm.runInContext(`${recortar('MORFOLOGIA-PURA')}; globalThis.OPCIONES_MORFOLOGIA = OPCIONES_MORFOLOGIA;`, contexto);
const {
  calcularACVIM, calcularMINE2, calcularHP, calcularClasificaciones,
  criteriosCruzados, armarDescripciones, hayAlteracionAV, OPCIONES_MORFOLOGIA,
  evaluarSignosHP, detectarAscitis, extraerDatosEcocardiografia, ecoTraeMedidas, calcularIndicesEco, filtrarIndicesPorEspecie, ecoCampoDisponible, r2,
} = contexto;

// ctx base: perro con soplo mitral, sin datos.
function ctx({ especie = 'canino', soplos = [{ foco: 'Mitral' }], eco = {}, manual = {}, anamnesis = null, historial = null } = {}) {
  return { especie, soplos, eco, manual: { hp_seccion: 'auto', ...manual }, anamnesis, historial };
}

// Objetos creados dentro del contexto vm tienen otro prototipo: se comparan
// como JSON.
const plano = (x) => JSON.parse(JSON.stringify(x));

// --- Redondeo ------------------------------------------------------------------
test('r2 redondea a 2 decimales sin error binario', () => {
  assert.equal(r2(1.905), 1.91);
  assert.equal(r2(2.005), 2.01);
  assert.equal(r2(1.004), 1);
});

// --- ACVIM ---------------------------------------------------------------------
test('ACVIM: B2 exige LA/Ao ≥ 1.60 y LVIDDN ≥ 1.70', () => {
  const b = (laAo, lviddn) => calcularACVIM(ctx({ eco: { ai_ao_lineal: laAo, dvid_indexado: lviddn } }));
  assert.equal(b(1.60, 1.70).valor, 'B2');
  assert.equal(b(1.60, 1.70).origen, 'calculado');
  assert.equal(b(1.59, 1.70).valor, 'B1');
  assert.equal(b(1.60, 1.69).valor, 'B1');
  assert.equal(b(1.595, 1.70).valor, 'B2', '1.595 redondea a 1.60');
});

test('ACVIM: felino → null', () => {
  assert.equal(calcularACVIM(ctx({ especie: 'felino', eco: { ai_ao_lineal: 2, dvid_indexado: 2 } })), null);
});

test('ACVIM: sin soplo mitral → null', () => {
  assert.equal(calcularACVIM(ctx({ soplos: [] })), null);
  assert.equal(calcularACVIM(ctx({ soplos: [{ foco: 'Tricuspídeo' }] })), null);
});

test('ACVIM y MINE 2: un diagnóstico de otra enfermedad los inhabilita', () => {
  const eco = { ai_ao_lineal: 1.8, dvid_indexado: 1.9, velocidad_e_mitral: 130 };
  const con = (diagnostico_grupo, manual) => calcularClasificaciones({ ...ctx({ eco, manual }), diagnostico_grupo });
  for (const grupo of [null, undefined, 'Mitral', 'Tricuspídea', 'AV Bilateral', 'Estructura y función conservada']) {
    assert.equal(con(grupo).acvim.valor, 'B2', String(grupo));
    assert.ok(con(grupo).mine2, String(grupo));
  }
  // Los nombres salen de la lista real: si alguien renombra un grupo, esto falla.
  const lista = fuente.slice(fuente.indexOf('const DIAGNOSTICOS_INTERPRETACION'), fuente.indexOf('const selectDiagnostico'));
  for (const grupo of ['CMD', 'CMAVD', 'Estenosis Pulmonar', 'Conducto Arterioso Persistente', 'Comunicación Interatrial']) {
    assert.ok(lista.includes(`['${grupo}', [`), grupo);
    for (const manual of [{}, { acvim_estadio: 'B2' }]) {
      assert.equal(con(grupo, manual).acvim, null, grupo);
      assert.equal(con(grupo, manual).mine2, null, grupo);
    }
  }
});

test('Morfología: 18 opciones, cada una en su válvula', () => {
  const cuenta = Object.fromEntries(OPCIONES_MORFOLOGIA.map((g) => [g.subgrupo, g.opciones.length]));
  assert.deepEqual(cuenta, { general: 1, mitral: 5, tricuspidea: 5, aortica: 2, pulmonar: 4, mixta: 1 });
  assert.equal(new Set(OPCIONES_MORFOLOGIA.flatMap((g) => g.opciones)).size, 18);
});

test('Morfología: sin nada → null; el texto libre va al final y sin subgrupo', () => {
  assert.equal(armarDescripciones([], null), null);
  assert.deepEqual(plano(armarDescripciones([{ subgrupo: 'mitral', opcion: 'A' }], 'dictado')), [
    { grupo: 'valvulas', subgrupo: 'mitral', opcion: 'A', orden: 0 },
    { grupo: 'valvulas', subgrupo: null, opcion: 'dictado', orden: 1 },
  ]);
});

test('Criterio cruzado: alteración AV + soplo = endocardiosis, sin cambiar ACVIM / MINE 2', () => {
  const eco = { ai_ao_lineal: 1.8, dvid_indexado: 1.9, velocidad_e_mitral: 130 };
  const con = (subgrupo, extra = {}) => ({ ...ctx({ eco }), alteracion_av: hayAlteracionAV(armarDescripciones([{ subgrupo, opcion: 'x' }], null)), ...extra });
  const etiqueta = (c) => plano(criteriosCruzados(c));
  for (const s of ['mitral', 'tricuspidea', 'mixta']) assert.deepEqual(etiqueta(con(s)), ['endocardiosis'], s);
  for (const s of ['general', 'aortica', 'pulmonar', null]) assert.deepEqual(etiqueta(con(s)), [], String(s));
  const base = plano(calcularClasificaciones(ctx({ eco })));
  for (const s of ['mitral', 'tricuspidea', 'aortica']) assert.deepEqual(plano(calcularClasificaciones(con(s))), base, s);
  // Con soplo no mitral hay etiqueta, pero ACVIM sigue sin aplicar.
  const basal = con('mitral', { soplos: [{ foco: 'Basal izquierdo' }] });
  assert.deepEqual(etiqueta(basal), ['endocardiosis']);
  assert.equal(calcularACVIM(basal), null);
  for (const extra of [{ soplos: [] }, { especie: 'felino' }, { diagnostico_grupo: 'CMD' }, { clasificacion_omitida: true }]) {
    assert.deepEqual(etiqueta(con('mitral', extra)), [], JSON.stringify(extra));
  }
});

test('Diagnóstico conservado: al omitir no se clasifica', () => {
  const c = { ...ctx({ eco: { ai_ao_lineal: 1.8, dvid_indexado: 1.9 } }), diagnostico_grupo: 'Estructura y función conservada' };
  assert.equal(calcularClasificaciones(c).acvim.valor, 'B2');
  const omitida = calcularClasificaciones({ ...c, clasificacion_omitida: true });
  assert.deepEqual([omitida.acvim, omitida.mine2], [null, null]);
});

test('ACVIM: sin peso (sin LVIDDN) → estimado + faltante', () => {
  const r = calcularACVIM(ctx({ eco: { ai_ao_lineal: 1.40 } }));
  assert.equal(r.valor, 'B1');
  assert.equal(r.origen, 'estimado');
  assert.deepEqual(plano(r.faltantes), ['LVIDDN']);
  const r2b = calcularACVIM(ctx({ eco: { ai_ao_lineal: 1.80 } }));
  assert.equal(r2b.valor, 'B2', 'el único criterio disponible coincide con B2');
});

test('ACVIM: historial = null → salta "última consulta"', () => {
  const r = calcularACVIM(ctx({ historial: null }));
  assert.equal(r.origen, 'estimado');
  assert.equal(r.valor, 'B1');
  assert.deepEqual(plano(r.faltantes), ['LA/Ao', 'LVIDDN']);
});

test('ACVIM: con historial y un faltante → última consulta', () => {
  const r = calcularACVIM(ctx({ eco: { ai_ao_lineal: 1.4 }, historial: { acvim_estadio: 'B2' } }));
  assert.equal(r.valor, 'B2');
  assert.equal(r.origen, 'ultima_consulta');
});

test('ACVIM: historial C/D nunca baja a B', () => {
  const datosB1 = { ai_ao_lineal: 1.2, dvid_indexado: 1.3 };
  assert.equal(calcularACVIM(ctx({ eco: datosB1, historial: { acvim_estadio: 'C' } })).valor, 'C');
  assert.equal(calcularACVIM(ctx({ eco: datosB1, historial: { acvim_estadio: 'D' } })).valor, 'D');
});

test('ACVIM: prellenado C con edema documentado', () => {
  const datosB1 = { ai_ao_lineal: 1.2, dvid_indexado: 1.3 };
  const porEco = calcularACVIM(ctx({
    eco: datosB1,
    manual: { eco_pulmonar_hallazgos: ['Síndrome alveolointersticial coalescente (líneas B en cortina)'] },
  }));
  assert.equal(porEco.valor, 'C');
  assert.equal(porEco.origen, 'estimado');
  const nodulo = calcularACVIM(ctx({ eco: datosB1, manual: { eco_pulmonar_hallazgos: ['Signo de nódulo'] } }));
  assert.equal(nodulo.valor, 'B1', 'el signo de nódulo no suma');
  assert.equal(calcularACVIM(ctx({ eco: { ...datosB1, efusion_pleural: 'Leve' } })).valor, 'C');
  assert.equal(calcularACVIM(ctx({ eco: { ...datosB1, efusion_pleural: 'No' } })).valor, 'B1');
  assert.equal(calcularACVIM(ctx({ eco: datosB1, anamnesis: 'Abdomen distendido con ascitis.' })).valor, 'C');
  assert.equal(calcularACVIM(ctx({ eco: datosB1, anamnesis: 'Sin ascitis ni edemas.' })).valor, 'B1');
});

test('ACVIM: el selector manual pisa todo', () => {
  const r = calcularACVIM(ctx({ eco: { ai_ao_lineal: 1.2, dvid_indexado: 1.3 }, manual: { acvim_estadio: 'D' } }));
  assert.equal(r.valor, 'D');
  assert.equal(r.origen, 'manual');
});

test('detectarAscitis: negaciones en las 3 palabras previas', () => {
  assert.equal(detectarAscitis('Presenta ascitis moderada'), true);
  assert.equal(detectarAscitis('no se observa ascitis'), false);
  assert.equal(detectarAscitis('Líquido libre abdominal'), true);
  assert.equal(detectarAscitis('niega efusión abdominal'), false);
  assert.equal(detectarAscitis(null), false);
});

// --- MINE 2 --------------------------------------------------------------------
function mine2(eco, extra = {}) {
  return calcularMINE2(ctx({ eco, ...extra }));
}
// Base con 1 punto en las variables que no se prueban.
const baseMine2 = { ai_ao_lineal: 1.0, dvid_indexado: 1.0, velocidad_e_mitral: 100 };

test('MINE 2: LA/Ao 1.60 / 1.70 / 1.90 / 1.905 / 1.91 / 2.50', () => {
  const p = (v) => mine2({ ...baseMine2, ai_ao_lineal: v }).datos_usados.puntos.laAo;
  assert.equal(p(1.60), 1);
  assert.equal(p(1.70), 2);
  assert.equal(p(1.90), 2);
  assert.equal(p(1.905), 3, '1.905 → 1.91 (> 1.90)');
  assert.equal(p(1.91), 3);
  assert.equal(p(2.50), 3);
  assert.equal(p(2.51), 4);
});

test('MINE 2: LVIDDN 2.00 / 2.005 / 2.30', () => {
  const p = (v) => mine2({ ...baseMine2, dvid_indexado: v }).datos_usados.puntos.lviddn;
  assert.equal(p(1.69), 1);
  assert.equal(p(2.00), 2);
  assert.equal(p(2.005), 3, '2.005 → 2.01 (> 2.00)');
  assert.equal(p(2.30), 3);
  assert.equal(p(2.31), 4);
});

test('MINE 2: E 119 / 120 / 150 / 151 cm/s', () => {
  const p = (v) => mine2({ ...baseMine2, velocidad_e_mitral: v }).datos_usados.puntos.eVel;
  assert.equal(p(119), 1);
  assert.equal(p(120), 2);
  assert.equal(p(150), 2);
  assert.equal(p(151), 3);
});

test('MINE 2: severidad, "B2 avanzado" y no aplica en C/felino', () => {
  const r = mine2({ ai_ao_lineal: 2.6, dvid_indexado: 2.4, velocidad_e_mitral: 160 });
  assert.equal(r.valor, 11);
  assert.equal(r.clasificacion, 'tardio');
  const severo = mine2({ ai_ao_lineal: 2.0, dvid_indexado: 2.1, velocidad_e_mitral: 130 });
  assert.equal(severo.valor, 3 + 3 + 2);
  assert.equal(severo.clasificacion, 'severo');
  assert.equal(severo.b2_avanzado, true);
  assert.equal(mine2(baseMine2).clasificacion, 'leve');
  assert.equal(calcularMINE2(ctx({ eco: baseMine2, manual: { acvim_estadio: 'C' } })), null);
  assert.equal(calcularMINE2(ctx({ especie: 'felino', eco: baseMine2 })), null);
});

// 8.7i: en C o D la medicación y los signos clínicos alteran las variables.
test('MINE 2: solo B1/B2 — no se calcula en C ni en D, sea cual sea el origen', () => {
  const datosB2 = { ai_ao_lineal: 2.0, dvid_indexado: 2.1, velocidad_e_mitral: 130 };
  const datosB1 = { ai_ao_lineal: 1.2, dvid_indexado: 1.3, velocidad_e_mitral: 100 };
  assert.equal(mine2(datosB1).valor, 3, 'B1 calculado → se calcula');
  assert.equal(mine2(datosB2).valor, 8, 'B2 calculado → se calcula');
  ['B1', 'B2'].forEach((estadio) => {
    assert.notEqual(mine2(datosB2, { manual: { acvim_estadio: estadio } }), null, `${estadio} manual`);
  });
  ['C', 'D'].forEach((estadio) => {
    assert.equal(mine2(datosB2, { manual: { acvim_estadio: estadio } }), null, `${estadio} manual`);
    assert.equal(mine2(datosB2, { historial: { acvim_estadio: estadio, mine2_puntaje: 8 } }), null, `${estadio} de la última consulta`);
    assert.equal(calcularMINE2({ ...ctx({ eco: datosB2 }), estadioACVIM: estadio }), null, `${estadio} pasado en ctx`);
  });
  // C prellenado por edema documentado (estimado).
  assert.equal(mine2({ ...datosB2, efusion_pleural: 'Leve' }), null);
  const todo = calcularClasificaciones(ctx({ eco: datosB2, manual: { acvim_estadio: 'D' } }));
  assert.equal(todo.acvim.valor, 'D');
  assert.equal(todo.mine2, null);
});

test('MINE 2: una variable faltante → coherencia (promedio hacia arriba)', () => {
  // LA/Ao 3 puntos, LVIDDN 2 puntos → E recibe ceil(2.5) = 3 (máx. de E = 3).
  const r = mine2({ ai_ao_lineal: 2.0, dvid_indexado: 1.8 });
  assert.equal(r.origen, 'estimado');
  assert.deepEqual(plano(r.faltantes), ['velocidad E mitral']);
  assert.equal(r.datos_usados.puntos_estimados.eVel, 3);
  assert.equal(r.valor, 3 + 2 + 3);
  // Tope: LA/Ao 4 y LVIDDN 4 → E recibe min(4, 3) = 3.
  assert.equal(mine2({ ai_ao_lineal: 2.6, dvid_indexado: 2.4 }).datos_usados.puntos_estimados.eVel, 3);
});

test('MINE 2: todas faltantes → 1 punto cada una', () => {
  const r = mine2({});
  assert.equal(r.valor, 3);
  assert.equal(r.clasificacion, 'leve');
  assert.equal(r.origen, 'estimado');
});

test('MINE 2: faltante con historial → última consulta', () => {
  const r = mine2({ ai_ao_lineal: 2.0 }, { historial: { mine2_puntaje: 6, mine2_clasificacion: 'moderado' } });
  assert.equal(r.valor, 6);
  assert.equal(r.origen, 'ultima_consulta');
});

// --- HP ------------------------------------------------------------------------
function hp(eco, manual = {}, extra = {}) {
  return calcularHP(ctx({ eco, manual, ...extra }));
}

test('HP: TRV 300 / 301 / 340 / 341 cm/s (alerta y franjas)', () => {
  assert.equal(hp({ vmax_tricuspideo: 300 }), null, '3.00 no es > 3.0: sin alerta, sección vacía');
  assert.equal(hp({ vmax_tricuspideo: 301 }).valor, 'intermedia');
  assert.equal(hp({ vmax_tricuspideo: 340 }).valor, 'intermedia');
  const alto = hp({ vmax_tricuspideo: 341, at_pulmonar: 50 });
  assert.equal(alto.valor, 'alta', '> 3.4 con 1 sitio');
  assert.equal(hp({ vmax_tricuspideo: 341 }).valor, 'intermedia', '> 3.4 con 0 sitios');
  assert.equal(hp({ vmax_tricuspideo: 300 }, { hp_seccion: 'habilitada' }).valor, 'baja');
});

test('HP: AT 57 / 58 ms', () => {
  assert.equal(evaluarSignosHP(ctx({ eco: { at_pulmonar: 57 } })).items.sitio2.at_pulmonar, true);
  assert.equal(evaluarSignosHP(ctx({ eco: { at_pulmonar: 58 } })).items.sitio2.at_pulmonar, false);
});

test('HP: AT:ET 0.29 / 0.30 y calculado desde AT/ET', () => {
  assert.equal(evaluarSignosHP(ctx({ eco: { at_et_pulmonar: 0.29 } })).items.sitio2.at_et_pulmonar, true);
  assert.equal(evaluarSignosHP(ctx({ eco: { at_et_pulmonar: 0.30 } })).items.sitio2.at_et_pulmonar, false);
  const calc = evaluarSignosHP(ctx({ eco: { at_pulmonar: 60, et_pulmonar: 210 } }));
  assert.equal(calc.valores.at_et_pulmonar, 0.29);
  assert.equal(calc.items.sitio2.at_et_pulmonar, true);
  assert.equal(evaluarSignosHP(ctx({ eco: { at_pulmonar: 60, et_pulmonar: 200 } })).items.sitio2.at_et_pulmonar, false);
});

test('HP: morfología Tipo I no cuenta; Tipo III (notching) sí', () => {
  assert.equal(evaluarSignosHP(ctx({ manual: { morfo_pulmonar: 'Aortisada Tipo I' } })).items.sitio2.notching, false);
  assert.equal(evaluarSignosHP(ctx({ manual: { morfo_pulmonar: 'Aortisada Tipo III' } })).items.sitio2.notching, true);
  const e = evaluarSignosHP(ctx({ manual: { morfo_pulmonar: 'Aortisada Tipo III' } }));
  assert.equal(e.alerta, false, 'el notching no es alerta numérica');
});

test('HP: DVD/DVI 0.50…1.01 (dvid y dvdd en mm)', () => {
  // dvid = 40 mm → dvdd = ratio × 40.
  const casos = [[0.50, false], [0.51, false], [0.69, false], [0.70, true], [0.71, true],
    [0.99, true], [1.00, true], [1.01, true]];
  casos.forEach(([ratio, presente]) => {
    const e = evaluarSignosHP(ctx({ eco: { dvid: 40, dvdd: r2(ratio * 40) } }));
    assert.equal(e.valores.dvd_dvi, ratio, `DVD/DVI ${ratio}`);
    assert.equal(e.items.sitio1.dvd_dvi, presente, `DVD/DVI ${ratio}`);
    assert.equal(e.alerta, presente, `alerta con DVD/DVI ${ratio}`);
  });
  const r = hp({ dvid: 40, dvdd: 28 });
  assert.ok(r.advertencias.some((a) => a.includes('DVD/DVI ≥ 0.70')));
});

test('HP: signos no cargados no cuentan', () => {
  const r = hp({ vmax_tricuspideo: 320 });
  assert.equal(r.n_sitios, 0);
  assert.equal(r.sitios_evaluados, 0);
  const e = evaluarSignosHP(ctx({}));
  assert.equal(e.items.sitio1.aplanamiento_septal, undefined);
  assert.equal(e.items.sitio3.dilatacion_ad, undefined);
});

test('HP: 3 sitios + TRV → calculado; 2 de 3 → estimado', () => {
  const signos = { sitio1: { aplanamiento_septal: true }, sitio3: { dilatacion_ad: false } };
  const cerrado = hp({ vmax_tricuspideo: 280, at_pulmonar: 50 }, { hp_seccion: 'habilitada', hp_signos: signos });
  assert.equal(cerrado.origen, 'calculado');
  assert.equal(cerrado.sitios_evaluados, 3);
  assert.equal(cerrado.n_sitios, 2);
  assert.equal(cerrado.valor, 'intermedia');
  const dos = hp({ vmax_tricuspideo: 280, at_pulmonar: 50 },
    { hp_seccion: 'habilitada', hp_signos: { sitio1: { aplanamiento_septal: true } } });
  assert.equal(dos.origen, 'estimado');
  assert.equal(dos.sitios_evaluados, 2);
});

test('HP sin datos (sección habilitada) → baja', () => {
  const r = hp({}, { hp_seccion: 'habilitada' });
  assert.equal(r.valor, 'baja');
  assert.equal(r.origen, 'estimado');
  assert.deepEqual(plano(r.faltantes), ['TRV', 'DVDd', 'DVDs', 'PLVDd', 'PLVDs']);
});

test('HP: sección deshabilitada, ítem deshabilitado y felino', () => {
  assert.equal(hp({ vmax_tricuspideo: 350 }, { hp_seccion: 'deshabilitada' }), null);
  const e = evaluarSignosHP(ctx({ eco: { at_pulmonar: 50 }, manual: { hp_signos: { deshabilitados: ['sitio2.at_pulmonar'] } } }));
  assert.equal(e.items.sitio2.at_pulmonar, false);
  assert.equal(e.alerta, false);
  assert.equal(hp({ vmax_tricuspideo: 350 }, {}, { especie: 'felino' }), null);
});

test('HP: TP/Ao = 1 / ao_ap, RPAD < 30 %, regurgitación > 250 cm/s', () => {
  assert.equal(evaluarSignosHP(ctx({ eco: { ao_ap: 1.0 } })).items.sitio2.tp_ao, false);
  assert.equal(evaluarSignosHP(ctx({ eco: { ao_ap: 0.9 } })).items.sitio2.tp_ao, true);
  assert.equal(evaluarSignosHP(ctx({ eco: { dapd: 29 } })).items.sitio2.rpad, true);
  assert.equal(evaluarSignosHP(ctx({ eco: { dapd: 30 } })).items.sitio2.rpad, false);
  assert.equal(evaluarSignosHP(ctx({ eco: { vel_regurg_pulmonar: 250 } })).items.sitio2.vel_regurg_pulmonar, false);
  assert.equal(evaluarSignosHP(ctx({ eco: { vel_regurg_pulmonar: 251 } })).items.sitio2.vel_regurg_pulmonar, true);
});

test('HP con historial y datos incompletos → última consulta', () => {
  const r = hp({ vmax_tricuspideo: 320 }, {}, { historial: { hp_clasificacion: 'alta' } });
  assert.equal(r.valor, 'alta');
  assert.equal(r.origen, 'ultima_consulta');
});

test('calcularClasificaciones: MINE 2 usa el estadio propuesto por ACVIM', () => {
  const r = calcularClasificaciones(ctx({ eco: { ai_ao_lineal: 2.0, dvid_indexado: 2.1, velocidad_e_mitral: 130 } }));
  assert.equal(r.acvim.valor, 'B2');
  assert.equal(r.mine2.b2_avanzado, true);
  assert.equal(r.hp, null);
});

// --- Parser: velocidades en cm/s ----------------------------------------------
test('Parser: "E Vel VM" (Mindray, cm/s) y conversión m/s → cm/s', () => {
  assert.equal(extraerDatosEcocardiografia('E Vel VM:85.3cm/s').velocidad_e_mitral, 85.3);
  assert.equal(extraerDatosEcocardiografia('E Vel VM: 112 cm/s').velocidad_e_mitral, 112);
  assert.equal(extraerDatosEcocardiografia('Onda E: 0.95 m/s').velocidad_e_mitral, 95);
  assert.equal(extraerDatosEcocardiografia('Onda E: 0,95').velocidad_e_mitral, 95, 'sin unidad y < 10 → m/s');
});

// --- Parser: lineales en mm (8.7d) ----------------------------------------------
test('Parser: lineales en mm; convierte desde cm', () => {
  // Mindray M8 / Vetus E7: cm con la unidad pegada.
  const cm = extraerDatosEcocardiografia('SIVd:0.35cm DIVId:3.11cm PPVId: 0.43 cm Diámetro AI:1.79cm Diámetro aorta:1.18cm');
  assert.equal(cm.sivd, 3.5);
  assert.equal(cm.dvid, 31.1);
  assert.equal(cm.ppvid, 4.3);
  assert.equal(cm.ai_lineal, 17.9);
  assert.equal(cm.ao_lineal, 11.8);
  // Mindray M6Vet / Cube-Teich: ya viene en mm, no se toca.
  const mm = extraerDatosEcocardiografia('IVSd: 3.5mm LVIDd: 31.1mm LVIDs: 12mm');
  assert.equal(mm.sivd, 3.5);
  assert.equal(mm.dvid, 31.1);
  assert.equal(mm.dvs, 12);
  // Sin unidad detectable: se asume mm (la de destino).
  assert.equal(extraerDatosEcocardiografia('LVIDd 31.1').dvid, 31.1);
  // Coma decimal y redondeo sin ruido binario.
  assert.equal(extraerDatosEcocardiografia('DIVId: 3,11 cm').dvid, 31.1);
  assert.equal(extraerDatosEcocardiografia('DIVIs:1.2cm').dvs, 12);
});

// --- Parser: aorta (2026-12-31) --------------------------------------------------
test('Parser: la aorta es el diámetro, nunca el cociente AI/Ao', () => {
  const ao = (texto) => extraerDatosEcocardiografia(texto).ao_lineal;
  // M-Teich: los dos cocientes vienen antes que el diámetro.
  assert.equal(ao('LA Diam : 3.05 cm   LA Diam/Ao Diam : 1.63   Ao Diam/LA Diam : 0.61  AO AO  Ao Diam : 1.87 cm'), 18.7);
  // Vinno: varios espacios, valor repetido y unidad después de "Fin".
  assert.equal(ao('Ao   Diam   23.51   23.51   Fin   mm  LA   Diam   24.96   24.96   Fin   mm  LA/Ao   1.06'), 23.51);
  // Mindray, en cm y en mm, con AI/Ao y Ao/AI.
  assert.equal(ao('AI/Ao(2D)  Diámetro AI: 2.33cm Diámetro aorta: 1.28cm AI/Ao: 1.82'), 12.8);
  assert.equal(ao('Ao/AI(2D)  Diámetro AI: 21.9mm Diámetro aorta: 17.7mm  Ao/AI: 0.81'), 17.7);
  // Cube/Teich y "Ao" suelto con coma decimal.
  assert.equal(ao('LA/Ao: 1.40  Ao Root Diam: 15.2mm'), 15.2);
  assert.equal(ao('AI/Ao   1,09  Ao   2,77 cm  AI   3,02 cm'), 27.7);
  // Sin diámetro en el PDF, el campo queda vacío.
  for (const texto of ['Relacion AI/Ao: 1.8', 'AI / Ao 1.8', 'LA/Ao   1.06', 'LA Diam / Ao Diam : 1.63', 'Vmax Ao: 1 m/s', 'Vmax Ao 120.5 cm/s', 'Gradiente Ao: 12 mmHg']) {
    assert.equal(ao(texto), null, texto);
  }
  // El cociente sigue yendo a su propio campo.
  assert.equal(extraerDatosEcocardiografia('LA/Ao   1.06').ai_ao_lineal, 1.06);
});

test('Parser: aurícula izquierda y AI/Ao en M-Teich y Vinno', () => {
  const leer = (texto) => {
    const { ai_lineal, ai_ao_lineal, ao_lineal } = extraerDatosEcocardiografia(texto);
    return [ai_lineal, ai_ao_lineal, ao_lineal];
  };
  const mteich = 'LA LA  LA Diam : 3.05 cm   LA Diam/Ao Diam : 1.63   Ao Diam/LA Diam : 0.61  LA(Simp)  LA ESV(A4C) : 16.19 mL  AO AO  Ao Diam : 1.87 cm';
  assert.deepEqual(leer(mteich), [30.5, 1.63, 18.7]);
  assert.deepEqual(leer('Ao   Diam   23.51   23.51   Fin   mm  LA   Diam   24.96   24.96   Fin   mm  LA/Ao   1.06'), [24.96, 1.06, 23.51]);
  assert.deepEqual(leer('AI/Ao(2D)  Diámetro AI: 2.33cm Diámetro aorta: 1.28cm AI/Ao: 1.82'), [23.3, 1.82, 12.8]);
  // La inversa no es AI/Ao, y un cociente no es un diámetro.
  assert.deepEqual(leer('Ao Diam/LA Diam : 0.61  Ao/AI: 0.81'), [null, null, null]);
  assert.deepEqual(leer('Relacion AI/Ao: 1.8'), [null, 1.8, null]);
  // El valor leído alcanza para B2 junto con el LVIDDN.
  const { ai_ao_lineal } = extraerDatosEcocardiografia(mteich);
  const estadio = (lviddn) => calcularACVIM(ctx({ eco: { ai_ao_lineal, dvid_indexado: lviddn } }));
  assert.equal(estadio(1.7).valor, 'B2');
  assert.equal(estadio(1.7).origen, 'calculado');
  assert.equal(estadio(1.69).valor, 'B1');
});

// --- Índices: entran mm, se calcula en cm ---------------------------------------
test('Índices: Cornell, Devereux, MVCF y EPR con lineales en mm', () => {
  const peso = 7.5;
  const r = plano(calcularIndicesEco(
    { dvid: 31.1, dvs: 12, sivd: 3.5, sivs: 9.5, ppvid: 4.3, ppvis: 12, ai_lineal: 17.9, ao_lineal: 11.8, tiempo_eyectivo: 0.2 },
    peso,
  ));
  const red3 = (x) => Math.round(x * 1000) / 1000;
  // LVIDDN = DVId (cm) / peso^0.294 (Cornell 2004): el umbral ACVIM (1.70) es en cm.
  assert.equal(r.dvid_indexado, red3(3.11 / peso ** 0.294));
  assert.equal(r.dvs_indexado, red3(1.2 / peso ** 0.315));
  assert.equal(r.sivd_indexado, red3(0.35 / peso ** 0.241));
  assert.equal(r.ai_indexado, red3(1.79 / peso ** 0.273));
  assert.equal(r.ao_indexado, red3(1.18 / peso ** 0.309));
  // Devereux en cm → gramos.
  const masa = red3(1.04 * ((3.11 + 0.35 + 0.43) ** 3 - 3.11 ** 3) + 0.6);
  assert.equal(r.masa_vi, masa);
  assert.ok(r.masa_vi > 20 && r.masa_vi < 40, 'masa VI en un rango fisiológico, no ×1000');
  assert.equal(r.indice_masa_vi, red3(masa / (0.1017 * peso ** 0.6667)));
  // Cocientes: no dependen de la unidad.
  assert.equal(r.epr, red3((0.35 + 0.43) / 3.11));
  assert.equal(r.mvcf, red3((3.11 - 1.2) / (3.11 * 0.2)));
});

test('Masa VI: en gato sin los 0,6 g; en perro y sin especie, como siempre', () => {
  const masa = (especie) => plano(calcularIndicesEco({ dvid: 15, sivd: 4, ppvid: 4 }, 4, especie));
  const pared = 1.04 * (2.3 ** 3 - 1.5 ** 3);
  const red3 = (x) => Math.round(x * 1000) / 1000;
  assert.equal(masa('felino').masa_vi, red3(pared));
  assert.equal(masa('felino').masa_vi_peso, red3(red3(pared) / 4));
  for (const e of ['canino', '', undefined]) assert.equal(masa(e).masa_vi, red3(pared + 0.6));
});

test('Índices: los mismos valores en mm dan el mismo LVIDDN que antes en cm', () => {
  // Caso de la ejecución 2992 (2026-09-30): DVId 3.11 cm → LVIDDN 1.207.
  const peso = (3.11 / 1.207) ** (1 / 0.294);
  assert.equal(calcularIndicesEco({ dvid: 31.1 }, peso).dvid_indexado, 1.207);
});

test('Índices: sin peso no hay índices por peso, pero sí masa y EPR', () => {
  const r = plano(calcularIndicesEco({ dvid: 31.1, sivd: 3.5, ppvid: 4.3 }, ''));
  assert.equal(r.dvid_indexado, undefined);
  assert.ok(r.masa_vi > 0);
  assert.ok(r.epr > 0);
});

test('Especie: los índices alométricos solo quedan en canino; masa VI/peso, solo en gato', () => {
  const crudos = { dvid: 15, dvs: 8, sivd: 4, sivs: 6, ppvid: 4, ppvis: 6, ai_lineal: 12, ao_lineal: 9, volumen_ai_simp_simpson: 3, tiempo_eyectivo: 0.15 };
  const todos = calcularIndicesEco(crudos, 4);
  const { masa_vi_peso: masaPeso, ...perro } = plano(todos);
  assert.deepEqual(plano(filtrarIndicesPorEspecie(todos, 'canino')), perro);
  const comunes = ['epr', 'masa_vi', 'mvcf', 'volumen_ai_indexado'];
  assert.deepEqual(Object.keys(filtrarIndicesPorEspecie(todos, '')).sort(), comunes);
  assert.deepEqual(Object.keys(filtrarIndicesPorEspecie(todos, 'felino')).sort(), [...comunes, 'masa_vi_peso'].sort());
  assert.equal(masaPeso, Math.round((todos.masa_vi / 4) * 1000) / 1000);
  assert.equal(calcularIndicesEco({ masa_vi: 12 }, 4).masa_vi_peso, 3, 'con masa VI cargada a mano');
  assert.equal(calcularIndicesEco({ masa_vi: 12 }, '').masa_vi_peso, undefined);
  for (const c of ['dvid_indexado', 'ao_indexado', 'masa_vi_indexada', 'indice_masa_vi']) {
    assert.deepEqual([ecoCampoDisponible(c, 'canino'), ecoCampoDisponible(c, 'felino')], [true, false], c);
  }
  assert.deepEqual([ecoCampoDisponible('masa_vi_peso', 'canino'), ecoCampoDisponible('masa_vi_peso', 'felino')], [false, true]);
  assert.equal(filtrarIndicesPorEspecie(todos, 'felino').volumen_ai_indexado, 0.75);
  const pdf = extraerDatosEcocardiografia('LVIDd: 40 mm LVIDDN: 1.95 LAVI: 1.2 ml/kg');
  assert.equal(filtrarIndicesPorEspecie(pdf, 'canino').dvid_indexado, 1.95);
  const gato = filtrarIndicesPorEspecie(pdf, 'felino');
  assert.equal(gato.dvid_indexado, undefined);
  assert.deepEqual([gato.dvid, gato.volumen_ai_indexado], [40, 1.2]);
});

test('PDF con eco y EKG juntos: se reconoce el eco; un EKG solo no pasa por eco', () => {
  const ekg = 'Informe de Electrocardiograma Identificación FC promedio : 97bpm Duración de P : 36ms Eje P : 79° Intervalo PR : 76ms Duración del QRS : 52ms Amplitud de R : 1.28mV Intervalo de QT : 198ms Desnivel ST : -0.12mV aVF D2 aVL';
  assert.equal(ecoTraeMedidas(extraerDatosEcocardiografia(ekg)), false);
  const eco = 'SIVd: 0.70cm SIVs: 1.10cm DIVId: 2.50cm DIVIs: 1.40cm';
  assert.equal(ecoTraeMedidas(extraerDatosEcocardiografia(`${eco} ${ekg}`)), true);
  assert.equal(ecoTraeMedidas(extraerDatosEcocardiografia('DIVId: 2.50cm')), false, 'una sola coincidencia no alcanza');
});
