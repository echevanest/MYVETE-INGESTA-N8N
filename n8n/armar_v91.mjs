// Arma n8n/workflow_B.v91.json (cuerpo del PUT) a partir de la v90: el informe muestra
// la masa VI / peso (g/kg, solo gato) con su nombre y unidad, entre los índices. No se
// conecta a n8n. Corre con: node n8n/armar_v91.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const leer = (nombre) => readFileSync(new URL(nombre, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const { name, nodes, connections, settings } = JSON.parse(leer('workflow_B.v90.json'));
const informe = nodes.find((n) => n.name === 'Preparar Datos para PDF').parameters;
const cambiar = (viejo, nuevo) => {
  if (informe.jsCode.split(viejo).length !== 2) throw new Error(`texto no único: ${viejo}`);
  informe.jsCode = informe.jsCode.replace(viejo, () => nuevo);
};
cambiar("masa_vi_indexada:'g/m2',", "masa_vi_indexada:'g/m2', masa_vi_peso:'g/kg',");
cambiar("masa_vi_indexada:'Masa VI Indexada',", "masa_vi_indexada:'Masa VI Indexada', masa_vi_peso:'Masa VI / Peso',");
cambiar("['masa_vi','mvcf','epr','lavi']", "['masa_vi','masa_vi_peso','mvcf','epr','lavi']");
writeFileSync(new URL('workflow_B.v91.json', import.meta.url), `${JSON.stringify({ name, nodes, connections, settings }, null, 2)}\n`);
console.log(`v91 armada: ${nodes.length} nodos`);
