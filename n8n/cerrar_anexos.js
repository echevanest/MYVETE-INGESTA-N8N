// Nodo 'Cerrar anexos' (2026-12-30). Último paso de los anexos: garantiza que a
// Drive y al mail llegue UN solo PDF, y avisa si falta un anexo sin que su rama
// lo haya dicho. Hace falta porque, si un nodo Code se corta por tiempo o memoria,
// n8n puede dejar pasar su ENTRADA por la salida normal, sin marcar el error: en
// 'Unir anexos' eso serían varios PDFs (doble subida y doble mail).
const recibido = $input.first();
let { json, binary } = recibido;
if (!json.union_ok && !json.union_error) {
  // La unión se cortó: sigue el PDF de la primera rama que anexó algo, o el original.
  const ramas = $('Juntar ramas de anexos').all();
  const conAnexo = ramas.find((r) => Object.keys(r.json).some((k) => k.endsWith('_paginas')));
  binary = (conAnexo || $('Exportar PDF (autenticado)').first()).binary;
  const motivo = json.error && (json.error.message || json.error);
  json = { ...Object.assign({}, ...ramas.map((r) => r.json)), union_error: String(motivo || 'la unión no terminó').slice(0, 300) };
}
// Cada rama deja '<anexo>_paginas' si anexó o '<anexo>_error' si falló (y ya avisó).
// Un anexo futuro se suma a esta lista.
const pedidos = $('Webhook').first().json.body;
const callados = [['bloques_presion', 'presion', 'presión arterial'], ['trazados_ekg', 'trazado', 'trazado EKG'], ['imagenes_eco', 'eco', 'imágenes de eco']]
  .filter(([campo, clave]) => pedidos[campo]?.length && !json[`${clave}_paginas`] && !json[`${clave}_error`])
  .map(([, , nombre]) => nombre);
// Sin PDF no se avisa acá: ya lo hace la verificación final.
if (binary?.data && callados.length && !json.union_error) {
  json = { ...json, union_error: `no se anexó: ${callados.join(' y ')} (el paso se cortó sin avisar)` };
}
return [{ json, binary, pairedItem: { item: 0 } }];
