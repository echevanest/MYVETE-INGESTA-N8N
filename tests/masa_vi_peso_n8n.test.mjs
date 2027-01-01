// Tests de la masa VI / peso en el informe (v91). Datos inventados.
// Corre con: node --test tests/masa_vi_peso_n8n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (v) => JSON.parse(readFileSync(new URL(`../n8n/workflow_B.${v}.json`, import.meta.url), 'utf8'));
const v90 = leer('v90');
const v91 = leer('v91');
const NODO = 'Preparar Datos para PDF';
const informe = (eco, w = v91) => {
  const body = { filiacion: { mascota: { nombre: 'PRUEBA', especie: 'felino', peso: 4 } }, profesional: { nombre: 'Ana' }, datos_ecocardiografia: eco };
  const $ = (n) => ({ item: { json: n === 'Webhook' ? { body } : {} } });
  return new Function('$', w.nodes.find((n) => n.name === NODO).parameters.jsCode)($)[0].json;
};

test('gato: la masa VI / peso sale entre los índices, con g/kg', () => {
  const { doc_content: t, firma_index: i } = informe({ dvid: 15, masa_vi: 9.144, masa_vi_peso: 2.286 });
  assert.match(t, /INDICES \/ CALCULADOS\n-+\nMasa VI: 9\.144 g\nMasa VI \/ Peso: 2\.286 g\/kg\n/);
  assert.match(t.slice(i - 1), /^\t+Fecha: /);
});

test('sin masa VI / peso, el informe es idéntico al de la v90', () => {
  for (const extra of [{}, { masa_vi_peso: null }]) {
    const eco = { dvid: 40, masa_vi: 116.681, masa_vi_indexada: 246.6, epr: 0.4, ...extra };
    assert.deepEqual(informe(eco), informe(eco, v90));
  }
});

test('respecto de la v90 solo cambia el nodo del informe', () => {
  assert.deepEqual(v91.connections, v90.connections);
  assert.deepEqual(v91.nodes.filter((n, i) => JSON.stringify(n) !== JSON.stringify(v90.nodes[i])).map((n) => n.name), [NODO]);
});
