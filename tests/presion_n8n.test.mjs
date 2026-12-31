// Tests de presión arterial en n8n (v87, preparada): anexo, informe, guardado y
// conexiones. Datos inventados. Corre con: node --test tests/presion_n8n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const v86 = JSON.parse(leer('../n8n/workflow_B.v86.json'));
const v87 = JSON.parse(leer('../n8n/workflow_B.v87.json'));
const nodo = (nombre, w = v87) => w.nodes.find((n) => n.name === nombre);
const codigo = (nombre, w) => nodo(nombre, w).parameters.jsCode;
const PURO = /\/\/ >>> ANEXAR-PURO[\s\S]*\/\/ <<< ANEXAR-PURO/;

function pdfDePrueba() {
  const objetos = ['<</Type /Catalog /Pages 2 0 R>>', '<</Type /Pages /Count 1 /Kids [3 0 R]>>', '<</Type /Page /Parent 2 0 R /MediaBox [0 0 595 842]>>'];
  let s = '%PDF-1.4\n';
  const inicios = objetos.map((o, i) => { const pos = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return pos; });
  const xref = s.length;
  s += `xref\n0 4\n0000000000 65535 f \n${inicios.map((i) => `${String(i).padStart(10, '0')} 00000 n \n`).join('')}`;
  return Buffer.from(`${s}trailer\n<</Size 4 /Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`, 'latin1');
}
function jpeg(ancho, alto) {
  const b = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 0, 0, 0, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0, 0xff, 0xd9]);
  b.writeUInt16BE(alto, 7);
  b.writeUInt16BE(ancho, 9);
  return b.toString('base64');
}
const correr = async (nombre, body, entrada, otros = {}) => {
  const helpers = { getBinaryDataBuffer: async (i) => [entrada].flat()[i].binary.data.buffer, prepareBinaryData: async (buffer, fileName) => ({ buffer, fileName }) };
  const $ = (n) => {
    if (n === 'Webhook') return { first: () => ({ json: { body } }) };
    if (!(n in otros)) throw new Error(`${n} no se ejecutó`);
    return { first: () => [otros[n]].flat()[0], all: () => [otros[n]].flat() };
  };
  const AsyncFunction = (async () => {}).constructor;
  const [salida] = await new AsyncFunction('$', '$input', 'Buffer', codigo(nombre)).call({ helpers }, $, { first: () => [entrada].flat()[0], all: () => [entrada].flat() }, Buffer);
  return salida;
};
const exportado = () => ({ json: {}, binary: { data: { fileName: 'i.pdf', buffer: pdfDePrueba() } } });
// Anchos de las imágenes en el orden de las páginas del PDF.
const anchos = (pdf) => {
  const s = pdf.toString('latin1');
  const ultimo = (n) => s.slice(s.lastIndexOf(`\n${n} 0 obj`)).split('endobj')[0];
  return ultimo(2).match(/\/Kids\s*\[([^\]]*)\]/)[1].match(/\d+(?= 0 R)/g).slice(1)
    .map((h) => Number(ultimo(ultimo(h).match(/\/Im0 (\d+)/)[1]).match(/\/Width (\d+)/)[1]));
};

// Recorre las conexiones reales de la v87 desde el PDF exportado hasta la unión.
// `caidos`: nodos con error de código (n8n usa la salida de error). `cortados`: sin
// tiempo o memoria (n8n deja pasar la entrada por la salida normal). Devuelve el PDF que sigue y las alertas.
const recorrer = async (body, { caidos = [], cortados = [], pdf = exportado() } = {}) => {
  const hechos = { 'Exportar PDF (autenticado)': pdf };
  const juntas = [];
  const corridos = [];
  const seguir = async (nombre, salida, item) => {
    for (const d of (v87.connections[nombre].main[salida] || [])) await visitar(d.node, d.index, item);
  };
  const visitar = async (nombre, entrada, item) => {
    if (nombre === 'Juntar ramas de anexos') {
      assert.equal(juntas[entrada], undefined, 'cada rama entrega una sola vez');
      juntas[entrada] = item;
      return;
    }
    corridos.push(nombre);
    if (/^IF/.test(nombre)) {
      const { leftValue } = nodo(nombre).parameters.conditions.conditions[0];
      const si = new Function('$', '$json', `return ${leftValue.replace(/^=\{\{|\}\}$/g, '')}`)(() => ({ first: () => ({ json: { body } }) }), item.json);
      await seguir(nombre, si ? 0 : 1, item);
    } else if (nodo(nombre).type.endsWith('.code')) {
      if (caidos.includes(nombre)) await seguir(nombre, 1, { json: { error: { message: 'memoria' } } });
      else if (cortados.includes(nombre)) await seguir(nombre, 0, item);
      else { hechos[nombre] = await correr(nombre, body, item, hechos); await seguir(nombre, 0, hechos[nombre]); }
    }
  };
  await seguir('Exportar PDF (autenticado)', 0, pdf);
  assert.equal(juntas.filter(Boolean).length, 2, 'las dos ramas entregan siempre');
  let unido = juntas; // si se corta, n8n deja pasar los dos PDFs
  if (caidos.includes('Unir anexos')) unido = { json: { error: { message: 'memoria' } } };
  else if (!cortados.includes('Unir anexos')) unido = await correr('Unir anexos', body, juntas, hechos);
  const final = await correr('Cerrar anexos', body, unido, { ...hechos, 'Juntar ramas de anexos': juntas });
  if (final.json.union_error) corridos.push('Alertar fallo unión de anexos');
  return { ...final, pdf: final.binary?.data.buffer, juntas, alertas: corridos.filter((n) => n.startsWith('Alertar')) };
};
const P = [{ tipo: 'presion', jpeg: jpeg(2000, 850) }];
const E = [{ tipo: 'trazado', jpeg: jpeg(1414, 2000) }, { tipo: 'vfc', jpeg: jpeg(1000, 1500) }];
const MAL = [{ tipo: 'x', jpeg: 'AAAA' }];

test('presión y EKG juntos: primero la presión y después el EKG', async () => {
  const r = await recorrer({ bloques_presion: P, trazados_ekg: E });
  assert.deepEqual(anchos(r.pdf), [2000, 1414, 1000]);
  assert.deepEqual(r.alertas, []);
  assert.deepEqual(r.json, { presion_paginas: 1, trazado_paginas: 2, union_ok: true });
  assert.match(r.pdf.toString('latin1'), /\/Count 4/);
});

test('un solo anexo: sale tal cual lo armó su rama; ninguno: el PDF original', async () => {
  const soloEkg = await recorrer({ bloques_presion: null, trazados_ekg: E });
  assert.deepEqual(anchos(soloEkg.pdf), [1414, 1000]);
  const v86solo = await new (async () => {}).constructor('$', '$input', 'Buffer', codigo('Anexar trazado EKG', v86)).call(
    { helpers: { getBinaryDataBuffer: async () => pdfDePrueba(), prepareBinaryData: async (buffer) => ({ buffer }) } },
    () => ({ first: () => ({ json: { body: { trazados_ekg: E } } }) }), { first: exportado }, Buffer,
  );
  assert.ok(soloEkg.pdf.equals(v86solo[0].binary.data.buffer), 'EKG solo: idéntico a la v86, byte a byte');
  assert.deepEqual(anchos((await recorrer({ bloques_presion: P })).pdf), [2000]);
  assert.ok((await recorrer({})).pdf.equals(pdfDePrueba()));
});

test('si falla una rama, el anexo de la otra se conserva y sale solo su alerta', async () => {
  const casos = [
    [{ bloques_presion: MAL, trazados_ekg: E }, {}, [1414, 1000], 'Alertar fallo anexo presión'],
    [{ bloques_presion: P, trazados_ekg: E }, { caidos: ['Anexar presión'] }, [1414, 1000], 'Alertar fallo anexo presión'],
    [{ bloques_presion: P, trazados_ekg: MAL }, {}, [2000], 'Alertar fallo trazado'],
    [{ bloques_presion: P, trazados_ekg: E }, { caidos: ['Anexar trazado EKG'] }, [2000], 'Alertar fallo trazado'],
    [{ bloques_presion: P, trazados_ekg: E }, { cortados: ['Anexar presión'] }, [1414, 1000], 'Alertar fallo unión de anexos'],
    [{ bloques_presion: P, trazados_ekg: E }, { cortados: ['Anexar trazado EKG'] }, [2000], 'Alertar fallo unión de anexos'],
  ];
  for (const [body, opciones, esperado, alerta] of casos) {
    const r = await recorrer(body, opciones);
    assert.deepEqual(anchos(r.pdf), esperado);
    assert.deepEqual(r.alertas, [alerta]);
  }
});

test('si fallan las dos, el informe sale sin anexos y con las dos alertas', async () => {
  for (const [body, opciones] of [[{ bloques_presion: MAL, trazados_ekg: MAL }, {}], [{ bloques_presion: P, trazados_ekg: E }, { caidos: ['Anexar presión', 'Anexar trazado EKG'] }]]) {
    const r = await recorrer(body, opciones);
    assert.ok(r.pdf.equals(pdfDePrueba()));
    assert.deepEqual(r.alertas.sort(), ['Alertar fallo anexo presión', 'Alertar fallo trazado']);
  }
});

test('si falla la unión, sale UN PDF, con el anexo que haya, y la alerta', async () => {
  const body = { bloques_presion: P, trazados_ekg: E };
  for (const modo of ['caidos', 'cortados']) {
    const caida = await recorrer(body, { [modo]: ['Unir anexos'] });
    assert.deepEqual(anchos(caida.pdf), [2000]);
    assert.deepEqual(caida.alertas, ['Alertar fallo unión de anexos']);
    assert.deepEqual(anchos((await recorrer({ trazados_ekg: E }, { [modo]: ['Unir anexos'] })).pdf), [1414, 1000]);
    assert.ok((await recorrer({}, { [modo]: ['Unir anexos'] })).pdf.equals(pdfDePrueba()));
  }
  const { juntas } = await recorrer(body);
  const otro = Buffer.from(juntas[1].binary.data.buffer);
  otro[5] = 0x39;
  juntas[1] = { ...juntas[1], binary: { data: { buffer: otro } } };
  const r = await correr('Unir anexos', body, juntas);
  assert.match(r.json.union_error, /mismo PDF/);
  assert.ok(anchos(r.binary.data.buffer).length > 0);
  // Sin PDF exportado no hay unión ni alerta de más: avisa la verificación final.
  const sinPdf = await recorrer(body, { pdf: { json: { error: 'x' } } });
  assert.equal(sinPdf.binary, undefined);
  assert.equal(sinPdf.json.union_error, undefined);
});

test('PDF unido: el original queda intacto y cada entrada de la tabla apunta a su objeto', async () => {
  const { pdf } = await recorrer({ bloques_presion: P, trazados_ekg: E });
  assert.ok(pdf.subarray(0, pdfDePrueba().length).equals(pdfDePrueba()));
  const s = pdf.toString('latin1');
  const xref = Number(s.match(/startxref\s+(\d+)\s+%%EOF\s*$/)[1]);
  const entradas = [...s.slice(xref).matchAll(/(\d+) 1\n(\d{10}) 00000 n /g)].map(([, n, pos]) => [Number(n), Number(pos)]);
  assert.deepEqual(entradas.map(([n]) => n), [2, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  entradas.forEach(([n, pos]) => assert.ok(s.startsWith(`${n} 0 obj`, pos)));
  assert.match(s.slice(xref), /\/Size 13/);
});

const informe = (body, w = v87) => new Function('$', codigo('Preparar Datos para PDF', w))((n) => ({
  item: { json: n === 'Webhook' ? { body } : {} },
}))[0].json;
const base = { profesional: { nombre: 'Ana' }, filiacion: { mascota: { nombre: 'Zulmita' } }, examen_clinico: { diagnostico: 'x', fc_numero: 100 } };
const fila = { pas_media: 200, pam_media: 183, pad_media: null, pas_desvio: 77, pam_desvio: 88, pad_desvio: 99, comentarios: 'COMENTARIO-X', conclusions: 'CONCLUSION-X' };

test('informe: medias solo en Constantes; sin sección propia, desvíos ni textos del PDF', () => {
  const t = informe({ ...base, datos_presion: fila }).doc_content;
  assert.match(t, /CONSTANTES FISIOLOGICAS\n-+\nFC: 100 lpm\nPAS\/PAM\/PAD: 200\/183\/- mmHg\n/);
  assert.equal(t.match(/PAS|200/g).length, 2);
  assert.doesNotMatch(t, /presi[óo]n arterial|COMENTARIO-X|CONCLUSION-X|\b(?:77|88|99)\b/i);
});

test('informe: sin presión cargada no sale; el examen clínico ya no es fuente', () => {
  const sin = { ...base, datos_presion: null };
  assert.doesNotMatch(informe(sin).doc_content, /PAS/);
  assert.doesNotMatch(informe({ ...sin, examen_clinico: { ...base.examen_clinico, pas: 145 } }).doc_content, /PAS/);
  // Mismos valores, mismo informe que la v86.
  const viejo = { ...base, examen_clinico: { ...base.examen_clinico, pas: 200, pam: 183, pad: null } };
  assert.deepEqual(informe({ ...base, datos_presion: fila }), informe(viejo, v86));
});

const cuerpo = (nombre, body, id = 'at-1') => {
  const expresion = nodo(nombre).parameters.jsonBody.replace(/^=\{\{|\}\}$/g, '');
  const datos = { Webhook: { body }, 'Insert Atención Cardiología': { id }, 'Upsert Mascota': { id: 'm' }, 'Upsert Tutor': {}, 'IA - Estructurar Anamnesis': {} };
  return JSON.parse(new Function('$', `return ${expresion}`)((n) => ({ item: { json: datos[n] } })));
};

test('guardado: una fila por atención, entera, y solo con las columnas de la tabla', () => {
  const { url, headerParameters } = nodo('Guardar Datos Presión').parameters;
  assert.match(url, /\/datos_presion\?on_conflict=atencion_id$/);
  assert.ok(headerParameters.parameters.some((h) => h.value.includes('resolution=merge-duplicates')));
  const body = { profesional_id: 'pr-1', datos_presion: { ...fila, comentarios: undefined, fecha_estudio: 'x', ref: 'y' }, bloques_presion: [{ jpeg: 'IMG' }] };
  const enviado = cuerpo('Guardar Datos Presión', body);
  assert.deepEqual(enviado, { ...fila, comentarios: null, atencion_id: 'at-1', profesional_id: 'pr-1' });
  const tabla = (sql) => sql.match(/CREATE TABLE public\.datos_presion \(([\s\S]*?)\n\);/)[1];
  const columnas = [...tabla(leer('../supabase/migrations/20261230_datos_presion.sql')).matchAll(/^ {2}([a-z_]+) /gm)].map((m) => m[1]);
  assert.deepEqual(columnas.sort(), [...Object.keys(enviado), 'id', 'creado_en', 'actualizado_en'].sort());
});

test('atenciones_cardiologia deja de recibir PAS/PAM/PAD y nada más cambia', () => {
  const body = { ...base, profesional_id: 'pr-1', datos_presion: fila, examen_clinico: { ...base.examen_clinico, pas: 1, pam: 2, pad: 3 } };
  const enviado = cuerpo('Insert Atención Cardiología', body);
  for (const c of ['pas', 'pam', 'pad']) assert.ok(!(c in enviado));
  assert.equal(enviado.fc_numero, 100);
  assert.equal(nodo('Insert Atención Cardiología').parameters.jsonBody,
    nodo('Insert Atención Cardiología', v86).parameters.jsonBody.replace('pas: ec.pas ?? null, pam: ec.pam ?? null, pad: ec.pad ?? null, ', ''));
});

test('v87 lleva el código de los archivos y ningún nodo de EKG cambió respecto de la v86', () => {
  // 'Anexar presión' y 'Anexar trazado EKG' cambian en la v89: tests/imagen_liviana.test.mjs.
  assert.equal(codigo('Unir anexos'), leer('../n8n/unir_anexos.js'));
  // 'Cerrar anexos' sigue cambiando con cada anexo nuevo: tests/eco_imagenes.test.mjs.
  assert.equal(codigo('Preparar Datos para PDF'), leer('../n8n/preparar_datos_pdf.v87.js'));
  assert.equal(codigo('Preparar alerta presión'), leer('../n8n/alerta_presion.js'));
  assert.equal(codigo('Anexar presión').match(PURO)[0], codigo('Anexar trazado EKG').match(PURO)[0]);
  const distintos = v86.nodes.filter((n) => JSON.stringify(nodo(n.name)) !== JSON.stringify(n)).map((n) => n.name);
  assert.deepEqual(distintos.sort(), ['Insert Atención Cardiología', 'Preparar Datos para PDF']);
  assert.equal(v87.nodes.length, v86.nodes.length + 15);
  assert.equal(new Set(v87.nodes.map((n) => n.id)).size, v87.nodes.length);
});

test('conexiones: ramas independientes desde el PDF exportado y unión antes de Drive y del mail', () => {
  const nombres = new Set(v87.nodes.map((n) => n.name));
  for (const [n, c] of Object.entries(v87.connections)) {
    assert.ok(nombres.has(n));
    c.main.flat().forEach((d) => assert.ok(nombres.has(d.node), d.node));
  }
  const destinos = (n) => v87.connections[n].main.map((s) => s.map((c) => c.node));
  assert.deepEqual(destinos('Exportar PDF (autenticado)'), [['IF - ¿Trae bloque de presión?', 'IF - ¿Trae trazado?']]);
  // Ningún camino de una rama pasa por la otra.
  const alcanza = (desde, vistos = new Set()) => {
    for (const d of (v87.connections[desde]?.main || []).flat()) {
      if (d.node !== 'Juntar ramas de anexos' && !vistos.has(d.node)) { vistos.add(d.node); alcanza(d.node, vistos); }
    }
    return vistos;
  };
  const presion = alcanza('IF - ¿Trae bloque de presión?');
  assert.ok([...alcanza('IF - ¿Trae trazado?')].every((n) => !presion.has(n)));
  // Drive y el mail solo reciben el PDF ya unido.
  for (const final of ['Guardar PDF en Drive (subir)', 'IF - ¿Tutor con email?']) {
    const origen = Object.keys(v87.connections).filter((n) => v87.connections[n].main.flat().some((d) => d.node === final));
    assert.deepEqual(origen, ['Cerrar anexos']);
  }
  const cambiadas = Object.keys(v86.connections).filter((n) => JSON.stringify(v86.connections[n]) !== JSON.stringify(v87.connections[n]));
  assert.deepEqual(cambiadas.sort(), ['Anexar trazado EKG', 'Exportar PDF (autenticado)', 'IF - ¿Trae trazado?', 'Insert Atención Cardiología', 'Recuperar PDF sin trazado']);
});
