// Nodo 'Anexar imágenes eco' (2026-12-30). Agrega al final del PDF exportado de
// Google Docs las imágenes de payload.imagenes_eco (JPEG en base64), en hojas A4 de
// 2 columnas por las filas que entren (3 con imágenes 4:3: 6 por hoja). Es una rama
// propia: no depende de las de presión y EKG; las junta 'Unir anexos'. No se guardan
// en ninguna tabla. Si algo falla, esta rama entrega el PDF original con json.eco_error.

// Misma actualización incremental que n8n/anexar_trazado.js; cambia el armado de las hojas.
// >>> ANEXAR-ECO-PURO
// Actualización incremental de PDF: los bytes originales quedan intactos y se
// agregan atrás los objetos nuevos, el árbol de páginas corregido y otra tabla xref.
function anexarGrillaJpeg(pdf, imagenes) {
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

  const fotos = imagenes.map(({ jpeg }) => {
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
    return { j, ancho, alto };
  });

  // Hojas A4 verticales: cada imagen ocupa el ancho de su columna, sin deformarse,
  // y cada fila mide lo que su imagen más alta.
  const [W, H, MARGEN, SEPARACION] = [595.28, 841.89, 28, 10];
  const columna = (W - 2 * MARGEN - SEPARACION) / 2;
  const hojas = [[]];
  let y = H - MARGEN;
  for (let i = 0; i < fotos.length; i += 2) {
    const fila = fotos.slice(i, i + 2).map((f) => {
      const escala = Math.min(columna / f.ancho, (H - 2 * MARGEN) / f.alto);
      return { ...f, w: f.ancho * escala, h: f.alto * escala };
    });
    const altoFila = Math.max(...fila.map((f) => f.h));
    if (y - altoFila < MARGEN - 0.01) { hojas.push([]); y = H - MARGEN; }
    fila.forEach((f, k) => hojas[hojas.length - 1].push({ ...f, x: MARGEN + k * (columna + SEPARACION) + (columna - f.w) / 2, y: y - f.h }));
    y -= altoFila + SEPARACION;
  }

  const nuevas = hojas.map((puestas) => {
    const ids = puestas.map(({ j, ancho, alto }) => {
      const n = siguiente;
      siguiente += 1;
      agregar(n, `<</Type/XObject/Subtype/Image/Width ${ancho}/Height ${alto}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>\nstream\n`, j, '\nendstream');
      return n;
    });
    const dibujo = siguiente;
    const hoja = siguiente + 1;
    siguiente += 2;
    const orden = puestas.map((f, k) => `q ${f.w.toFixed(2)} 0 0 ${f.h.toFixed(2)} ${f.x.toFixed(2)} ${f.y.toFixed(2)} cm /Im${k} Do Q`).join('\n');
    agregar(dibujo, `<</Length ${orden.length}>>\nstream\n${orden}\nendstream`);
    agregar(hoja, `<</Type/Page/Parent ${arbol} 0 R/MediaBox[0 0 ${W} ${H}]/Rotate 0/Resources<</XObject<<${ids.map((n, k) => `/Im${k} ${n} 0 R`).join('')}>>>>/Contents ${dibujo} 0 R>>`);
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
// <<< ANEXAR-ECO-PURO

const item = $input.first();
const salida = { json: { ...item.json }, binary: item.binary, pairedItem: { item: 0 } };
// Sin PDF no hay nada que completar: de eso ya avisa la verificación final.
if (!item.binary?.data) return [salida];
try {
  const imagenes = $('Webhook').first().json.body.imagenes_eco;
  const pdf = anexarGrillaJpeg(await this.helpers.getBinaryDataBuffer(0, 'data'), imagenes);
  const data = await this.helpers.prepareBinaryData(pdf, item.binary.data.fileName || 'informe.pdf', 'application/pdf');
  salida.binary = { ...item.binary, data };
  salida.json.eco_paginas = imagenes.length; // cantidad de imágenes
} catch (error) {
  salida.json.eco_error = String((error && error.message) || error).slice(0, 300);
}
return [salida];
