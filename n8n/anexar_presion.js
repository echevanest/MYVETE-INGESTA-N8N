// Nodo 'Anexar presión' (2026-12-30). Agrega al final del PDF exportado de Google
// Docs el bloque de payload.bloques_presion (JPEG en base64). Es una rama propia: no
// depende de la de EKG; las junta 'Unir anexos'. No se guarda en ningún lado. Si
// algo falla, esta rama entrega el PDF original con json.presion_error.

// Copia textual del bloque de n8n/anexar_trazado.js (tests/presion_n8n.test.mjs).
// >>> ANEXAR-PURO
// Actualización incremental de PDF: los bytes originales quedan intactos y se
// agregan atrás los objetos nuevos, el árbol de páginas corregido y otra tabla xref.
function anexarPaginasJpeg(pdf, paginas) {
  const s = pdf.toString('latin1');
  const fin = s.match(/startxref\s+(\d+)\s+%%EOF\s*$/);
  if (!fin) throw new Error('el PDF no termina como se espera');
  const xref = Number(fin[1]);
  if (s.slice(xref, xref + 4) !== 'xref') throw new Error('el PDF no trae una tabla xref clásica');
  const trailer = s.slice(s.indexOf('trailer', xref), s.lastIndexOf('startxref'));
  const dato = (texto, regex, nombre) => {
    const m = texto.match(regex);
    if (!m) throw new Error('falta ' + nombre + ' en el PDF');
    return Number(m[1]);
  };
  if (/\/Prev\s/.test(trailer)) throw new Error('el PDF ya tiene actualizaciones');
  let siguiente = dato(trailer, /\/Size\s+(\d+)/, 'Size');
  const raiz = dato(trailer, /\/Root\s+(\d+)\s+0\s+R/, 'Root');

  const inicios = {};
  let p = s.indexOf('\n', xref) + 1;
  for (let m = /^(\d+) (\d+)\s*?\n/.exec(s.slice(p, p + 40)); m; m = /^(\d+) (\d+)\s*?\n/.exec(s.slice(p, p + 40))) {
    p += m[0].length;
    for (let i = 0; i < Number(m[2]); i += 1, p += 20) {
      if (s[p + 17] === 'n') inicios[Number(m[1]) + i] = Number(s.slice(p, p + 10));
    }
  }
  const objeto = (n) => {
    if (!(n in inicios)) throw new Error('falta el objeto ' + n + ' en el PDF');
    return s.slice(inicios[n], s.indexOf('endobj', inicios[n])).replace(/^\s*\d+\s+\d+\s+obj\s*/, '').trim();
  };
  const arbol = dato(objeto(raiz), /\/Pages\s+(\d+)\s+0\s+R/, 'Pages');
  const nodoPaginas = objeto(arbol);
  const total = dato(nodoPaginas, /\/Count\s+(\d+)/, 'Count');
  if (!/\/Kids\s*\[[^\]]*\]/.test(nodoPaginas)) throw new Error('falta Kids en el PDF');

  const partes = [pdf];
  let largo = pdf.length;
  const tabla = [];
  const agregar = (n, ...contenido) => {
    tabla.push([n, largo + 1]);
    [`\n${n} 0 obj\n`, ...contenido, '\nendobj\n'].forEach((x) => {
      const b = Buffer.isBuffer(x) ? x : Buffer.from(x, 'latin1');
      partes.push(b);
      largo += b.length;
    });
  };

  const nuevas = paginas.map(({ tipo, jpeg }) => {
    const j = Buffer.from(String(jpeg || ''), 'base64');
    if (j.length < 4 || j.readUInt16BE(0) !== 0xffd8 || j.readUInt16BE(j.length - 2) !== 0xffd9) throw new Error('una imagen llegó incompleta o no es JPEG');
    let ancho = 0;
    let alto = 0;
    for (let i = 2; i + 9 < j.length && !ancho; i += 2 + j.readUInt16BE(i + 2)) {
      if (j[i + 1] >= 0xc0 && j[i + 1] <= 0xc2) {
        if (j[i + 9] !== 3) throw new Error('una imagen no es a color');
        alto = j.readUInt16BE(i + 5);
        ancho = j.readUInt16BE(i + 7);
      }
    }
    if (!ancho || !alto) throw new Error('una imagen no informa su tamaño');
    // Hoja A4 según la forma de la imagen; el recuadro de Biomedic, siempre apaisado.
    // Las páginas completas ya traen su margen.
    const [w, h] = tipo === 'recuadro' || ancho > alto ? [841.89, 595.28] : [595.28, 841.89];
    const margen = tipo === 'recuadro' ? 18 : 0;
    const escala = Math.min((w - 2 * margen) / ancho, (h - 2 * margen) / alto);
    const [dw, dh] = [ancho * escala, alto * escala];
    const imagen = siguiente;
    const dibujo = siguiente + 1;
    const hoja = siguiente + 2;
    siguiente += 3;
    agregar(imagen, `<</Type/XObject/Subtype/Image/Width ${ancho}/Height ${alto}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>\nstream\n`, j, '\nendstream');
    const orden = `q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${((w - dw) / 2).toFixed(2)} ${((h - dh) / 2).toFixed(2)} cm /Im0 Do Q`;
    agregar(dibujo, `<</Length ${orden.length}>>\nstream\n${orden}\nendstream`);
    agregar(hoja, `<</Type/Page/Parent ${arbol} 0 R/MediaBox[0 0 ${w} ${h}]/Rotate 0/Resources<</XObject<</Im0 ${imagen} 0 R>>>>/Contents ${dibujo} 0 R>>`);
    return `${hoja} 0 R`;
  });
  agregar(arbol, nodoPaginas
    .replace(/\/Count\s+\d+/, `/Count ${total + nuevas.length}`)
    .replace(/(\/Kids\s*\[[^\]]*)\]/, (_, hijos) => `${hijos} ${nuevas.join(' ')}]`));

  const entradas = tabla.sort((a, b) => a[0] - b[0])
    .map(([n, inicio]) => `${n} 1\n${String(inicio).padStart(10, '0')} 00000 n \n`).join('');
  const info = (trailer.match(/\/Info\s+\d+\s+\d+\s+R/) || [''])[0];
  const id = (trailer.match(/\/ID\s*\[[^\]]*\]/) || [''])[0];
  partes.push(Buffer.from(`\nxref\n${entradas}trailer\n<</Size ${siguiente}/Root ${raiz} 0 R${info}${id}/Prev ${xref}>>\nstartxref\n${largo + 1}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(partes);
}
// <<< ANEXAR-PURO

const item = $input.first();
const salida = { json: { ...item.json }, binary: item.binary, pairedItem: { item: 0 } };
// Sin PDF no hay nada que completar: de eso ya avisa la verificación final.
if (!item.binary?.data) return [salida];
try {
  // 'recuadro': hoja apaisada con margen, igual que el recuadro de EKG de Biomedic.
  const bloques = $('Webhook').first().json.body.bloques_presion.map(({ jpeg }) => ({ tipo: 'recuadro', jpeg }));
  const pdf = anexarPaginasJpeg(await this.helpers.getBinaryDataBuffer(0, 'data'), bloques);
  const data = await this.helpers.prepareBinaryData(pdf, item.binary.data.fileName || 'informe.pdf', 'application/pdf');
  salida.binary = { ...item.binary, data };
  salida.json.presion_paginas = bloques.length;
} catch (error) {
  salida.json.presion_error = String((error && error.message) || error).slice(0, 300);
}
return [salida];
