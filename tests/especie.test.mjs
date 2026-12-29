// Tests de la normalización de especie (app.js, bloque ESPECIE-PURO).
// Corre con: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const fuente = readFileSync(new URL('../interface/app.js', import.meta.url), 'utf8');
const recorte = (marca) => {
  const inicio = fuente.indexOf(`// >>> ${marca}`);
  const fin = fuente.indexOf(`// <<< ${marca}`);
  assert.ok(inicio !== -1 && fin > inicio, `marcadores ${marca} en app.js`);
  return fuente.slice(inicio, fin);
};
const contexto = vm.createContext({});
vm.runInContext(recorte('ESPECIE-PURO') + recorte('PARSER-EKG-PURO'), contexto);
const { normalizarEspecie, ekgEspecie, ekgAutocompletados } = contexto;

test('sinónimos de perro -> canino', () => {
  for (const v of ['canino', 'Canino', 'CANINA', 'perro', ' Perra ', 'DOG', '  dog\n', 'Canís', 'Perro.', 'Canis lupus familiaris']) {
    assert.equal(normalizarEspecie(v), 'canino', v);
  }
});

test('sinónimos de gato -> felino', () => {
  for (const v of ['felino', 'Felino', 'FELINA', 'gato', ' Gata ', 'CAT', 'Félino', 'Felis catus']) {
    assert.equal(normalizarEspecie(v), 'felino', v);
  }
});

test('vacía o desconocida -> null, nunca canino', () => {
  for (const v of ['', '   ', null, undefined, 'conejo', 'Ave', 'hurón', 'exótico', 'equino', 'Caprino', 'catita', 'constructor', 'perro/gato']) {
    assert.equal(normalizarEspecie(v), null, String(v));
  }
});

test('el EKG hereda la especie normalizada', () => {
  const defaults = (v) => {
    const { posicion, ritmo_base, velocidad_mm_s } = ekgAutocompletados({ formato: 'manual' }, { especie: normalizarEspecie(v), fcClinica: '' });
    return [posicion, ritmo_base, velocidad_mm_s];
  };
  assert.deepEqual(defaults('Perra'), ['Estación', 'Arritmia sinusal', 25]);
  assert.deepEqual(defaults('GATO'), ['Decúbito esternal', 'Taquicardia sinusal', 25]);
  assert.deepEqual(defaults('conejo'), [null, null, 25]);
});

test('el PDF de EKG usa la misma normalización y conserva lo desconocido', () => {
  assert.equal(ekgEspecie('Perro'), 'canino');
  assert.equal(ekgEspecie('Cat'), 'felino');
  assert.equal(ekgEspecie('Conejo'), 'Conejo');
  assert.equal(ekgEspecie(''), null);
});
