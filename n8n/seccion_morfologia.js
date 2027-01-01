// >>> INFORME-MORFOLOGIA
// v90 (2027-01-01): sección DESCRIPCIÓN MORFOLÓGICA, desde payload.descripciones. Sin
// nada cargado devuelve '' y la sección no aparece. Los textos salen como se eligieron
// o dictaron. Fuente: n8n/seccion_morfologia.js (tests/descripciones_n8n.test.mjs).
function seccionMorfologia(descripciones, separador) {
  // Mismo filtro que seccionEKG: Google Docs descarta estos caracteres y correrían firma_index.
  const texto = (v) => String(v == null ? '' : v)
    .replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\uE000-\uF8FF]/g, '').trim();
  const lineas = (Array.isArray(descripciones) ? descripciones : [])
    .filter((d) => d && d.grupo === 'valvulas').map((d) => texto(d.opcion)).filter(Boolean);
  return lineas.length
    ? 'DESCRIPCIÓN MORFOLÓGICA\n' + separador + '\n' + lineas.map((l) => '- ' + l).join('\n') + '\n\n'
    : '';
}
// <<< INFORME-MORFOLOGIA
