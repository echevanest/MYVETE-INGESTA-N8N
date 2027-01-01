// Tests del trazado del EKG: detección en el panel (app.js) y agregado de las
// páginas al PDF en n8n ('Anexar trazado EKG'). Datos inventados.
// Corre con: node --test tests/ekg_trazado.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const bloque = (codigo, marca) => codigo.slice(codigo.indexOf(`// >>> ${marca}`), codigo.indexOf(`// <<< ${marca}`));
const app = leer('../interface/app.js');
const nodo = leer('../n8n/anexar_trazado.js');
const { ekgTipoDePagina, ekgEsHojaFoto, ekgCajaBiomedic, ekgPaginasAdjuntas } = new Function(
  `${bloque(app, 'PARSER-EKG-PURO')};return { ekgTipoDePagina, ekgEsHojaFoto, ekgCajaBiomedic, ekgPaginasAdjuntas }`,
)();
const anexar = new Function('Buffer', `${bloque(nodo, 'ANEXAR-PURO')};return anexarPaginasJpeg`)(Buffer);

const items = (...textos) => textos.map((str) => ({ str, transform: [1, 0, 0, 1, 0, 0] }));
const PIE = '50 mm/s; 10 mm/mV (N); Filtros: Paso-alto 0.50 Hz';

test('InPulse: reconoce trazado, VFC y página de texto', () => {
  assert.equal(ekgTipoDePagina(items('LOLA, F, Perro', 'aVL', 'D2', PIE, '2/4')), 'trazado');
  assert.equal(ekgTipoDePagina(items('Análisis de la VFC - LOLA, F', 'SDNN [ms]')), 'vfc');
  assert.equal(ekgTipoDePagina(items('Informe de Electrocardiograma', 'Duración de P', '30ms')), null);
  assert.equal(ekgTipoDePagina(items('aVL', 'D2')), null);
  assert.equal(ekgTipoDePagina([]), null);
});

test('InCardioDuo: la hoja es una foto grande casi sin texto', () => {
  const a4 = [595, 842];
  const pie = items('InPulse - Animal Health', '10 feb 2025');
  assert.equal(ekgEsHojaFoto(pie, [[40, 100, 515, 700]], a4), true);
  assert.equal(ekgEsHojaFoto(pie, [[40, 760, 120, 50]], a4), false); // solo el logo
  assert.equal(ekgEsHojaFoto(pie, [], a4), false);
  const informe = items(...Array.from({ length: 30 }, (_, i) => `Medida ${i}`));
  assert.equal(ekgEsHojaFoto(informe, [[0, 0, 595, 842]], a4), false); // página de texto
});

test('Biomedic: toma el recuadro con las derivaciones, no la página ni el encabezado', () => {
  const rotulos = [['aVL', 40, 412], ['II', 40, 254], ['V5', 40, 96]]
    .map(([str, x, y]) => ({ str, transform: [10, 0, 0, 10, x, y] }));
  const rectangulos = [[0, 0, 842, 595], [35, 430, 512, 51], [36, 57, 760, 366], [35, 56, 766, 368]];
  assert.deepEqual(ekgCajaBiomedic(rectangulos, rotulos, [842, 595]), { x: 32, y: 32, ancho: 772, alto: 395 });
  assert.equal(ekgCajaBiomedic([[0, 0, 842, 595]], rotulos, [842, 595]), null);
  assert.equal(ekgCajaBiomedic(rectangulos, [], [842, 595]), null);
});

test('orden y exclusiones: principal primero, VFC al final, sin quitadas ni pacientes sin confirmar', () => {
  const t = (id, extra) => ({ id, tipo: 'trazado', ...extra });
  const ids = (estudios) => ekgPaginasAdjuntas(estudios).map((p) => p.id).join();
  const uno = { principal: false, difiere: '', trazados: [t('v', { tipo: 'vfc' }), t('a'), t('b', { quitado: true })] };
  const dos = { principal: true, difiere: '', trazados: [t('c'), t('d')] };
  assert.equal(ids([uno, dos]), 'c,d,a,v');
  assert.equal(ids([uno, { ...dos, difiere: 'el nombre', confirmado: false }]), 'a,v');
  assert.equal(ids([uno, { ...dos, difiere: 'el nombre', confirmado: true }]), 'c,d,a,v');
  assert.equal(ids([]), '');
});

// PDF mínimo con la misma forma que exporta Google Docs (tabla xref clásica).
function pdfDePrueba() {
  const objetos = ['<</Type /Catalog /Pages 2 0 R>>', '<</Type /Pages /Count 1 /Kids [3 0 R]>>', '<</Type /Page /Parent 2 0 R /MediaBox [0 0 595 842]>>'];
  let s = '%PDF-1.4\n';
  const inicios = objetos.map((o, i) => { const pos = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return pos; });
  const xref = s.length;
  s += `xref\n0 4\n0000000000 65535 f \n${inicios.map((i) => `${String(i).padStart(10, '0')} 00000 n \n`).join('')}`;
  return Buffer.from(`${s}trailer\n<</Size 4 /Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`, 'latin1');
}
function jpegDePrueba(ancho, alto) {
  const b = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 0, 0, 0, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0, 0xff, 0xd9]);
  b.writeUInt16BE(alto, 7);
  b.writeUInt16BE(ancho, 9);
  return b.toString('base64');
}

test('anexar: original intacto, páginas al final en orden y con la hoja que corresponde', () => {
  const original = pdfDePrueba();
  const salida = anexar(original, [{ tipo: 'recuadro', jpeg: jpegDePrueba(2000, 1000) }, { tipo: 'trazado', jpeg: jpegDePrueba(1414, 2000) }]);
  assert.ok(salida.subarray(0, original.length).equals(original));
  const nuevo = salida.toString('latin1').slice(original.length);
  assert.match(nuevo, /\/Count 3 \/Kids \[3 0 R 6 0 R 9 0 R\]/);
  assert.deepEqual([...nuevo.matchAll(/\/MediaBox\[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [m[1], m[2]]), [['841.89', '595.28'], ['595.28', '841.89']]);
  // El recuadro de Biomedic va apaisado aunque el recorte fuera más alto que ancho.
  assert.match(anexar(original, [{ tipo: 'recuadro', jpeg: jpegDePrueba(1000, 1200) }]).toString('latin1'), /MediaBox\[0 0 841\.89 595\.28\]/);
  // Cada entrada de la tabla nueva apunta al objeto que dice.
  const texto = salida.toString('latin1');
  const xref = Number(texto.match(/startxref\s+(\d+)\s+%%EOF\s*$/)[1]);
  const entradas = [...texto.slice(xref).matchAll(/(\d+) 1\n(\d{10}) 00000 n /g)];
  assert.equal(entradas.length, 7);
  for (const [, n, pos] of entradas) assert.ok(texto.startsWith(`${n} 0 obj`, Number(pos)));
});

test('anexar: una imagen rota o un PDF inesperado dan error, no un PDF dañado', () => {
  const jpeg = jpegDePrueba(10, 20);
  assert.throws(() => anexar(pdfDePrueba(), [{ jpeg: jpeg.slice(0, 16) }]), /incompleta/);
  assert.throws(() => anexar(pdfDePrueba(), [{}]), /incompleta/);
  assert.throws(() => anexar(Buffer.from('no es un pdf'), [{ jpeg }]), /no termina/);
});

// El nodo completo, con un n8n simulado.
const correrNodo = async (trazados, binary = { data: { fileName: 'data.pdf' } }) => {
  const AsyncFunction = (async () => {}).constructor;
  const helpers = { getBinaryDataBuffer: async () => pdfDePrueba(), prepareBinaryData: async (buffer) => ({ buffer }) };
  const [salida] = await new AsyncFunction('$', '$input', 'Buffer', nodo).call(
    { helpers },
    () => ({ first: () => ({ json: { body: { trazados_ekg: trazados } } }) }),
    { first: () => ({ json: {}, binary }) },
    Buffer,
  );
  return salida;
};

test('nodo: si el trazado falla sale el PDF original, con el error para la alerta', async () => {
  const bien = await correrNodo([{ tipo: 'trazado', jpeg: jpegDePrueba(10, 20) }]);
  assert.equal(bien.json.trazado_paginas, 1);
  assert.ok(bien.binary.data.buffer.length > pdfDePrueba().length);
  const mal = await correrNodo([{ tipo: 'trazado', jpeg: 'AAAA' }]);
  assert.match(mal.json.trazado_error, /incompleta/);
  assert.equal(mal.binary.data.fileName, 'data.pdf');
  // Sin PDF exportado ya avisa la verificación final: no se duplica la alerta.
  assert.equal((await correrNodo([], {})).json.trazado_error, undefined);
});

test('v86: de la v84, solo cambia Preparar Datos para PDF', () => {
  const v84 = JSON.parse(leer('../n8n/workflow_B.v84.json'));
  const v86 = JSON.parse(leer('../n8n/workflow_B.v86.json'));
  const distintos = v84.nodes.filter((n) => JSON.stringify(v86.nodes.find((x) => x.id === n.id)) !== JSON.stringify(n));
  assert.deepEqual(distintos.map((n) => n.name), ['Preparar Datos para PDF']);
  assert.equal(v86.nodes.find((n) => n.name === 'Preparar Datos para PDF').parameters.jsCode, leer('../n8n/preparar_datos_pdf.v86.js'));
  assert.equal(v86.nodes.length, v84.nodes.length + 5);
});
