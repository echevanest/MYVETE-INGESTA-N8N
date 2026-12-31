// Arma n8n/workflow_B.v89.json (cuerpo del PUT) a partir de la v88: los nodos que
// anexan EKG y presión aceptan también PNG con paleta y márgenes recortados. No se
// conecta a n8n. Corre con: node n8n/armar_v89.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const leer = (nombre) => readFileSync(new URL(nombre, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const { name, nodes, connections, settings } = JSON.parse(leer('workflow_B.v88.json'));
for (const [nombre, archivo] of [['Anexar trazado EKG', 'anexar_trazado.js'], ['Anexar presión', 'anexar_presion.js']]) {
  nodes.find((n) => n.name === nombre).parameters.jsCode = leer(archivo);
}
writeFileSync(new URL('workflow_B.v89.json', import.meta.url), `${JSON.stringify({ name, nodes, connections, settings }, null, 2)}\n`);
console.log(`v89 armada: ${nodes.length} nodos`);
