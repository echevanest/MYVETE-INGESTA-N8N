// Tests de la descripción morfológica en n8n (v90): informe, guardado, alerta y
// conexiones. Datos inventados. Corre con: node --test tests/descripciones_n8n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (v) => JSON.parse(readFileSync(new URL(`../n8n/workflow_B.${v}.json`, import.meta.url), 'utf8'));
const v89 = leer('v89');
const v90 = leer('v90');
const nodo = (nombre, w = v90) => w.nodes.find((n) => n.name === nombre);
const correr = (nombre, salidas, w) => {
  const $ = (n) => {
    if (!(n in salidas)) throw new Error(`${n} no se ejecutó`);
    return { first: () => ({ json: salidas[n] }), item: { json: salidas[n] } };
  };
  return new Function('$', nodo(nombre, w).parameters.jsCode)($);
};
const base = {
  filiacion: { tutor: { nombre: 'PRUEBA, ANA', id_myvete: '1' }, mascota: { nombre: 'PRUEBA', especie: 'canino', peso: 10 } },
  profesional: { nombre: 'Ana', apellido: 'Firmante', firma_url: 'x' },
  datos_ecocardiografia: { dvid: 40, epr: 0.4 },
  examen_clinico: { diagnostico: 'x', eco_pulmonar_hallazgos: ['Signo de nódulo'] },
};
const descripciones = [
  { grupo: 'valvulas', subgrupo: 'mitral', opcion: 'Engrosamiento de valvas mitrales.', orden: 0 },
  { grupo: 'valvulas', subgrupo: null, opcion: ' Texto  Dictado\u0007 ', orden: 1 },
];
const informe = (body, w) => correr('Preparar Datos para PDF', { Webhook: { body }, 'IA - Estructurar Anamnesis': {} }, w)[0].json;

test('informe: con descripción, la sección va después del eco y antes de ecografía pulmonar', () => {
  const t = informe({ ...base, descripciones }).doc_content;
  assert.match(t, /DESCRIPCIÓN MORFOLÓGICA\n-+\n- Engrosamiento de valvas mitrales\.\n- Texto {2}Dictado\n\n/);
  const orden = ['INDICES / CALCULADOS', 'DESCRIPCIÓN MORFOLÓGICA', 'ECOGRAFÍA PULMONAR', 'DIAGNOSTICO'].map((s) => t.indexOf(s));
  assert.ok(orden[0] > 0);
  assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
});

test('informe: sin descripción es idéntico al de la v89', () => {
  for (const d of [undefined, null, []]) assert.deepEqual(informe({ ...base, descripciones: d }), informe(base, v89));
});

test('informe: firma_index sigue en la línea de la firma', () => {
  const { doc_content: t, firma_index: i } = informe({ ...base, descripciones });
  assert.match(t.slice(i - 1), /^\t+Fecha: /);
});

test('guardado: normaliza y usa solo columnas de la tabla', () => {
  const [{ json }] = correr('Preparar descripciones', {
    'Insert Atención Cardiología': { id: 'at-1' },
    Webhook: { body: { descripciones: [
      { grupo: ' Válvulas ', subgrupo: 'Tricuspídea', opcion: ' Engrosamiento  de VÁLVULA ', orden: 0, sobra: 1 },
      { grupo: 'valvulas', subgrupo: '', opcion: 'dictado', orden: 1 }, { grupo: 'valvulas', opcion: '  ' }, null] } },
  });
  assert.deepEqual(json.filas, [
    { atencion_id: 'at-1', grupo: 'valvulas', subgrupo: 'tricuspidea', opcion: 'engrosamiento de válvula', orden: 0 },
    { atencion_id: 'at-1', grupo: 'valvulas', subgrupo: null, opcion: 'dictado', orden: 1 },
  ]);
  const { url, jsonBody } = nodo('Guardar Descripciones').parameters;
  assert.ok(url.endsWith('/rest/v1/descripciones'));
  assert.equal(jsonBody, '={{ JSON.stringify($json.filas) }}');
});

test('condiciones: corre solo con descripciones y atención guardada; alerta solo si falló', () => {
  const evaluar = (nombre, $json, salidas) => new Function('$', '$json', `return ${nodo(nombre).parameters.conditions.conditions[0].leftValue.slice(3, -2)}`)((n) => ({ item: { json: salidas[n] } }), $json);
  const trae = (d, atencion) => evaluar('IF - ¿Trae descripciones?', {}, { Webhook: { body: { descripciones: d } }, 'Insert Atención Cardiología': atencion });
  assert.equal(trae(descripciones, { id: 'a' }), true);
  for (const [d, at] of [[null, { id: 'a' }], [undefined, { id: 'a' }], [[], { id: 'a' }], [descripciones, { error: {} }]]) assert.equal(trae(d, at), false);
  assert.equal(evaluar('IF - ¿Persistieron descripciones?', { atencion_id: 'a' }, {}), true);
  assert.equal(evaluar('IF - ¿Persistieron descripciones?', { error: 'x' }, {}), false);
});

test('alerta: dice qué textos no se guardaron', () => {
  const [{ json }] = correr('Preparar alerta descripciones', { Webhook: { body: { ...base, descripciones } }, 'Insert Atención Cardiología': { id: 'at-1' }, 'Guardar Descripciones': { error: 'e1' } });
  assert.match(json.alerta_asunto, /descripción morfológica FALLÓ/);
  assert.match(json.alerta_cuerpo, /- Engrosamiento de valvas mitrales\./);
  assert.match(json.alerta_cuerpo, /e1/);
});

test('respecto de la v89 solo cambia el informe, 6 nodos nuevos y una conexión', () => {
  const nuevos = v90.nodes.filter((n) => !nodo(n.name, v89)).map((n) => n.name);
  assert.equal(nuevos.length, 6);
  assert.equal(new Set(v90.nodes.map((n) => n.id)).size, v90.nodes.length);
  for (const n of v89.nodes) if (n.name !== 'Preparar Datos para PDF') assert.deepEqual(nodo(n.name), n);
  const c = structuredClone(v90.connections);
  nuevos.forEach((n) => delete c[n]);
  assert.equal(c['Insert Atención Cardiología'].main[0].pop().node, 'IF - ¿Trae descripciones?');
  assert.deepEqual(c, v89.connections);
});
