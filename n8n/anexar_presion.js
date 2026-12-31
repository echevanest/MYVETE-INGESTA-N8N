// Nodo 'Anexar presión' (2026-12-30). Agrega al final del PDF exportado de Google
// Docs el bloque de payload.bloques_presion (PNG o JPEG en base64). Es una rama propia: no
// depende de la de EKG; las junta 'Unir anexos'. No se guarda en ningún lado. Si
// algo falla, esta rama entrega el PDF original con json.presion_error.

// Copia textual del bloque de n8n/anexar_trazado.js (tests/presion_n8n.test.mjs).
// >>> ANEXAR-PURO
// Imagen de un anexo, lista para el PDF: { ancho, alto, dic, bytes }. Acepta JPEG a
// color y PNG con paleta de hasta 256 colores (sin pérdida: sus datos ya vienen
// comprimidos como los pide el PDF, así que no hace falta descomprimirlos).
function leerImagenAnexo({ jpeg, png }) {
  const j = Buffer.from(String(png || jpeg || ''), 'base64');
  if (png) {
    if (j.length < 57 || j.toString('latin1', 0, 8) !== '\x89PNG\r\n\x1a\n' || j.toString('latin1', j.length - 8, j.length - 4) !== 'IEND') throw new Error('una imagen llegó incompleta o no es PNG');
    const [ancho, alto, bits] = [j.readUInt32BE(16), j.readUInt32BE(20), j[24]];
    if (!ancho || !alto || j[25] !== 3 || bits > 8 || j[28] !== 0) throw new Error('una imagen PNG no trae paleta de colores');
    let paleta = null;
    const datos = [];
    for (let i = 8; i + 12 <= j.length; i += 12 + j.readUInt32BE(i)) {
      const tipo = j.toString('latin1', i + 4, i + 8);
      const contenido = j.subarray(i + 8, i + 8 + j.readUInt32BE(i));
      if (tipo === 'PLTE') paleta = contenido;
      if (tipo === 'IDAT') datos.push(contenido);
    }
    if (!paleta || !datos.length) throw new Error('una imagen PNG llegó sin paleta o sin datos');
    return {
      ancho, alto, bytes: Buffer.concat(datos),
      dic: `/ColorSpace[/Indexed/DeviceRGB ${paleta.length / 3 - 1}<${paleta.toString('hex')}>]/BitsPerComponent ${bits}/Filter/FlateDecode/DecodeParms<</Predictor 15/Colors 1/BitsPerComponent ${bits}/Columns ${ancho}>>`,
    };
  }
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
  return { ancho, alto, dic: '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode', bytes: j };
}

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

  const nuevas = paginas.map((pagina) => {
    const { tipo } = pagina;
    const { ancho, alto, dic, bytes } = leerImagenAnexo(pagina);
    // Una imagen con los márgenes recortados trae el tamaño de la hoja entera
    // (`hoja`) y dónde empieza el recorte (`caja`), en píxeles: queda en el mismo
    // lugar y con la misma escala que si viniera completa.
    const [anchoHoja, altoHoja] = pagina.hoja || [ancho, alto];
    const [cx, cy] = pagina.caja || [0, 0];
    if (![anchoHoja, altoHoja, cx, cy].every((v) => Number.isInteger(v) && v >= 0) || cx + ancho > anchoHoja || cy + alto > altoHoja) throw new Error('una imagen trae mal su recorte');
    // Hoja A4 según la forma de la imagen; el recuadro de Biomedic, siempre apaisado.
    // Las páginas completas ya traen su margen.
    const [w, h] = tipo === 'recuadro' || anchoHoja > altoHoja ? [841.89, 595.28] : [595.28, 841.89];
    const margen = tipo === 'recuadro' ? 18 : 0;
    const escala = Math.min((w - 2 * margen) / anchoHoja, (h - 2 * margen) / altoHoja);
    const x = (w - anchoHoja * escala) / 2 + cx * escala;
    const y = (h - altoHoja * escala) / 2 + (altoHoja - cy - alto) * escala;
    const imagen = siguiente;
    const dibujo = siguiente + 1;
    const hoja = siguiente + 2;
    siguiente += 3;
    agregar(imagen, `<</Type/XObject/Subtype/Image/Width ${ancho}/Height ${alto}${dic}/Length ${bytes.length}>>\nstream\n`, bytes, '\nendstream');
    const orden = `q ${(ancho * escala).toFixed(2)} 0 0 ${(alto * escala).toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`;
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
  const bloques = $('Webhook').first().json.body.bloques_presion.map((bloque) => ({ ...bloque, tipo: 'recuadro' }));
  const pdf = anexarPaginasJpeg(await this.helpers.getBinaryDataBuffer(0, 'data'), bloques);
  const data = await this.helpers.prepareBinaryData(pdf, item.binary.data.fileName || 'informe.pdf', 'application/pdf');
  salida.binary = { ...item.binary, data };
  salida.json.presion_paginas = bloques.length;
} catch (error) {
  salida.json.presion_error = String((error && error.message) || error).slice(0, 300);
}
return [salida];
