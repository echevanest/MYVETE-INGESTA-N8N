// Nodo 'Unir anexos' (2026-12-30). Recibe un PDF por rama de anexo, en el orden en
// que van al informe (hoy: presión, EKG), y arma uno solo. Todas las ramas parten
// del mismo PDF exportado y le agregan páginas al final (anexarPaginasJpeg); acá
// se junta lo que agregó cada una. No sabe qué es cada anexo: para sumar otro
// alcanza con una rama más y una entrada más en 'Juntar ramas de anexos'.

// >>> UNIR-PURO
// Qué le agregó una rama al PDF original: null si nada.
function leerAgregado(pdf) {
  const s = pdf.toString('latin1');
  const fin = s.match(/startxref\s+(\d+)\s+%%EOF\s*$/);
  if (!fin) throw new Error('un PDF no termina como se espera');
  const xref = Number(fin[1]);
  const trailer = s.slice(s.indexOf('trailer', xref), s.lastIndexOf('startxref'));
  const previo = trailer.match(/\/Prev\s+(\d+)/);
  if (!previo) return null;
  const inicios = [...s.slice(xref, s.indexOf('trailer', xref)).matchAll(/(\d+) 1\n(\d{10}) 00000 n /g)]
    .map(([, n, pos]) => ({ n: Number(n), pos: Number(pos) })).sort((a, b) => a.pos - b.pos);
  const objetos = inicios.map(({ n, pos }, i) => ({ n, bytes: pdf.subarray(pos, i + 1 < inicios.length ? inicios[i + 1].pos : xref) }));
  const largo = inicios[0].pos - 1; // hasta acá, el PDF original
  const trailerOriginal = s.slice(s.indexOf('trailer', Number(previo[1])), largo);
  const base = Number(trailerOriginal.match(/\/Size\s+(\d+)/)[1]);
  // El único objeto original que se reescribe es el árbol de páginas.
  const arbol = objetos.find((o) => o.n < base);
  const hijos = arbol.bytes.toString('latin1').match(/\/Kids\s*\[([^\]]*)\]/)[1].match(/\d+(?=\s+0\s+R)/g).map(Number);
  return {
    original: pdf.subarray(0, largo), base, trailer, arbol,
    nuevos: objetos.filter((o) => o.n >= base), hojas: hijos.filter((n) => n >= base),
  };
}

function unirPdfs(pdfs) {
  const partes = pdfs.map(leerAgregado);
  const ramas = partes.filter(Boolean);
  // Sin anexos, o con uno solo, sale el PDF de esa rama tal cual.
  if (ramas.length < 2) return pdfs[Math.max(0, partes.findIndex(Boolean))];
  const [{ original, base, trailer, arbol }] = ramas;
  if (ramas.some((r) => r.base !== base || !r.original.equals(original))) throw new Error('las ramas no parten del mismo PDF');

  const salida = [original];
  const tabla = [];
  let largo = original.length;
  const agregar = (n, bytes) => {
    salida.push(Buffer.from('\n', 'latin1'), bytes);
    tabla.push([n, largo + 1]);
    largo += 1 + bytes.length;
  };
  const hojas = [];
  let corrimiento = 0;
  for (const { nuevos, hojas: propias } of ramas) {
    const mover = (n) => (Number(n) >= base ? Number(n) + corrimiento : Number(n));
    for (const { n, bytes } of nuevos) {
      // Se renumera el texto del objeto; los bytes de la imagen no se tocan.
      const corte = bytes.indexOf('stream\n');
      const texto = bytes.subarray(0, corte === -1 ? bytes.length : corte).toString('latin1')
        .replace(/^\d+(?= 0 obj)/, mover).replace(/\d+(?= 0 R)/g, mover);
      agregar(mover(n), Buffer.concat([Buffer.from(texto, 'latin1'), corte === -1 ? Buffer.alloc(0) : bytes.subarray(corte)]));
    }
    hojas.push(...propias.map(mover));
    corrimiento += nuevos.length;
  }
  const propiasPrimera = ramas[0].hojas.length;
  agregar(arbol.n, Buffer.from(arbol.bytes.toString('latin1')
    .replace(/\/Count\s+(\d+)/, (_, c) => `/Count ${Number(c) - propiasPrimera + hojas.length}`)
    .replace(/(\/Kids\s*\[)([^\]]*)\]/, (_, abre, hijos) => {
      const originales = hijos.match(/\d+\s+0\s+R/g).filter((h) => parseInt(h, 10) < base);
      return `${abre}${[...originales, ...hojas.map((h) => `${h} 0 R`)].join(' ')}]`;
    }), 'latin1'));
  const entradas = tabla.sort((a, b) => a[0] - b[0])
    .map(([n, pos]) => `${n} 1\n${String(pos).padStart(10, '0')} 00000 n \n`).join('');
  salida.push(Buffer.from(`\nxref\n${entradas}${trailer.trim().replace(/\/Size\s+\d+/, `/Size ${base + corrimiento}`)}\nstartxref\n${largo + 1}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(salida);
}
// <<< UNIR-PURO

const items = $input.all();
const conPdf = items.map((item, i) => ({ item, i })).filter(({ item }) => item.binary?.data);
const salida = { json: Object.assign({}, ...items.map((item) => item.json)), binary: (conPdf[0] || { item: items[0] }).item.binary, pairedItem: { item: 0 } };
// Sin PDF no hay nada que unir: de eso ya avisa la verificación final.
if (!conPdf.length) { salida.json.union_ok = true; return [salida]; }
const pdfs = [];
try {
  for (const { i } of conPdf) pdfs.push(await this.helpers.getBinaryDataBuffer(i, 'data'));
  const pdf = unirPdfs(pdfs);
  const { fileName } = conPdf[0].item.binary.data;
  const data = await this.helpers.prepareBinaryData(pdf, fileName || 'informe.pdf', 'application/pdf');
  salida.binary = { ...salida.binary, data };
  salida.json.union_ok = true; // lo mira 'Cerrar anexos'
} catch (error) {
  // No se pierde todo: sale el PDF de la rama con más contenido, y la alerta.
  const mejor = pdfs.reduce((m, p, k) => (p.length > pdfs[m].length ? k : m), 0);
  salida.binary = conPdf[mejor].item.binary;
  salida.json.union_error = String((error && error.message) || error).slice(0, 300);
}
return [salida];
