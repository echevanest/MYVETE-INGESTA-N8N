// Sirve SOLO la carpeta interface/ en esta PC (127.0.0.1) y abre el panel, para
// probarlo antes de publicarlo. Lo usa PROBAR_PANEL_LOCAL.bat.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(fileURLToPath(new URL('../interface', import.meta.url)));
const URL_PANEL = 'http://localhost:8080/interface/index.html';
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
};
const abrir = () => {
  if (!process.argv.includes('--sin-abrir')) spawn('cmd', ['/c', 'start', '', URL_PANEL], { detached: true });
};

const servidor = createServer(async (pedido, respuesta) => {
  try {
    const ruta = decodeURIComponent(new URL(pedido.url, URL_PANEL).pathname);
    const archivo = resolve(RAIZ, `.${ruta.replace(/^\/interface/, '')}`);
    if (!ruta.startsWith('/interface/') || !archivo.startsWith(RAIZ + sep)) throw new Error('fuera de interface');
    const contenido = await readFile(archivo);
    respuesta.writeHead(200, { 'Content-Type': TIPOS[extname(archivo)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    respuesta.end(contenido);
  } catch {
    respuesta.writeHead(404).end('No encontrado');
  }
});
servidor.on('error', (error) => {
  console.log(error.code === 'EADDRINUSE'
    ? 'El puerto 8080 ya esta en uso: cerra la otra ventana de prueba y volve a intentar.'
    : error.message);
  process.exitCode = 1;
});
servidor.listen(8080, '127.0.0.1', () => {
  console.log(`Panel de prueba: ${URL_PANEL}\nDeja esta ventana abierta mientras probas. Para terminar, cerrala.`);
  abrir();
});
