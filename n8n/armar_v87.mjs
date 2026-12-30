// Arma n8n/workflow_B.v87.json (cuerpo del PUT) a partir de la v86 y de los .js de
// esta carpeta. No se conecta a n8n. Corre con: node n8n/armar_v87.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const leer = (nombre) => readFileSync(new URL(nombre, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const { name, nodes, connections, settings } = JSON.parse(leer('workflow_B.v86.json'));
const nodo = (nombre) => nodes.find((n) => n.name === nombre);
const cambiar = (texto, viejo, nuevo) => {
  if (texto.split(viejo).length !== 2) throw new Error(`no está una sola vez: ${viejo.slice(0, 60)}`);
  return texto.replace(viejo, () => nuevo);
};
const ATENCION = "($('Insert Atención Cardiología').item.json.id || ($('Insert Atención Cardiología').item.json[0] && $('Insert Atención Cardiología').item.json[0].id))";

// --- Nodos existentes que cambian ---
nodo('Preparar Datos para PDF').parameters.jsCode = leer('preparar_datos_pdf.v87.js');
const insert = nodo('Insert Atención Cardiología').parameters;
insert.jsonBody = cambiar(insert.jsonBody, 'pas: ec.pas ?? null, pam: ec.pam ?? null, pad: ec.pad ?? null, ', '');
// Los nodos de EKG no se tocan: solo cambia a dónde van sus salidas.

// --- Nodos nuevos, con la misma forma que los de EKG ---
const copiar = (origen, id, nombre, position, parameters = {}) => {
  const n = structuredClone(nodo(origen));
  Object.assign(n, { id, name: nombre, position });
  if (n.webhookId) n.webhookId = id;
  Object.assign(n.parameters, parameters);
  nodes.push(n);
  return n;
};
const condicionar = (n, ...expresiones) => {
  n.parameters.conditions.conditions = expresiones.map((leftValue, i) => ({
    id: `${n.id}-cond-${i + 1}`, leftValue, rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true },
  }));
};
// Un destino es un nombre de nodo, o [nombre, número de entrada].
const enlazar = (desde, ...salidas) => {
  connections[desde] = { main: salidas.map((destinos) => destinos.map((d) => {
    const [node, index] = [d].flat();
    return { node, type: 'main', index: index || 0 };
  })) };
};

condicionar(copiar('IF - ¿Trae EKG?', 'presion-0001', 'IF - ¿Trae presión?', [1392, -96]),
  `={{ Boolean($('Webhook').item.json.body.datos_presion) && Boolean(${ATENCION}) }}`);
const COLUMNAS = ['pas_media', 'pam_media', 'pad_media', 'pas_desvio', 'pam_desvio', 'pad_desvio', 'comentarios', 'conclusions'];
const guardar = copiar('Insert Datos EKG', 'presion-0002', 'Guardar Datos Presión', [1616, -112], {
  url: 'https://tuedigqvvkvgongpcnjx.supabase.co/rest/v1/datos_presion?on_conflict=atencion_id',
  // Todas las columnas van siempre: si la fila ya existe, se reemplaza entera.
  jsonBody: `={{ JSON.stringify((() => { const p = $('Webhook').item.json.body.datos_presion; return { atencion_id: ${ATENCION}, profesional_id: $('Webhook').item.json.body.profesional_id, ${COLUMNAS.map((c) => `${c}: p.${c} ?? null`).join(', ')} }; })()) }}`,
});
guardar.parameters.headerParameters.parameters.find((h) => h.name === 'Prefer').value = 'resolution=merge-duplicates,return=representation';
condicionar(copiar('IF - ¿Persistió EKG?', 'presion-0003', 'IF - ¿Persistió presión?', [1840, -112]),
  '={{ !$json.error && Boolean($json.atencion_id) }}');
copiar('Preparar alerta EKG', 'presion-0004', 'Preparar alerta presión', [2096, -96], { jsCode: leer('alerta_presion.js') });
copiar('Alertar fallo EKG', 'presion-0005', 'Alertar fallo presión', [2320, -96]);

condicionar(copiar('IF - ¿Trae trazado?', 'presion-0006', 'IF - ¿Trae bloque de presión?', [2480, 560]),
  "={{ Array.isArray($('Webhook').first().json.body.bloques_presion) && $('Webhook').first().json.body.bloques_presion.length > 0 }}");
copiar('Anexar trazado EKG', 'presion-0007', 'Anexar presión', [2480, 240], { jsCode: leer('anexar_presion.js') });
copiar('Recuperar PDF sin trazado', 'presion-0008', 'Recuperar PDF sin presión', [2480, 80], {
  jsCode: `// Solo si 'Anexar presión' se cae entero (tiempo o memoria): sigue el PDF original.
const original = $('Exportar PDF (autenticado)').first();
const error = $input.first().json.error;
return [{
  json: { ...original.json, presion_error: String((error && error.message) || error || 'el paso no terminó').slice(0, 300) },
  binary: original.binary,
  pairedItem: { item: 0 },
}];
`,
});
condicionar(copiar('IF - ¿Falló el trazado?', 'presion-0009', 'IF - ¿Falló el anexo de presión?', [2976, -400]),
  '={{ Boolean($json.presion_error) }}');
copiar('Alertar fallo trazado', 'presion-0010', 'Alertar fallo anexo presión', [3200, -400], {
  subject: "={{ '[MYVETE][ALERTA] Informe SIN anexo de presión - ' + $('Preparar Datos para PDF').first().json.paciente + ' - ' + $('Preparar Datos para PDF').first().json.fecha }}",
  message: "={{ ['El bloque de presión arterial NO se pudo agregar al informe.', 'El informe sigue su curso normal (Drive y mail), con las medias en Constantes fisiológicas pero sin el anexo.', '', 'Paciente: ' + $('Preparar Datos para PDF').first().json.paciente, 'Error:    ' + $json.presion_error, '', 'Para mandar el anexo, reenviá el PDF original del equipo.'].join('\\n') }}",
});

// --- Unión final de los anexos ---
nodes.push({
  id: 'anexos-0001',
  name: 'Juntar ramas de anexos',
  type: 'n8n-nodes-base.merge',
  typeVersion: 3,
  position: [3440, -240],
  parameters: { mode: 'append', numberInputs: 2 },
});
copiar('Anexar trazado EKG', 'anexos-0002', 'Unir anexos', [3440, -80], { jsCode: leer('unir_anexos.js') });
copiar('Recuperar PDF sin trazado', 'anexos-0003', 'Cerrar anexos', [3648, -80], { jsCode: leer('cerrar_anexos.js') });
condicionar(copiar('IF - ¿Falló el trazado?', 'anexos-0004', 'IF - ¿Falló la unión de anexos?', [3648, -400]),
  '={{ Boolean($json.union_error) }}');
copiar('Alertar fallo trazado', 'anexos-0005', 'Alertar fallo unión de anexos', [3856, -400], {
  subject: "={{ '[MYVETE][ALERTA] Informe con anexos incompletos - ' + $('Preparar Datos para PDF').first().json.paciente + ' - ' + $('Preparar Datos para PDF').first().json.fecha }}",
  message: "={{ ['No se pudieron juntar los anexos del informe (presión arterial y trazado EKG).', 'El informe sigue su curso normal (Drive y mail), pero le falta al menos un anexo. Revisá el PDF.', '', 'Paciente: ' + $('Preparar Datos para PDF').first().json.paciente, 'Error:    ' + $json.union_error, '', 'Para mandar lo que falte, reenviá el PDF original del equipo.'].join('\\n') }}",
});

// --- Conexiones ---
connections['Insert Atención Cardiología'].main[0].push({ node: 'IF - ¿Trae presión?', type: 'main', index: 0 });
enlazar('IF - ¿Trae presión?', ['Guardar Datos Presión'], []);
enlazar('Guardar Datos Presión', ['IF - ¿Persistió presión?']);
enlazar('IF - ¿Persistió presión?', [], ['Preparar alerta presión']);
enlazar('Preparar alerta presión', ['Alertar fallo presión']);
enlazar('IF - ¿Falló el anexo de presión?', ['Alertar fallo anexo presión'], []);

// Una rama por anexo, todas desde el PDF exportado. Cada rama entrega SIEMPRE un
// PDF a su entrada de 'Juntar ramas de anexos' (con su anexo, o el original si no
// lo hay o falló). El número de entrada es el orden en el informe.
const [PRESION, EKG] = [0, 1].map((n) => ['Juntar ramas de anexos', n]);
enlazar('Exportar PDF (autenticado)', ['IF - ¿Trae bloque de presión?', 'IF - ¿Trae trazado?']);
enlazar('IF - ¿Trae bloque de presión?', ['Anexar presión'], [PRESION]);
enlazar('Anexar presión', ['IF - ¿Falló el anexo de presión?', PRESION], ['Recuperar PDF sin presión']);
enlazar('Recuperar PDF sin presión', ['IF - ¿Falló el anexo de presión?', PRESION]);
enlazar('IF - ¿Trae trazado?', ['Anexar trazado EKG'], [EKG]);
enlazar('Anexar trazado EKG', ['IF - ¿Falló el trazado?', EKG], ['Recuperar PDF sin trazado']);
enlazar('Recuperar PDF sin trazado', ['IF - ¿Falló el trazado?', EKG]);
const SIGUE = ['IF - ¿Falló la unión de anexos?', 'Guardar PDF en Drive (subir)', 'IF - ¿Tutor con email?'];
enlazar('Juntar ramas de anexos', ['Unir anexos']);
enlazar('Unir anexos', ['Cerrar anexos'], ['Cerrar anexos']);
enlazar('Cerrar anexos', SIGUE);
enlazar('IF - ¿Falló la unión de anexos?', ['Alertar fallo unión de anexos'], []);

writeFileSync(new URL('workflow_B.v87.json', import.meta.url), `${JSON.stringify({ name, nodes, connections, settings }, null, 2)}\n`);
console.log(`v87 armada: ${nodes.length} nodos`);
