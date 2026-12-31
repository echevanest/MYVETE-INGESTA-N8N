// Tests de los anexos livianos (v89): PNG de 16 colores en el panel (app.js) y en los
// nodos de n8n que anexan EKG y presión. Datos inventados.
// Corre con: node --test tests/imagen_liviana.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const bloque = (codigo, marca) => codigo.slice(codigo.indexOf('// >>> ' + marca), codigo.indexOf('// <<< ' + marca));
const { reducirColores, cajaSinMargenes, armarPng, COLORES_DESVIO_MAX } = new Function(
  bloque(leer('../interface/app.js'), 'IMAGEN-LIVIANA-PURO') + ';return { reducirColores, cajaSinMargenes, armarPng, COLORES_DESVIO_MAX }',
)();
const v88 = JSON.parse(leer('../n8n/workflow_B.v88.json'));
const v89 = JSON.parse(leer('../n8n/workflow_B.v89.json'));
const codigo = (nombre, w = v89) => w.nodes.find((n) => n.name === nombre).parameters.jsCode;
const comprimir = async (bytes) => new Uint8Array(deflateSync(bytes));

// Dibujo de prueba: fondo blanco y rectángulos [x, y, ancho, alto, color].
const dibujar = (ancho, alto, ...rects) => {
  const rgba = new Uint8ClampedArray(ancho * alto * 4).fill(255);
  for (const [x0, y0, w, h, color] of rects) {
    for (let y = y0; y < y0 + h; y += 1) for (let x = x0; x < x0 + w; x += 1) rgba.set([color >> 16, (color >> 8) & 255, color & 255], (y * ancho + x) * 4);
  }
  return rgba;
};
const aPng = async (rgba, ancho, alto, colores) => Buffer.from(await armarPng(reducirColores(rgba, colores), ancho, alto, comprimir)).toString('base64');

function pdfDePrueba() {
  const objetos = ['<</Type /Catalog /Pages 2 0 R>>', '<</Type /Pages /Count 1 /Kids [3 0 R]>>', '<</Type /Page /Parent 2 0 R /MediaBox [0 0 595 842]>>'];
  let s = '%PDF-1.4\n';
  const inicios = objetos.map((o, i) => { const pos = s.length; s += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; return pos; });
  const xref = s.length;
  s += 'xref\n0 4\n0000000000 65535 f \n' + inicios.map((i) => String(i).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(s + 'trailer\n<</Size 4 /Root 1 0 R>>\nstartxref\n' + xref + '\n%%EOF\n', 'latin1');
}
function jpeg(ancho, alto) {
  const b = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 0, 0, 0, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0, 0xff, 0xd9]);
  b.writeUInt16BE(alto, 7);
  b.writeUInt16BE(ancho, 9);
  return b.toString('base64');
}
const correr = async (nombre, body, entradas = [{ json: {}, binary: { data: { fileName: 'i.pdf', buffer: pdfDePrueba() } } }], w = v89) => {
  const helpers = { getBinaryDataBuffer: async (i) => entradas[i].binary.data.buffer, prepareBinaryData: async (buffer) => ({ buffer }) };
  const AsyncFunction = (async () => {}).constructor;
  return (await new AsyncFunction('$', '$input', 'Buffer', codigo(nombre, w))
    .call({ helpers }, () => ({ first: () => ({ json: { body } }) }), { first: () => entradas[0], all: () => entradas }, Buffer))[0];
};
// Imágenes del PDF: { ancho, alto, paleta, bits, filas (índices), cm: [w, h, x, y] }.
const imagenes = (pdf) => {
  const s = pdf.toString('latin1');
  return [...s.matchAll(/\n(\d+) 0 obj\n<<\/Type\/XObject\/Subtype\/Image\/Width (\d+)\/Height (\d+)([^\n]*?)\/Length (\d+)>>\nstream\n/g)].map((m) => {
    const datos = pdf.subarray(m.index + m[0].length, m.index + m[0].length + Number(m[5]));
    assert.ok(s.startsWith('\nendstream', m.index + m[0].length + Number(m[5])));
    const dibujo = s.slice(s.indexOf('\n' + (Number(m[1]) + 1) + ' 0 obj')).match(/q ([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm/);
    return { ancho: Number(m[2]), alto: Number(m[3]), dic: m[4], datos, cm: dibujo.slice(1).map(Number) };
  });
};

test('16 colores: conserva cuadrícula, trazo, negro y azul; los índices se leen igual en el PDF', async () => {
  const colores = [0xd0d0d0, 0xe03040, 0x101010, 0x0000ff];
  const [ancho, alto] = [41, 20]; // ancho impar: el último píxel ocupa medio byte
  const rgba = dibujar(ancho, alto, [0, 2, 41, 1, colores[0]], [3, 5, 30, 2, colores[1]], [3, 9, 5, 3, colores[2]], [38, 12, 3, 4, colores[3]]);
  const r = reducirColores(rgba, 16);
  assert.equal(r.desvio, 0);
  assert.deepEqual([...r.paleta].sort((a, b) => a - b), [...colores, 0xffffff].sort((a, b) => a - b));
  const { json, binary } = await correr('Anexar presión', { bloques_presion: [{ tipo: 'presion', png: await aPng(rgba, ancho, alto, 16) }] });
  assert.equal(json.presion_paginas, 1);
  const [im] = imagenes(binary.data.buffer);
  assert.match(im.dic, /Predictor 15\/Colors 1\/BitsPerComponent 4\/Columns 41/);
  const paleta = im.dic.match(/Indexed\/DeviceRGB (\d+)<([0-9a-f]+)>/);
  assert.equal(paleta[2].length, (Number(paleta[1]) + 1) * 6);
  // Se deshace el filtro PNG y se compara píxel por píxel con el dibujo original.
  const plano = inflateSync(im.datos);
  const fila = 21;
  assert.equal(plano.length, (fila + 1) * alto);
  let previa = new Uint8Array(fila);
  for (let y = 0; y < alto; y += 1) {
    const tipo = plano[y * (fila + 1)];
    const actual = plano.subarray(y * (fila + 1) + 1, (y + 1) * (fila + 1)).map((v, i) => (tipo === 2 ? v + previa[i] : v));
    for (let x = 0; x < ancho; x += 1) {
      const indice = x & 1 ? actual[x >> 1] & 15 : actual[x >> 1] >> 4;
      const q = (y * ancho + x) * 4;
      assert.equal(parseInt(paleta[2].slice(indice * 6, indice * 6 + 6), 16), (rgba[q] << 16) | (rgba[q + 1] << 8) | rgba[q + 2]);
    }
    previa = actual;
  }
});

test('colores fuera de lo previsto: con 16 el desvío pasa el límite, con 256 no', () => {
  // 40 tonos bien distintos, usados por igual.
  const tonos = Array.from({ length: 40 }, (_, i) => [i * 5, 0, 5, 10, ((i % 5) * 60 << 16) | ((i % 4) * 80 << 8) | (Math.floor(i / 8) * 60)]);
  const rgba = dibujar(200, 10, ...tonos);
  assert.ok(reducirColores(rgba, 16).desvio > COLORES_DESVIO_MAX);
  assert.ok(reducirColores(rgba, 256).desvio <= COLORES_DESVIO_MAX);
  assert.equal(reducirColores(dibujar(10, 10), 16).desvio, 0); // hoja en blanco
});

test('márgenes recortados: el dibujo queda en el mismo lugar y a la misma escala que la hoja entera', async () => {
  const [W, H] = [1414, 2000];
  const caja = cajaSinMargenes(dibujar(W, H, [100, 200, 1200, 1700, 0xe03040]), W, H);
  assert.deepEqual(caja, [94, 194, 1212, 1712]);
  assert.deepEqual(cajaSinMargenes(dibujar(10, 10), 10, 10), [0, 0, 10, 10]);
  const [x, y, ancho, alto] = caja;
  const png = await aPng(dibujar(ancho, alto, [6, 6, 1200, 1700, 0xe03040]), ancho, alto, 16);
  for (const [tipo, hoja] of [['trazado', [W, H]], ['recuadro', [2000, 1912]]]) {
    const { json, binary } = await correr('Anexar trazado EKG', { trazados_ekg: [{ tipo, png, hoja, caja: [x, y] }, { tipo, jpeg: jpeg(...hoja) }] });
    assert.equal(json.trazado_paginas, 2);
    const [recorte, entera] = imagenes(binary.data.buffer);
    const escala = entera.cm[0] / hoja[0];
    const esperado = [ancho * escala, alto * escala, entera.cm[2] + x * escala, entera.cm[3] + (hoja[1] - y - alto) * escala];
    recorte.cm.forEach((v, i) => assert.ok(Math.abs(v - esperado[i]) < 0.03, tipo + ' ' + v + ' ' + esperado[i]));
  }
});

test('un PNG roto, sin paleta o con un recorte imposible da error, y sale el PDF original', async () => {
  const png = await aPng(dibujar(20, 20, [2, 2, 5, 5, 0]), 20, 20, 16);
  const rgb = Buffer.from(png, 'base64');
  rgb[25] = 2;
  for (const [pagina, motivo] of [
    [{ png: png.slice(0, 80) }, /incompleta o no es PNG/], [{ png: jpeg(10, 10) }, /incompleta o no es PNG/],
    [{ png: rgb.toString('base64') }, /paleta/], [{ png, hoja: [20, 20], caja: [5, 0] }, /recorte/], [{ png, hoja: ['a', 20] }, /recorte/],
  ]) {
    const { json, binary } = await correr('Anexar trazado EKG', { trazados_ekg: [{ tipo: 'trazado', ...pagina }] });
    assert.match(json.trazado_error, motivo);
    assert.equal(binary.data.fileName, 'i.pdf');
  }
});

test('la unión conserva las imágenes nuevas; con el formato anterior el PDF es idéntico al de la v88', async () => {
  const png = await aPng(dibujar(30, 40, [2, 2, 20, 20, 0xe03040]), 30, 40, 16);
  const cuerpo = { bloques_presion: [{ tipo: 'presion', png }], trazados_ekg: [{ tipo: 'trazado', png, hoja: [60, 80], caja: [10, 10] }], imagenes_eco: [{ tipo: 'eco', jpeg: jpeg(1000, 724) }] };
  const viejo = { bloques_presion: [{ tipo: 'presion', jpeg: jpeg(2000, 850) }], trazados_ekg: [{ tipo: 'recuadro', jpeg: jpeg(2000, 1048) }, { tipo: 'vfc', jpeg: jpeg(1414, 2000) }], imagenes_eco: cuerpo.imagenes_eco };
  const armar = async (body, w) => {
    const ramas = [];
    for (const n of ['Anexar presión', 'Anexar trazado EKG', 'Anexar imágenes eco']) ramas.push(await correr(n, body, undefined, w));
    return (await correr('Unir anexos', body, ramas, w)).binary.data.buffer;
  };
  const ims = imagenes(await armar(cuerpo, v89));
  assert.deepEqual(ims.map((i) => i.ancho), [30, 30, 1000]);
  assert.ok(inflateSync(ims[0].datos).equals(inflateSync(ims[1].datos)));
  assert.ok((await armar(viejo, v89)).equals(await armar(viejo, v88)));
});

test('v89: de la v88 solo cambian los nodos que anexan EKG y presión', () => {
  assert.equal(codigo('Anexar trazado EKG'), leer('../n8n/anexar_trazado.js'));
  assert.equal(codigo('Anexar presión'), leer('../n8n/anexar_presion.js'));
  const puro = (n) => bloque(codigo(n), 'ANEXAR-PURO');
  assert.equal(puro('Anexar presión'), puro('Anexar trazado EKG'));
  const distintos = v88.nodes.filter((n, i) => JSON.stringify(v89.nodes[i]) !== JSON.stringify(n)).map((n) => n.name);
  assert.deepEqual(distintos.sort(), ['Anexar presión', 'Anexar trazado EKG']);
  assert.equal(v89.nodes.length, v88.nodes.length);
  assert.deepEqual([v89.connections, v89.settings, v89.name], [v88.connections, v88.settings, v88.name]);
});
