// Tests del foco con el que arranca cada soplo (app.js, Sección 9).
// Corre con: node --test tests/soplos.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const app = readFileSync(new URL('../interface/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const desde = app.indexOf('const CATALOGO_SOPLO = {');
const c = vm.createContext({});
vm.runInContext(`${app.slice(desde, app.indexOf('// Auscultación cardíaca: selección múltiple', desde))}
this.focos = CATALOGO_SOPLO.foco.opciones; this.inicial = focoSoploInicial;`, c);

test('primer soplo: según la especie', () => {
  assert.equal(c.inicial([], 'felino'), 'Basal izquierdo');
  assert.equal(c.inicial([], 'canino'), 'Mitral');
});

test('siguiente soplo: pareja del anterior; Aórtico y Pulmonar no tienen', () => {
  const parejas = [['Mitral', 'Tricuspídeo'], ['Basal izquierdo', 'Basal derecho'], ['Esternal izquierdo', 'Esternal derecho']];
  for (const [a, b] of parejas) {
    assert.equal(c.inicial([a], 'canino'), b);
    assert.equal(c.inicial([b], 'felino'), a);
    assert.ok(c.focos.includes(a) && c.focos.includes(b));
  }
  for (const f of ['Aórtico', 'Pulmonar', '']) assert.equal(c.inicial([f], 'canino'), '');
});

test('no repite un foco ya usado en ningún renglón anterior', () => {
  assert.equal(c.inicial(['Mitral', 'Tricuspídeo'], 'canino'), '');
  assert.equal(c.inicial(['Mitral', 'Aórtico', 'Tricuspídeo'], 'canino'), '');
  assert.equal(c.inicial(['Mitral', 'Basal derecho'], 'canino'), 'Basal izquierdo');
});
