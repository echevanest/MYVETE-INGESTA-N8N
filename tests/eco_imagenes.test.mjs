// Tests de las imágenes de ecocardiografía: selección en el panel (app.js Sección
// 8.a) y rama de n8n (v88). Datos inventados. Corre con: node --test tests/eco_imagenes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const app = leer('../interface/app.js');
const entre = (desde, hasta) => {
  const i = app.indexOf(desde);
  const f = app.indexOf(hasta, i);
  assert.ok(i !== -1 && f > i, `${desde} en app.js`);
  return app.slice(i, f);
};
const funcion = (nombre) => `${entre(`function ${nombre}(`, '\n}\n')}\n}\n`;

// --- Panel ---
const c = vm.createContext({ console });
vm.runInContext([
  entre('// >>> ESPECIE-PURO', '// <<< ESPECIE-PURO'), entre('// >>> PARSER-EKG-PURO', '// <<< PARSER-EKG-PURO'),
  entre('// >>> ECO-IMAGENES-PURO', '// <<< ECO-IMAGENES-PURO'),
].join('\n'), c);
const seleccionar = (lista) => {
  c.lista = lista;
  const { unicas, exactas } = vm.runInContext('ecoSeleccionar(lista)', c);
  return { exactas, unicas: [...unicas].map((u) => [u.id, u.incluida, u.repetidaDe === null ? null : unicas[u.repetidaDe].id]) };
};

// Captura inventada de 800x600: rótulo fijo a la izquierda, dibujo propio según
// `semilla` y, si se pide, un cuadro de medidas que tapa parte del dibujo.
const [ANCHO, ALTO] = [800, 600];
function captura(id, semilla, { medidas = false, retoque = false } = {}) {
  const gris = new Uint8Array(ANCHO * ALTO);
  const azar = (n) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
  for (let y = 0; y < ALTO; y += 1) {
    for (let x = 0; x < ANCHO; x += 1) {
      const celda = Math.floor(x / 8) + Math.floor(y / 8) * 100;
      let v = 0;
      if (x < 120) v = azar(celda) > 0.5 ? 200 : 0; // rótulos del equipo
      else if (y > 200) v = azar(celda + semilla * 7919) * 160; // dibujo
      if (medidas && x >= 200 && x < 440 && y >= 80 && y < 440) v = (x + y) % 3 ? 0 : 255;
      if (retoque && x > 700 && x < 712 && y > 20 && y < 32) v = 255;
      gris[y * ANCHO + x] = v;
    }
  }
  return { id, ancho: ANCHO, alto: ALTO, gris, huella: `${semilla}-${medidas}-${retoque}` };
}

test('estudio con copias y capturas repetidas: sin copias exactas y, de cada captura, la que tiene medidas', () => {
  const lista = [
    captura('p2-1', 1), captura('p2-2', 2), captura('p2-3', 3), captura('p2-4', 4),
    captura('p2-5', 5, { medidas: true }), captura('p2-6', 3, { medidas: true }), captura('p3-1', 2, { medidas: true }),
    ...[2, 3, 4, 5, 6].map((n) => captura(`p3-${n}`, 5, { medidas: true, retoque: true })),
  ];
  assert.deepEqual(seleccionar(lista), {
    exactas: 4,
    unicas: [
      ['p2-1', true, null], ['p2-2', false, 'p3-1'], ['p2-3', false, 'p2-6'], ['p2-4', true, null],
      ['p2-5', true, null], ['p2-6', true, null], ['p3-1', true, null], ['p3-2', false, 'p2-5'],
    ],
  });
});

test('capturas distintas del mismo equipo no se agrupan, y sin imágenes no falla', () => {
  assert.ok(seleccionar([1, 2, 3, 4, 5].map((n) => captura(n, n))).unicas.every(([, incluida]) => incluida));
  assert.ok(seleccionar([1, 2].map((n) => captura(n, n))).unicas.every(([, incluida]) => incluida));
  assert.deepEqual(seleccionar([]), { exactas: 0, unicas: [] });
  // Distinto tamaño: nunca son la misma captura.
  const chica = { id: 'x', ancho: 400, alto: 300, gris: new Uint8Array(120000), huella: 'x' };
  assert.equal(seleccionar([captura('a', 1), chica]).unicas.length, 2);
});

test('logos, íconos y bandas del membrete no son capturas', () => {
  const es = (ancho, alto, anchoPt) => { c.im = { ancho, alto, anchoPt }; return vm.runInContext('ecoEsCaptura(im)', c); };
  for (const si of [[800, 600, 238], [1200, 900, 227], [1200, 900, 218], [1270, 920, 236]]) assert.ok(es(...si));
  for (const no of [[400, 400, 67], [400, 400, 300], [2481, 140, 595], [794, 439, 95], [139, 90, 139]]) assert.ok(!es(...no));
});

test('paciente del PDF en los tres equipos', () => {
  const paciente = (...renglones) => {
    c.paginas = [renglones.map((str, i) => ({ str, width: 300, transform: [1, 0, 0, 1, 40, 800 - i * 20] }))];
    return { ...vm.runInContext('ecoPacientePdf(paginas)', c) };
  };
  assert.deepEqual(paciente('Nomb: prueba,zulmita Animal: Canine', 'ID: 2026-1 Nº: Sexo: Descon'), { pdf_nombre: 'prueba,zulmita', pdf_especie: 'canino', pdf_tutor: null });
  assert.equal(paciente('Nombre : ZULMITA PRUEBA ID Paciente : 123').pdf_nombre, 'ZULMITA PRUEBA');
  assert.equal(paciente('ID paciente : ZULMITA Sexo : Desconoc.').pdf_nombre, 'ZULMITA');
  assert.equal(paciente('ID paciente : 2026-55 Sexo : Desconoc.').pdf_nombre, null);
  assert.deepEqual(paciente('Medidas'), { pdf_nombre: null, pdf_especie: null, pdf_tutor: null });
});

test('envío: solo las elegidas, en orden; el límite suma eco, presión y EKG', () => {
  const p = vm.createContext({});
  const correr = (codigo) => vm.runInContext(codigo, p);
  correr(`const TRAZADO_MAX_MB = 12; const megasTrazado = (t) => t.reduce((n, x) => n + x.jpeg.length, 0) / 1048576;
    let ecoPdf = null; let ecoLeyendo = false; let presion = null; let ekg = null;
    function leerBloquesPresion() { return presion; } function leerTrazadosEKG() { return ekg; }
    ${funcion('leerImagenesElegidasEco')} ${funcion('pendienteEco')} const mb = (n) => ({ jpeg: 'x'.repeat(n * 1048576) });`);
  assert.equal(correr('leerImagenesElegidasEco()'), null);
  assert.equal(correr('pendienteEco()'), null);
  correr("ecoPdf = { unicas: [{ jpeg: 'A', incluida: true }, { jpeg: 'B', incluida: false }, { jpeg: 'C', incluida: true }] }");
  assert.equal(JSON.stringify(correr('leerImagenesElegidasEco()')), '[{"tipo":"eco","jpeg":"A"},{"tipo":"eco","jpeg":"C"}]');
  correr('ecoPdf = { unicas: [{ ...mb(5), incluida: true }] }; presion = [mb(2)]; ekg = [mb(4)]');
  assert.equal(correr('pendienteEco()'), null);
  correr('ekg = [mb(6)]');
  assert.match(correr('pendienteEco()'), /demasiado pesados/);
  correr('ecoPdf.unicas[0].incluida = false');
  assert.equal(correr('pendienteEco()'), null);
  correr('ecoLeyendo = true');
  assert.match(correr('pendienteEco()'), /Todavía se está leyendo/);
});

// --- n8n ---
const v87 = JSON.parse(leer('../n8n/workflow_B.v87.json'));
const v88 = JSON.parse(leer('../n8n/workflow_B.v88.json'));
const nodo = (nombre, w = v88) => w.nodes.find((n) => n.name === nombre);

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
const correrNodo = async (nombre, body, entrada, otros, w) => {
  const helpers = { getBinaryDataBuffer: async (i) => [entrada].flat()[i].binary.data.buffer, prepareBinaryData: async (buffer, fileName) => ({ buffer, fileName }) };
  const $ = (n) => {
    if (n === 'Webhook') return { first: () => ({ json: { body } }) };
    if (!(n in otros)) throw new Error(`${n} no se ejecutó`);
    return { first: () => [otros[n]].flat()[0], all: () => [otros[n]].flat() };
  };
  const AsyncFunction = (async () => {}).constructor;
  return (await new AsyncFunction('$', '$input', 'Buffer', nodo(nombre, w).parameters.jsCode)
    .call({ helpers }, $, { first: () => [entrada].flat()[0], all: () => [entrada].flat() }, Buffer))[0];
};
// Hojas agregadas: una lista por hoja, con [ancho en píxeles, x, y, ancho, alto] de cada imagen.
const hojas = (pdf) => {
  const s = pdf.toString('latin1');
  const xref = Number(s.match(/startxref\s+(\d+)\s+%%EOF\s*$/)[1]);
  for (const [, n, pos] of s.slice(xref).matchAll(/(\d+) 1\n(\d{10}) 00000 n /g)) assert.ok(s.startsWith(`${n} 0 obj`, Number(pos)));
  const ultimo = (n) => s.slice(s.lastIndexOf(`\n${n} 0 obj`)).split('endobj')[0];
  const kids = ultimo(2).match(/\/Kids\s*\[([^\]]*)\]/)[1].match(/\d+(?= 0 R)/g);
  assert.equal(Number(ultimo(2).match(/\/Count (\d+)/)[1]), kids.length);
  return kids.slice(1).map((h) => {
    const dibujo = ultimo(ultimo(h).match(/\/Contents (\d+)/)[1]);
    return [...ultimo(h).matchAll(/\/Im(\d+) (\d+) 0 R/g)].map(([, k, n]) => {
      const [w, alto, x, y] = dibujo.match(new RegExp(`q ([\\d.]+) 0 0 ([\\d.]+) ([\\d.]+) ([\\d.]+) cm /Im${k} Do`)).slice(1).map(Number);
      return [Number(ultimo(n).match(/\/Width (\d+)/)[1]), x, y, w, alto];
    });
  });
};
const anchos = (pdf) => hojas(pdf).map((h) => h.map(([a]) => a));

// Recorre las conexiones reales desde el PDF exportado hasta 'Cerrar anexos'.
const recorrer = async (body, { caidos = [], cortados = [], w = v88 } = {}) => {
  const pdf = { json: {}, binary: { data: { fileName: 'i.pdf', buffer: pdfDePrueba() } } };
  const hechos = { 'Exportar PDF (autenticado)': pdf };
  const juntas = [];
  const alertas = [];
  const seguir = async (nombre, salida, item) => { for (const d of (w.connections[nombre].main[salida] || [])) await visitar(d.node, d.index, item); };
  const visitar = async (nombre, entrada, item) => {
    if (nombre === 'Juntar ramas de anexos') {
      assert.equal(juntas[entrada], undefined, 'cada rama entrega una sola vez');
      juntas[entrada] = item;
    } else if (/^IF/.test(nombre)) {
      const { leftValue } = nodo(nombre, w).parameters.conditions.conditions[0];
      const si = new Function('$', '$json', `return ${leftValue.replace(/^=\{\{|\}\}$/g, '')}`)(() => ({ first: () => ({ json: { body } }) }), item.json);
      await seguir(nombre, si ? 0 : 1, item);
    } else if (nombre.startsWith('Alertar')) alertas.push(nombre);
    else if (caidos.includes(nombre)) await seguir(nombre, 1, { json: { error: { message: 'memoria' } } });
    else if (cortados.includes(nombre)) await seguir(nombre, 0, item);
    else { hechos[nombre] = await correrNodo(nombre, body, item, hechos, w); await seguir(nombre, 0, hechos[nombre]); }
  };
  await seguir('Exportar PDF (autenticado)', 0, pdf);
  assert.equal(juntas.filter(Boolean).length, nodo('Juntar ramas de anexos', w).parameters.numberInputs, 'todas las ramas entregan');
  const unido = cortados.includes('Unir anexos') ? juntas : await correrNodo('Unir anexos', body, juntas, hechos, w);
  const final = await correrNodo('Cerrar anexos', body, unido, { ...hechos, 'Juntar ramas de anexos': juntas }, w);
  if (final.json.union_error) alertas.push('Alertar fallo unión de anexos');
  return { json: final.json, pdf: final.binary.data.buffer, alertas };
};
const P = [{ tipo: 'presion', jpeg: jpeg(2000, 850) }];
const E = [{ tipo: 'trazado', jpeg: jpeg(1414, 2000) }];
const eco = (n) => Array.from({ length: n }, (_, i) => ({ tipo: 'eco', jpeg: jpeg(801 + i, 600) }));
const MAL = [{ tipo: 'eco', jpeg: 'AAAA' }];

test('orden de los anexos: presión, EKG y eco', async () => {
  const r = await recorrer({ bloques_presion: P, trazados_ekg: E, imagenes_eco: eco(5) });
  assert.deepEqual(anchos(r.pdf), [[2000], [1414], [801, 802, 803, 804, 805]]);
  assert.deepEqual(r.alertas, []);
  assert.deepEqual(r.json, { presion_paginas: 1, trazado_paginas: 1, eco_paginas: 5, union_ok: true });
  assert.ok(r.pdf.subarray(0, pdfDePrueba().length).equals(pdfDePrueba()));
});

test('grilla: 2 columnas, 6 por hoja, sin deformar ni encimar ni salirse', async () => {
  const { pdf } = await recorrer({ imagenes_eco: eco(14) });
  assert.deepEqual(hojas(pdf).map((h) => h.length), [6, 6, 2]);
  assert.deepEqual(anchos(pdf).flat(), eco(14).map((_, i) => 801 + i));
  for (const hoja of hojas(pdf)) {
    hoja.forEach(([ancho, x, y, w, h], i) => {
      assert.ok(Math.abs(w / h - ancho / 600) < 0.01);
      assert.ok(x >= 27.9 && x + w <= 567.4 && y >= 27.9 && y + h <= 814);
      assert.ok(i % 2 ? x > 300 : x + w < 297);
      if (i >= 2) assert.ok(y + h < hoja[i - 2][2]);
    });
  }
  const mezcla = [[1200, 900], [1270, 920], [600, 1400]].map(([a, b]) => ({ tipo: 'eco', jpeg: jpeg(a, b) }));
  assert.deepEqual(anchos((await recorrer({ imagenes_eco: mezcla })).pdf).flat(), [1200, 1270, 600]);
});

test('si falla eco se conservan presión y EKG, y al revés, siempre con su alerta', async () => {
  const body = { bloques_presion: P, trazados_ekg: E, imagenes_eco: eco(2) };
  const casos = [
    [{ ...body, imagenes_eco: MAL }, {}, [[2000], [1414]], 'Alertar fallo anexo eco'],
    [body, { caidos: ['Anexar imágenes eco'] }, [[2000], [1414]], 'Alertar fallo anexo eco'],
    [body, { cortados: ['Anexar imágenes eco'] }, [[2000], [1414]], 'Alertar fallo unión de anexos'],
    [{ ...body, bloques_presion: MAL }, {}, [[1414], [801, 802]], 'Alertar fallo anexo presión'],
    [body, { caidos: ['Anexar trazado EKG'] }, [[2000], [801, 802]], 'Alertar fallo trazado'],
    [body, { cortados: ['Unir anexos'] }, [[2000]], 'Alertar fallo unión de anexos'],
    [{ imagenes_eco: eco(2) }, { cortados: ['Unir anexos'] }, [[801, 802]], 'Alertar fallo unión de anexos'],
  ];
  for (const [cuerpo, opciones, esperado, alerta] of casos) {
    const r = await recorrer(cuerpo, opciones);
    assert.deepEqual(anchos(r.pdf), esperado);
    assert.deepEqual(r.alertas, [alerta]);
  }
});

test('sin imágenes de eco, el PDF es idéntico al de la v87, byte a byte', async () => {
  for (const body of [{}, { bloques_presion: P }, { trazados_ekg: E }, { bloques_presion: P, trazados_ekg: E, imagenes_eco: null }]) {
    const [nuevo, viejo] = [await recorrer(body), await recorrer(body, { w: v87 })];
    assert.ok(nuevo.pdf.equals(viejo.pdf));
    assert.deepEqual([nuevo.json, nuevo.alertas], [viejo.json, viejo.alertas]);
  }
});

test('v88: solo cambia la unión; las ramas de presión y EKG y lo demás, igual que en la v87', () => {
  for (const [nombre, archivo] of [['Anexar imágenes eco', 'anexar_eco.js'], ['Unir anexos', 'unir_anexos.js'], ['Cerrar anexos', 'cerrar_anexos.js']]) {
    assert.equal(nodo(nombre).parameters.jsCode, leer(`../n8n/${archivo}`));
  }
  const distintos = v87.nodes.filter((n) => JSON.stringify(nodo(n.name)) !== JSON.stringify(n)).map((n) => n.name);
  assert.deepEqual(distintos.sort(), ['Alertar fallo unión de anexos', 'Cerrar anexos', 'Juntar ramas de anexos']);
  assert.equal(v88.nodes.length, v87.nodes.length + 5);
  assert.equal(new Set(v88.nodes.map((n) => n.id)).size, v88.nodes.length);
  const cambiadas = Object.keys(v87.connections).filter((n) => JSON.stringify(v87.connections[n]) !== JSON.stringify(v88.connections[n]));
  assert.deepEqual(cambiadas, ['Exportar PDF (autenticado)']);
  Object.values(v88.connections).forEach((x) => x.main.flat().forEach((d) => assert.ok(nodo(d.node), d.node)));
  // Las imágenes no se guardan: ningún nodo que escribe en Supabase las nombra.
  const usan = v88.nodes.filter((n) => JSON.stringify(n.parameters).includes('imagenes_eco')).map((n) => n.name);
  assert.deepEqual(usan.sort(), ['Anexar imágenes eco', 'Cerrar anexos', 'IF - ¿Trae imágenes de eco?']);
});
