// Arma n8n/workflow_B.v88.json (cuerpo del PUT) a partir de la v87 y de los .js de
// esta carpeta: suma la rama de imágenes de eco. No se conecta a n8n. Corre con:
// node n8n/armar_v88.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const leer = (nombre) => readFileSync(new URL(nombre, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const { name, nodes, connections, settings } = JSON.parse(leer('workflow_B.v87.json'));
const nodo = (nombre) => nodes.find((n) => n.name === nombre);
const cambiar = (texto, viejo, nuevo) => {
  if (texto.split(viejo).length !== 2) throw new Error(`no está una sola vez: ${viejo.slice(0, 60)}`);
  return texto.replace(viejo, () => nuevo);
};

// --- Nodos nuevos: la rama de eco, con la misma forma que la de presión ---
const copiar = (origen, id, nombre, position, parameters = {}) => {
  const n = structuredClone(nodo(origen));
  Object.assign(n, { id, name: nombre, position });
  if (n.webhookId) n.webhookId = id;
  Object.assign(n.parameters, parameters);
  nodes.push(n);
  return n;
};
const condicionar = (n, leftValue) => {
  n.parameters.conditions.conditions = [{ id: `${n.id}-cond-1`, leftValue, rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }];
};
condicionar(copiar('IF - ¿Trae bloque de presión?', 'eco-img-0001', 'IF - ¿Trae imágenes de eco?', [2480, 880]),
  "={{ Array.isArray($('Webhook').first().json.body.imagenes_eco) && $('Webhook').first().json.body.imagenes_eco.length > 0 }}");
copiar('Anexar presión', 'eco-img-0002', 'Anexar imágenes eco', [2720, 880], { jsCode: leer('anexar_eco.js') });
const recuperar = copiar('Recuperar PDF sin presión', 'eco-img-0003', 'Recuperar PDF sin eco', [2720, 1040]);
recuperar.parameters.jsCode = cambiar(cambiar(recuperar.parameters.jsCode, "'Anexar presión'", "'Anexar imágenes eco'"), 'presion_error', 'eco_error');
condicionar(copiar('IF - ¿Falló el anexo de presión?', 'eco-img-0004', 'IF - ¿Falló el anexo de eco?', [2976, 1040]),
  '={{ Boolean($json.eco_error) }}');
copiar('Alertar fallo anexo presión', 'eco-img-0005', 'Alertar fallo anexo eco', [3200, 1040], {
  subject: "={{ '[MYVETE][ALERTA] Informe SIN imágenes de eco - ' + $('Preparar Datos para PDF').first().json.paciente + ' - ' + $('Preparar Datos para PDF').first().json.fecha }}",
  message: "={{ ['Las imágenes de ecocardiografía NO se pudieron agregar al informe.', 'El informe sigue su curso normal (Drive y mail), con las medidas pero sin las imágenes.', '', 'Paciente: ' + $('Preparar Datos para PDF').first().json.paciente, 'Error:    ' + $json.eco_error, '', 'Para mandar las imágenes, reenviá el PDF original del equipo.'].join('\\n') }}",
});

// --- Unión final: una entrada más ---
nodo('Juntar ramas de anexos').parameters.numberInputs = 3;
nodo('Cerrar anexos').parameters.jsCode = leer('cerrar_anexos.js');
const alerta = nodo('Alertar fallo unión de anexos').parameters;
alerta.message = cambiar(alerta.message, '(presión arterial y trazado EKG)', '(presión arterial, trazado EKG e imágenes de eco)');

// --- Conexiones. El número de entrada es el orden en el informe: 0 presión, 1 EKG, 2 eco ---
const enlazar = (desde, ...salidas) => {
  connections[desde] = { main: salidas.map((destinos) => destinos.map((d) => {
    const [node, index] = [d].flat();
    return { node, type: 'main', index: index || 0 };
  })) };
};
const ECO = ['Juntar ramas de anexos', 2];
connections['Exportar PDF (autenticado)'].main[0].push({ node: 'IF - ¿Trae imágenes de eco?', type: 'main', index: 0 });
enlazar('IF - ¿Trae imágenes de eco?', ['Anexar imágenes eco'], [ECO]);
enlazar('Anexar imágenes eco', ['IF - ¿Falló el anexo de eco?', ECO], ['Recuperar PDF sin eco']);
enlazar('Recuperar PDF sin eco', ['IF - ¿Falló el anexo de eco?', ECO]);
enlazar('IF - ¿Falló el anexo de eco?', ['Alertar fallo anexo eco'], []);

writeFileSync(new URL('workflow_B.v88.json', import.meta.url), `${JSON.stringify({ name, nodes, connections, settings }, null, 2)}\n`);
console.log(`v88 armada: ${nodes.length} nodos`);
