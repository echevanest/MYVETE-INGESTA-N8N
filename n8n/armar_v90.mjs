// Arma n8n/workflow_B.v90.json (cuerpo del PUT) a partir de la v89: la descripción
// morfológica (payload.descripciones) sale en el informe y se guarda en la tabla
// descripciones. No se conecta a n8n. Corre con: node n8n/armar_v90.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const leer = (nombre) => readFileSync(new URL(nombre, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const { name, nodes, connections, settings } = JSON.parse(leer('workflow_B.v89.json'));
const nodo = (nombre) => nodes.find((n) => n.name === nombre);

// Informe: la sección va después de los índices del eco.
const informe = nodo('Preparar Datos para PDF').parameters;
const insertar = (ancla, texto) => {
  if (informe.jsCode.split(ancla).length !== 2) throw new Error(`ancla no única: ${ancla}`);
  informe.jsCode = informe.jsCode.replace(ancla, () => texto + ancla);
};
insertar('// >>> INFORME-EKG\n', `${leer('seccion_morfologia.js')}\n`);
insertar('if (ecoPulmonar.length) {\n', 't += seccionMorfologia(payload.descripciones, L);\n');

// Guardado: copia del tramo de presión (IF, insert, IF, alerta), con su propio código.
const copiar = (origen, id, nombre, x, y, cambios) => {
  const copia = structuredClone(nodo(origen));
  Object.assign(copia, { id, name: nombre, position: [x, y] });
  if (copia.webhookId) copia.webhookId = id;
  for (const c of copia.parameters.conditions?.conditions || []) c.id = `${id}-cond-1`;
  cambios?.(copia.parameters);
  nodes.push(copia);
};
const ID_ATENCION = "($('Insert Atención Cardiología').item.json.id || ($('Insert Atención Cardiología').item.json[0] && $('Insert Atención Cardiología').item.json[0].id))";
copiar('IF - ¿Trae presión?', 'descripciones-0001', 'IF - ¿Trae descripciones?', 1392, -304, (p) => {
  p.conditions.conditions[0].leftValue = `={{ Array.isArray($('Webhook').item.json.body.descripciones) && $('Webhook').item.json.body.descripciones.length > 0 && Boolean(${ID_ATENCION}) }}`;
});
nodes.push({ id: 'descripciones-0002', name: 'Preparar descripciones', type: 'n8n-nodes-base.code', typeVersion: 2, position: [1616, -320], parameters: { jsCode: leer('preparar_descripciones.js') } });
copiar('Guardar Datos Presión', 'descripciones-0003', 'Guardar Descripciones', 1840, -320, (p) => {
  p.url = p.url.replace('datos_presion?on_conflict=atencion_id', 'descripciones');
  p.headerParameters.parameters.find((h) => h.name === 'Prefer').value = 'return=representation';
  p.jsonBody = '={{ JSON.stringify($json.filas) }}';
});
copiar('IF - ¿Persistió presión?', 'descripciones-0004', 'IF - ¿Persistieron descripciones?', 2096, -320);
copiar('Preparar alerta presión', 'descripciones-0005', 'Preparar alerta descripciones', 2320, -304, (p) => { p.jsCode = leer('alerta_descripciones.js'); });
copiar('Alertar fallo presión', 'descripciones-0006', 'Alertar fallo descripciones', 2544, -304);

const a = (node) => ({ node, type: 'main', index: 0 });
connections['Insert Atención Cardiología'].main[0].push(a('IF - ¿Trae descripciones?'));
connections['IF - ¿Trae descripciones?'] = { main: [[a('Preparar descripciones')], []] };
connections['Preparar descripciones'] = { main: [[a('Guardar Descripciones')]] };
connections['Guardar Descripciones'] = { main: [[a('IF - ¿Persistieron descripciones?')]] };
connections['IF - ¿Persistieron descripciones?'] = { main: [[], [a('Preparar alerta descripciones')]] };
connections['Preparar alerta descripciones'] = { main: [[a('Alertar fallo descripciones')]] };

writeFileSync(new URL('workflow_B.v90.json', import.meta.url), `${JSON.stringify({ name, nodes, connections, settings }, null, 2)}\n`);
console.log(`v90 armada: ${nodes.length} nodos`);
