// interface/app.js — MyVete Panel de carga (Módulo base V4.8)
// Reconstruido tras detectar que el archivo no existía en disco (ReferenceError
// consolidarPayloadFinal is not defined). Ver INFORME_CODE V4.8 e
// INFORME_CODE "reconstrucción app.js" para el alcance exacto de esta versión.

// Etiqueta de versión visible en consola. Debe coincidir con la de
// bookmarklet/launcher.js y con el tag de Git del último estado estable
// (v1.0.0-estable). Revertir: `git checkout v1.0.0-estable`.
const VERSION = '1.0.0-estable';
console.log(
  '%cMyVete Panel v' + VERSION,
  'font-weight:bold;color:#0b8457',
  '— recepción de filiación (tutor por API interna de MyVete).',
);

// ---------------------------------------------------------------------------
// 0. Handshake con el bookmarklet (launcher.js) — señal "panel listo"
// ---------------------------------------------------------------------------
// Antes el bookmarklet disparaba el postMessage a ciegas (5 reintentos a 400ms):
// servido desde localhost el panel montaba su listener antes de esos 2s, pero
// desde GitHub Pages (DNS + TLS + 3 archivos por CDN) la carga tarda más y todos
// los mensajes se perdían. Ahora el panel avisa cuando su listener de la Sección
// 2 ya está activo, y el bookmarklet recién ahí manda los datos (con timeout de
// respaldo de su lado por si este aviso no llega). Ver pendiente #6 de STATUS.md.
//
// El listener de 'message' que recibe MYVETE_FILIACION se registra en eval de
// este módulo (Sección 2, más abajo), es decir ANTES de que 'load' dispare este
// aviso: cuando el bookmarklet responde al READY, el panel ya puede recibir.
//
// El panel puede desplegarse de dos formas desde el bookmarklet (launcher.js):
//   - iframe overlay dentro de la página de MyVete -> el bookmarklet es
//     `window.parent` (no hay `window.opener`);
//   - ventana aparte (window.open, fallback) -> el bookmarklet es `window.opener`.
// Se avisa al que corresponda; `window.parent === window` cuando el panel está en
// una pestaña top-level suelta (sin bookmarklet), y ahí no hay a quién avisar.
function destinoBookmarklet() {
  if (window.opener) return window.opener;
  if (window.parent && window.parent !== window) return window.parent;
  return null;
}

function notificarPanelListo() {
  const destino = destinoBookmarklet();
  if (!destino) return;
  try {
    destino.postMessage({ type: 'MYVETE_PANEL_READY' }, '*');
    console.log('MyVete Panel: READY notificado al bookmarklet (opener/parent).');
  } catch (error) {
    console.warn('MyVete Panel: no se pudo notificar READY al bookmarklet.', error);
  }
}

if (document.readyState === 'complete') {
  notificarPanelListo();
} else {
  window.addEventListener('load', notificarPanelListo);
}

// ---------------------------------------------------------------------------
// 0.bis. Identificación del profesional (Sprint 7) — modal bloqueante
// ---------------------------------------------------------------------------
// profesional.html (iframe, mismo origen) guarda en localStorage bajo esta misma
// clave un objeto { profesional_id, nombre, apellido, matricula, ... }. Va DESPUÉS
// de notificarPanelListo() para no retrasar el handshake con el bookmarklet.
const CLAVE_PROFESIONAL = 'myvete_profesional';

function abrirModalProfesional() {
  const modal = document.getElementById('modal-profesional');
  if (modal) modal.hidden = false;
}

function cerrarModalProfesional() {
  const modal = document.getElementById('modal-profesional');
  if (modal) modal.hidden = true;
}

// Devuelve true si el valor es un profesional válido (con profesional_id).
function aplicarProfesional(crudo) {
  try {
    const datos = JSON.parse(crudo);
    if (!datos || !datos.profesional_id) return false;
    window.profesionalActual = datos;
    cerrarModalProfesional();
    return true;
  } catch (error) {
    console.error('Error parseando profesional de localStorage:', error);
    return false;
  }
}

let intervaloProfesional = null;

// Se registra SIEMPRE (haya o no identificación al arrancar): si window.profesionalActual
// se pierde y el modal se reabre, esto lo cierra cuando profesional.html vuelva a guardar.
// 'storage' se dispara en el documento padre cuando el iframe (mismo origen) escribe;
// el polling es respaldo por si el evento no llega.
function esperarIdentificacionProfesional() {
  window.addEventListener('storage', (evento) => {
    if (evento.key === CLAVE_PROFESIONAL && evento.newValue) aplicarProfesional(evento.newValue);
  });
  intervaloProfesional = setInterval(() => {
    const guardado = localStorage.getItem(CLAVE_PROFESIONAL);
    if (guardado) aplicarProfesional(guardado);
  }, 1000);
}

// --- Validación contra Supabase (8.7d, 2026-10-01) ---------------------------
// El profesional_id de localStorage puede haber dejado de existir en la base
// (E2E del 2026-09-30: el profesional se había borrado y el insert de la
// atención falló por la FK). Al arrancar se consulta `profesionales` con la
// clave publicable (la misma de profesional.html; RLS deja a anon leer solo
// activo = true):
//   · no existe (o está inactivo) → se descarta lo guardado y se abre el alta;
//   · existe → se refresca lo guardado con los datos de la base, porque el
//     informe se arma con payload.profesional;
//   · no se pudo consultar (sin red, proyecto pausado) → no se bloquea.
const SUPABASE_URL = 'https://tuedigqvvkvgongpcnjx.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_TQmn488CoLDoMoM0wKLzpw_N_nAa7fZ';
const COLUMNAS_PROFESIONAL = 'id,nombre,apellido,email,especialidad,matricula_tipo,matricula_numero,matricula_2_tipo,matricula_2_numero,firma_url';
const REGEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Fila del profesional; null si no existe; undefined si no se pudo consultar.
async function buscarProfesionalEnSupabase(profesionalId) {
  if (!REGEX_UUID.test(String(profesionalId))) return null;
  try {
    const url = `${SUPABASE_URL}/rest/v1/profesionales?id=eq.${profesionalId}&select=${COLUMNAS_PROFESIONAL}`;
    const respuesta = await fetch(url, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
    });
    if (!respuesta.ok) return undefined;
    const filas = await respuesta.json();
    if (!Array.isArray(filas)) return undefined;
    return filas[0] || null;
  } catch (error) {
    return undefined;
  }
}

async function validarProfesionalGuardado() {
  const guardado = window.profesionalActual;
  if (!guardado || !guardado.profesional_id) return;
  const idValidado = guardado.profesional_id;
  const fila = await buscarProfesionalEnSupabase(idValidado);

  // Si mientras tanto profesional.html guardó otro profesional, no se toca.
  if (!window.profesionalActual || window.profesionalActual.profesional_id !== idValidado) return;

  if (fila === undefined) {
    console.warn('MyVete Panel: no se pudo validar el profesional contra Supabase; se sigue con el guardado.');
    return;
  }
  if (fila === null) {
    console.warn(`MyVete Panel: el profesional ${idValidado} no existe en Supabase; se pide el alta de nuevo.`);
    localStorage.removeItem(CLAVE_PROFESIONAL);
    window.profesionalActual = null;
    abrirModalProfesional();
    return;
  }
  const { id, ...datos } = fila;
  const refrescado = { ...guardado, ...datos, profesional_id: id };
  window.profesionalActual = refrescado;
  localStorage.setItem(CLAVE_PROFESIONAL, JSON.stringify(refrescado));
}

const profesionalGuardado = localStorage.getItem(CLAVE_PROFESIONAL);
if (!profesionalGuardado || !aplicarProfesional(profesionalGuardado)) {
  abrirModalProfesional();
} else {
  validarProfesionalGuardado();
}
esperarIdentificacionProfesional();

// ---------------------------------------------------------------------------
// 1. Perfiles clínicos — por especie, con persistencia en localStorage
// ---------------------------------------------------------------------------
// Reemplaza el placeholder vacío de V4.8 (Paso A). Decisión confirmada por
// Marcelo el 28/07/2026: los valores numéricos de PERFILES_BASE vienen del
// INFORME_CODE "Sección B" tal cual fueron entregados (no son un dato
// clínico validado acá — quedan como punto de partida editable). PAM/PAD no
// venían en ese informe, así que no se inventan. PAS/PAM/PAD de un perfil son
// solo sugerencia (2026-12-30): FC, FR y anamnesis sí se cargan en el formulario.
const PERFILES_BASE = {
  canino: [
    {
      id: 'can_sano',
      etiqueta: 'Chequeo Sano',
      valores: {
        fc: 100,
        fr: 24,
        pas: 120,
        anamnesis: 'Paciente asintomático. Activo, tolerante al ejercicio. Sin tos ni disnea.',
      },
    },
    {
      id: 'can_b2',
      etiqueta: 'MVD B2 (Asintomático)',
      valores: {
        fc: 110,
        fr: 28,
        pas: 130,
        anamnesis: 'Detección de soplo sistólico apical izquierdo. Sin signos clínicos de falla cardíaca.',
      },
    },
  ],
  felino: [
    {
      id: 'fel_incidental',
      etiqueta: 'Soplo Incidental',
      valores: {
        fc: 180,
        fr: 30,
        pas: 125,
        anamnesis: 'Soplo detectado en consulta de rutina. Paciente asintomático en hogar.',
      },
    },
  ],
};

// Mapeo clave de perfil → id de campo en el DOM.
const CAMPOS_PERFIL = {
  fc: 'clinica-fc',
  fr: 'clinica-fr',
  pas: 'clinica-pas',
  pam: 'clinica-pam',
  pad: 'clinica-pad',
  anamnesis: 'consulta-anamnesis',
};
// Lo demás que conserva un perfil (regla de Marcelo, 2027-01-01): casillas del examen,
// conclusión y morfología de los flujos. Con ellos van los soplos, la auscultación
// cardíaca, la decisión sobre "conservada", la descripción morfológica y los signos
// visuales de corazón derecho. Nunca guarda datos del paciente ni del tutor, salvo la
// especie (es la clave del guardado), ni estudios (EKG, eco o presión), ni indicaciones
// ni medicación.
const CAMPOS_PERFIL_EXAMEN = {
  motivo: 'consulta-motivo',
  motivo_otro: 'consulta-motivo-otro',
  fr_tipo: 'clinica-fr-tipo',
  mucosas: 'clinica-mucosas',
  sensorio: 'clinica-sensorio',
  pulso_femoral: 'clinica-pulso-femoral',
  reflejo_tusigeno: 'clinica-reflejo-tusigeno',
  hidratacion: 'clinica-hidratacion',
  tllc: 'clinica-tllc',
  sucusion: 'clinica-sucusion',
  auscultacion_pulmonar_patron: 'clinica-ausc-pulmonar-patron',
  auscultacion_pulmonar_amplitud: 'clinica-ausc-pulmonar-amplitud',
  auscultacion_pulmonar_sltb: 'clinica-ausc-pulmonar-sltb',
  acvim_manual: 'interp-acvim-manual',
  diagnostico_lista: 'interp-diagnostico',
  diagnostico_texto: 'consulta-diagnostico',
  morfo_aortica: 'interp-morfo-aortica',
  morfo_pulmonar: 'interp-morfo-pulmonar',
};
const CLAVES_PRESION = ['pas', 'pam', 'pad'];

function obtenerPerfilesGuardados(especie) {
  try {
    return JSON.parse(localStorage.getItem(`perfiles_${especie}`)) || [];
  } catch {
    return [];
  }
}

function guardarPerfilesGuardados(especie, lista) {
  localStorage.setItem(`perfiles_${especie}`, JSON.stringify(lista));
}

// Combina PERFILES_BASE con lo guardado en localStorage. Si un perfil guardado
// reusa el id de uno base, gana el guardado (así funciona "sobrescribir" un
// perfil base: queda un override en localStorage con el mismo id).
function obtenerPerfilesPorEspecie(especie) {
  const combinados = [...(PERFILES_BASE[especie] || [])];
  obtenerPerfilesGuardados(especie).forEach((perfilGuardado) => {
    const indice = combinados.findIndex((p) => p.id === perfilGuardado.id);
    if (indice >= 0) {
      combinados[indice] = perfilGuardado;
    } else {
      combinados.push(perfilGuardado);
    }
  });
  return combinados;
}

function aplicarPerfil(perfil) {
  if (!perfil) return;
  Object.entries(perfil.valores || {}).forEach(([clave, valor]) => {
    // La presión no se carga: queda como sugerencia (actualizarSugerenciasPresion).
    if (CLAVES_PRESION.includes(clave)) return;
    const idCampo = CAMPOS_PERFIL[clave] || CAMPOS_PERFIL_EXAMEN[clave];
    const campo = idCampo && document.getElementById(idCampo);
    if (campo && valor !== undefined && valor !== null) campo.value = valor;
  });
  // Los perfiles de fábrica y los guardados antes de esta regla no traen examen.
  if (perfil.valores?.examen) aplicarExamenPerfil(perfil.valores);
  // Los valores se fijan sin evento: se avisa al bloque EKG (Sección 8.bis).
  if (typeof window.actualizarAutocompletadoEKG === 'function') window.actualizarAutocompletadoEKG();
}

const MAX_BOTONES_RAPIDOS = 6;
let perfilActivo = null; // { id, especie } — último perfil aplicado, para "Guardar"

const selectEspecie = document.getElementById('paciente-especie');
const gridPerfilesRapidos = document.getElementById('grid-perfiles-rapidos');
const selectPerfilesCompletos = document.getElementById('select-perfiles-completos');
const btnGuardarPerfil = document.getElementById('btn-guardar-perfil');

function especieActual() {
  return selectEspecie ? selectEspecie.value : 'canino';
}

function renderizarPerfiles() {
  const especie = especieActual();
  const perfiles = obtenerPerfilesPorEspecie(especie);
  // Sin especie no hay dónde guardar un perfil.
  if (btnGuardarPerfil) btnGuardarPerfil.disabled = !especie;

  if (selectPerfilesCompletos) {
    selectPerfilesCompletos.innerHTML = '<option value="">Seleccionar perfil...</option>';
    perfiles.forEach((perfil) => {
      const opcion = document.createElement('option');
      opcion.value = perfil.id;
      opcion.textContent = perfil.etiqueta;
      selectPerfilesCompletos.appendChild(opcion);
    });
  }

  if (gridPerfilesRapidos) {
    gridPerfilesRapidos.innerHTML = '';
    perfiles.slice(0, MAX_BOTONES_RAPIDOS).forEach((perfil) => {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'btn btn-secundario btn-perfil';
      boton.textContent = perfil.etiqueta;
      boton.addEventListener('click', () => seleccionarPerfil(perfil.id));
      gridPerfilesRapidos.appendChild(boton);
    });
  }
}

function seleccionarPerfil(perfilId) {
  const especie = especieActual();
  const perfil = obtenerPerfilesPorEspecie(especie).find((p) => p.id === perfilId);
  if (!perfil) return;
  aplicarPerfil(perfil);
  perfilActivo = { id: perfil.id, especie };
  actualizarSugerenciasPresion();
  if (selectPerfilesCompletos) selectPerfilesCompletos.value = perfil.id;
}

if (selectPerfilesCompletos) {
  selectPerfilesCompletos.addEventListener('change', (evento) => {
    if (!evento.target.value) {
      perfilActivo = null;
      actualizarSugerenciasPresion();
      return;
    }
    seleccionarPerfil(evento.target.value);
  });
}

if (selectEspecie) {
  selectEspecie.addEventListener('change', () => {
    perfilActivo = null;
    renderizarPerfiles();
  });
}

// Valores del perfil seleccionado para la especie actual, o {}.
function valoresPerfilActivo() {
  const especie = especieActual();
  if (!perfilActivo || perfilActivo.especie !== especie) return {};
  return obtenerPerfilesPorEspecie(especie).find((p) => p.id === perfilActivo.id)?.valores || {};
}

function generarIdPerfilPersonalizado(etiqueta) {
  const slug = etiqueta.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return `custom_${slug || 'perfil'}_${Date.now()}`;
}

if (btnGuardarPerfil) {
  btnGuardarPerfil.addEventListener('click', () => {
    const especie = especieActual();
    const valores = leerExamenPerfil();

    let perfilSeleccionado = null;
    if (perfilActivo && perfilActivo.especie === especie) {
      perfilSeleccionado = obtenerPerfilesPorEspecie(especie).find((p) => p.id === perfilActivo.id) || null;
    }

    const sobrescribir = perfilSeleccionado
      ? window.confirm(`¿Sobrescribir el perfil "${perfilSeleccionado.etiqueta}" con los valores actuales?\n\nAceptar = sobrescribir.\nCancelar = crear un perfil nuevo.`)
      : false;

    if (sobrescribir) {
      const guardados = obtenerPerfilesGuardados(especie);
      const indice = guardados.findIndex((p) => p.id === perfilActivo.id);
      // La presión del paciente no se guarda: el perfil conserva la sugerencia que tenía.
      CLAVES_PRESION.forEach((clave) => { valores[clave] = perfilSeleccionado.valores?.[clave]; });
      const perfilActualizado = { id: perfilActivo.id, etiqueta: perfilSeleccionado.etiqueta, valores };
      if (indice >= 0) guardados[indice] = perfilActualizado;
      else guardados.push(perfilActualizado);
      guardarPerfilesGuardados(especie, guardados);
      renderizarPerfiles();
      seleccionarPerfil(perfilActivo.id);
    } else {
      const nombre = window.prompt('Nombre para el nuevo perfil:', '');
      if (nombre === null) return; // cancelado
      const etiqueta = nombre.trim();
      if (!etiqueta) return;
      const id = generarIdPerfilPersonalizado(etiqueta);
      const guardados = obtenerPerfilesGuardados(especie);
      guardados.push({ id, etiqueta, valores });
      guardarPerfilesGuardados(especie, guardados);
      renderizarPerfiles();
      seleccionarPerfil(id);
    }
  });
}

renderizarPerfiles(); // estado inicial (especie por defecto del <select>)

// ---------------------------------------------------------------------------
// 1.bis E-mail del tutor — formato y corrección del dominio (8.7p a 8.7s)
// ---------------------------------------------------------------------------
// Va antes de la Sección 2: aplicarFiliacion corre durante la carga del script
// (leerFiliacionDesdeHash) y ya necesita estas constantes.
// >>> EMAIL-PURO
// Formato mínimo de e-mail: algo@algo.algo, sin espacios. La misma regla está
// en n8n ('IF - ¿Tutor con email?' y 'Verificación final').
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// 8.7p (2026-10-05): corrección del dominio del e-mail del tutor. La misma
// lógica está copiada en n8n ('Preparar Datos para PDF'); si cambia acá, cambia
// allá (copia del nodo en n8n/preparar_datos_pdf.8.7s.js). Desde 8.7q también
// está en la expresión de 'Upsert Tutor' (n8n/upsert_tutor.8.7s.js).
//
// Dominios a los que se corrige un error de tipeo ("gemail.com" → "gmail.com").
const DOMINIOS_EMAIL_CORREGIBLES = [
  'gmail.com',
  'hotmail.com', 'hotmail.com.ar', 'hotmail.es',
  'outlook.com', 'outlook.com.ar', 'outlook.es',
  'yahoo.com', 'yahoo.com.ar', 'yahoo.es',
  'live.com', 'live.com.ar',
  'icloud.com',
];
// Dominios que existen y se dejan como están: ni se corrigen ni dan aviso,
// aunque se parezcan a uno de arriba ("email.com", "hotmail.se").
const DOMINIOS_EMAIL_VALIDOS = [
  'googlemail.com', 'mail.com', 'email.com', 'ymail.com', 'rocketmail.com',
  'msn.com', 'me.com', 'mac.com', 'aol.com', 'gmx.com', 'gmx.es',
  'proton.me', 'protonmail.com',
  'hotmail.fr', 'hotmail.it', 'hotmail.de', 'hotmail.se', 'hotmail.co.uk',
  'outlook.fr', 'outlook.it', 'outlook.de', 'outlook.se',
  'yahoo.fr', 'yahoo.it', 'yahoo.de', 'yahoo.se', 'yahoo.co.uk',
  'yahoo.com.mx', 'yahoo.com.br', 'live.cl', 'live.it', 'live.fr',
  // 8.7r: variantes regionales de los mismos proveedores; sin esto daban el
  // aviso de "se parece a un dominio conocido".
  'yahoo.com.co', 'yahoo.com.pe', 'yahoo.com.ve', 'yahoo.cl',
  'outlook.cl', 'outlook.com.br', 'outlook.pt',
  'hotmail.cl', 'hotmail.com.br', 'live.com.mx', 'live.com.pt',
  'live.com.uy', // 8.7s
  'fibertel.com.ar', 'speedy.com.ar', 'arnet.com.ar', 'ciudad.com.ar',
  'telecentro.com.ar', 'uolsinectis.com.ar',
];

// Distancia de edición con transposición de letras vecinas ("gmial" → "gmail"
// cuenta 1).
function distanciaEdicion(a, b) {
  const d = [];
  for (let i = 0; i <= a.length; i += 1) d.push([i]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + costo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

// Primera etiqueta de un dominio: "gmail" en "gmail.com.ar".
function etiquetaDominio(dominio) {
  return dominio.split('.')[0];
}

// 8.7q (2026-10-07): ¿el dominio se parece a uno de los corregibles? Los
// dominios propios ("clinica.vet") no se parecen y pasan sin aviso. Se parece
// si:
//   - la etiqueta es la de un proveedor corregible con otra terminación
//     ("gmail.com.ar", "hotmail.net");
//   - la etiqueta está a una letra de la de un proveedor ("gmeil.con"), salvo
//     que sea la de un dominio válido ("mail.clinica.vet", "email.x.com");
//   - el dominio entero está a dos letras de un corregible ("gemial.com").
// Las dos últimas no se aplican a etiquetas de menos de 5 letras ("live"):
// "nike.com" quedaría a dos letras de "live.com".
function dominioParecido(dominio) {
  const etiqueta = etiquetaDominio(dominio);
  const etiquetasCorregibles = DOMINIOS_EMAIL_CORREGIBLES.map(etiquetaDominio);
  if (etiquetasCorregibles.includes(etiqueta)) return true;
  const esEtiquetaValida = DOMINIOS_EMAIL_VALIDOS.map(etiquetaDominio).includes(etiqueta);
  return DOMINIOS_EMAIL_CORREGIBLES.some((c) => {
    const etiquetaC = etiquetaDominio(c);
    if (etiquetaC.length < 5) return false;
    if (!esEtiquetaValida && distanciaEdicion(etiqueta, etiquetaC) === 1) return true;
    return distanciaEdicion(dominio, c) <= 2;
  });
}

// Revisa el dominio de un e-mail. Devuelve { estado, email, original, dominio }:
//   'vacio' | 'invalido' (no cumple EMAIL_VALIDO) | 'ok' (dominio conocido)
//   'corregido': el dominio está a una sola letra de exactamente un dominio
//                corregible; `email` trae el corregido.
//   'sospechoso': se parece a un dominio corregible, pero no se puede deducir
//                 cuál quiso escribir; `email` queda como llegó. Da aviso.
//   'desconocido': no se parece a ninguno (dominio propio); `email` queda como
//                  llegó, sin aviso.
function revisarEmail(valor) {
  const original = String(valor == null ? '' : valor).trim();
  if (!original) return { estado: 'vacio', email: '', original, dominio: '' };
  if (!EMAIL_VALIDO.test(original)) return { estado: 'invalido', email: original, original, dominio: '' };
  const arroba = original.lastIndexOf('@');
  const usuario = original.slice(0, arroba);
  const dominio = original.slice(arroba + 1).toLowerCase();
  if (DOMINIOS_EMAIL_CORREGIBLES.includes(dominio) || DOMINIOS_EMAIL_VALIDOS.includes(dominio)) {
    return { estado: 'ok', email: original, original, dominio };
  }
  const candidatos = DOMINIOS_EMAIL_CORREGIBLES.filter((c) => distanciaEdicion(dominio, c) === 1);
  if (candidatos.length === 1) {
    return { estado: 'corregido', email: `${usuario}@${candidatos[0]}`, original, dominio: candidatos[0] };
  }
  return { estado: dominioParecido(dominio) ? 'sospechoso' : 'desconocido', email: original, original, dominio };
}
// <<< EMAIL-PURO

// 8.7p: corrige el e-mail del tutor en el campo o avisa que hay que mirarlo.
// Se llama al precargar la filiación, al salir del campo y al enviar. Si el
// profesional vuelve a escribir un e-mail que ya se le corrigió, se respeta
// (queda solo el aviso): la corrección no insiste. 8.7q: un dominio que no se
// parece a ninguno conocido ('desconocido') ya no da aviso.
const emailsTutorYaCorregidos = new Set();

function revisarEmailTutor() {
  const campo = document.getElementById('tutor-email');
  const aviso = document.getElementById('aviso-email-tutor');
  if (!campo || !aviso) return;
  let revision = revisarEmail(campo.value);
  if (revision.estado === 'corregido' && emailsTutorYaCorregidos.has(revision.original.toLowerCase())) {
    revision = { ...revision, estado: 'sospechoso', email: revision.original, dominio: revision.original.split('@').pop() };
  }
  if (revision.estado === 'corregido') {
    emailsTutorYaCorregidos.add(revision.original.toLowerCase());
    campo.value = revision.email;
    aviso.textContent = `E-mail corregido: "${revision.original}" → "${revision.email}". Si el original estaba bien, volvé a escribirlo.`;
    aviso.hidden = false;
  } else if (revision.estado === 'sospechoso') {
    aviso.textContent = `Verificá el email del tutor: "${revision.dominio}" se parece a un dominio conocido, pero no es ninguno.`;
    aviso.hidden = false;
  } else {
    aviso.hidden = true;
  }
}

const campoEmailTutorRevision = document.getElementById('tutor-email');
if (campoEmailTutorRevision) campoEmailTutorRevision.addEventListener('change', revisarEmailTutor);

// ---------------------------------------------------------------------------
// 2. Bloque Filiación — precarga editable
// ---------------------------------------------------------------------------
// 8.7e (2026-10-01): los campos se editan con solo pararse adentro; ya no hay
// botón "Editar". bloqueFiliacionEditado pasa a true cuando el profesional
// cambia de verdad algún campo: la precarga (aplicarFiliacion) asigna .value
// sin disparar eventos, así que no lo activa.
let bloqueFiliacionEditado = false;

// ID de tutor de MyVete (segmento numérico de /customers/{id}). Este archivo
// corre en el origen del panel, no en MyVete, así que NO puede leerlo de la URL
// de MyVete: lo raspa el bookmarklet (launcher.js) y lo pasa como query param
// `?idTutor=` al abrir el panel, con respaldo dentro del payload del postMessage
// y dentro del hash `#data=` (ver Sección 2.bis). Viaja en el payload de salida
// como filiacion.tutor.id_myvete y es la clave de upsert prevista para la tabla
// `tutores`.
let idTutorMyVete = new URLSearchParams(window.location.search).get('idTutor') || null;

const bloqueFiliacion = document.getElementById('bloque-filiacion');
if (bloqueFiliacion) {
  const marcarFiliacionEditada = () => { bloqueFiliacionEditado = true; };
  bloqueFiliacion.addEventListener('input', marcarFiliacionEditada);
  bloqueFiliacion.addEventListener('change', marcarFiliacionEditada);
}

// >>> ESPECIE-PURO
// Única normalización de especie del panel (2026-12-29): la usan la filiación
// que llega de MyVete y el lector de PDF de EKG. Los demás módulos (EKG, eco,
// perfiles, clasificaciones) leen #paciente-especie, que solo tiene estos valores.
const SINONIMOS_ESPECIE = {
  canino: ['canino', 'canina', 'caninos', 'can', 'canis', 'canis familiaris', 'canis lupus familiaris', 'canine',
    'perro', 'perra', 'perros', 'perrito', 'perrita', 'dog', 'dogs'],
  felino: ['felino', 'felina', 'felinos', 'felis', 'felis catus', 'felis silvestris catus', 'feline',
    'gato', 'gata', 'gatos', 'gatito', 'gatita', 'cat', 'cats'],
};

// "  PERRA " -> 'canino' ; "Gato" -> 'felino' ; vacía o desconocida -> null
function normalizarEspecie(valor) {
  const limpio = String(valor == null ? '' : valor).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  return Object.keys(SINONIMOS_ESPECIE).find((especie) => SINONIMOS_ESPECIE[especie].includes(limpio)) || null;
}
// <<< ESPECIE-PURO

let especieConfirmada = false; // la eligió el profesional o llegó reconocida de MyVete

function mostrarAvisoEspecie(mensaje) {
  const aviso = document.getElementById('aviso-especie');
  aviso.textContent = mensaje || '';
  aviso.hidden = !mensaje;
}

// Especie que llega de MyVete. Si falta o no se reconoce, el campo queda sin
// elegir y con aviso (nunca se supone canino), salvo que ya esté confirmada.
function aplicarEspecie(valor) {
  const select = document.getElementById('paciente-especie');
  const especie = normalizarEspecie(valor);
  const recibida = String(valor == null ? '' : valor).trim();
  if (especie) {
    select.value = especie;
    especieConfirmada = true;
    mostrarAvisoEspecie(null);
  } else {
    if (especieConfirmada || (!recibida && select.value === '')) return;
    select.value = '';
    mostrarAvisoEspecie(recibida
      ? `MyVete informa "${recibida}", que el panel no reconoce. Elegí Canino o Felino si corresponde.`
      : 'MyVete no informó la especie. Elegí Canino o Felino.');
  }
  // El valor se fija sin evento 'change': hay que re-renderizar los perfiles.
  perfilActivo = null;
  renderizarPerfiles();
}

document.getElementById('paciente-especie').addEventListener('change', () => {
  especieConfirmada = true;
  mostrarAvisoEspecie(null);
});

// Limpia un peso entrante que puede llegar como número, o como string con
// coma decimal / unidad pegada ("28,5 kg", entorno ES/AR). Devuelve un string
// listo para un <input type="number"> (punto decimal, sin unidad) o null si
// no queda nada numérico tras la limpieza.
function sanitizarPeso(valorCrudo) {
  const limpio = String(valorCrudo).replace(',', '.').replace(/[^0-9.]/g, '');
  return limpio === '' ? null : limpio;
}

// Aviso "no se pudo traer el tutor automáticamente" (#aviso-tutor-auto en el
// bloque Filiación). El bookmarklet lo pide vía payload.tutorAutoFallo cuando ni
// la ficha del paciente ni la API /api/customers/{id} dieron los datos del
// tutor. Se arma con: enlace directo a la ficha del tutor en MyVete + el idTutor
// visible y un botón para copiarlo al portapapeles (así el médico lo pega en el
// buscador de MyVete en un paso).
function mostrarAvisoTutor(url, idTutor) {
  const aviso = document.getElementById('aviso-tutor-auto');
  if (!aviso) return;
  aviso.textContent = '';

  aviso.appendChild(
    document.createTextNode('No se pudieron obtener los datos del tutor automáticamente. '),
  );

  const destino = url || (idTutor ? `https://app.myvete.com/customers/${idTutor}` : null);
  if (destino) {
    const enlace = document.createElement('a');
    enlace.href = destino;
    enlace.target = '_blank';
    enlace.rel = 'noopener noreferrer';
    enlace.textContent = 'Abrir ficha del tutor en MyVete ↗';
    aviso.appendChild(enlace);
  }
  aviso.appendChild(
    document.createTextNode(' Completá nombre, teléfono y e-mail a mano.'),
  );

  if (idTutor) {
    aviso.appendChild(document.createElement('br'));
    aviso.appendChild(document.createTextNode('ID de tutor: '));
    const cod = document.createElement('code');
    cod.textContent = String(idTutor);
    aviso.appendChild(cod);

    const btnCopiar = document.createElement('button');
    btnCopiar.type = 'button';
    btnCopiar.className = 'btn-copiar-id';
    btnCopiar.textContent = 'Copiar ID';
    btnCopiar.addEventListener('click', () => {
      const marcarOk = () => {
        btnCopiar.textContent = '✓ Copiado';
        setTimeout(() => { btnCopiar.textContent = 'Copiar ID'; }, 1500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(String(idTutor)).then(marcarOk).catch(() => {
          copiarConSeleccion(cod);
          marcarOk();
        });
      } else {
        copiarConSeleccion(cod);
        marcarOk();
      }
    });
    aviso.appendChild(btnCopiar);
  }

  aviso.hidden = false;
}

// Fallback de copiado cuando navigator.clipboard no está disponible (iframe sin
// permiso, contexto no seguro): selecciona el <code> con el ID y usa execCommand.
function copiarConSeleccion(nodo) {
  try {
    const rango = document.createRange();
    rango.selectNodeContents(nodo);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(rango);
    document.execCommand('copy');
    sel.removeAllRanges();
  } catch (error) {
    /* si ni así se puede, el ID queda visible para copiar a mano */
  }
}

function ocultarAvisoTutor() {
  const aviso = document.getElementById('aviso-tutor-auto');
  if (aviso) {
    aviso.hidden = true;
    aviso.textContent = '';
  }
}

// Aplica un payload de filiación al formulario. Idempotente y por campo: solo
// pisa lo que llega con valor no nulo, así se puede llamar varias veces (1er
// mensaje con mascota + tutor de la página; 2do mensaje con el tutor raspado
// aparte) y desde varias fuentes (postMessage, hash `#data=`) sin pisar de más.
function aplicarFiliacion(payload, origen) {
  if (!payload) return;
  console.log(`MyVete Panel: filiación aplicada (${origen || '?'}) ->`, JSON.stringify(payload));

  const { tutor, mascota } = payload;

  // Respaldo del query param: si el bookmarklet no pudo poner el idTutor en la
  // URL (o el panel ya estaba abierto de antes), todavía llega dentro del payload.
  if (!idTutorMyVete && payload.idTutor != null) {
    idTutorMyVete = String(payload.idTutor);
  }

  if (tutor) {
    if (tutor.nombre != null) document.getElementById('tutor-nombre').value = tutor.nombre;
    if (tutor.telefono != null) document.getElementById('tutor-telefono').value = tutor.telefono;
    if (tutor.email != null) {
      document.getElementById('tutor-email').value = tutor.email;
      // 8.7p: el e-mail copiado de MyVete puede venir con el dominio mal
      // escrito. revisarEmailTutor es una function declaration (hoisted).
      revisarEmailTutor();
    }
    // Si llegó algún dato real del tutor (2do mensaje del bookmarklet, vía
    // fetch), cualquier aviso de "no se pudo traer" que hubiera queda obsoleto.
    if (tutor.nombre != null || tutor.telefono != null || tutor.email != null) {
      ocultarAvisoTutor();
    }
  }

  // El bookmarklet no pudo recuperar el tutor por ninguna vía automática (la
  // ficha del paciente no lo traía y el fetch a /customers/{id} dio 403 / rebotó
  // al home / la API interna no respondió). Se muestra el aviso con enlace
  // directo para que el médico lo abra en MyVete y complete los campos a mano.
  if (payload.tutorAutoFallo) {
    const idParaAviso = payload.idTutor != null ? String(payload.idTutor) : idTutorMyVete;
    mostrarAvisoTutor(payload.tutorUrl || null, idParaAviso);
  }

  if (mascota) {
    if (mascota.nombre != null) document.getElementById('paciente-nombre').value = mascota.nombre;
    aplicarEspecie(mascota.especie);
    if (mascota.raza != null) document.getElementById('paciente-raza').value = mascota.raza;

    const pesoRaw = mascota.pesoActual ?? mascota.peso;
    if (pesoRaw != null && pesoRaw !== '') {
      const pesoSanitizado = sanitizarPeso(pesoRaw);
      if (pesoSanitizado != null) document.getElementById('paciente-peso').value = pesoSanitizado;
    }
  }

  // Especie y peso se fijan sin evento: se recalcula la interpretación (Sección
  // 10) si ya está inicializada. Antes, los índices del eco, que dependen de la especie.
  actualizarEcoEspecie();
  if (typeof window.aplicarDefectosEspecie === 'function') window.aplicarDefectosEspecie();
  if (typeof window.recalcularClasificaciones === 'function') window.recalcularClasificaciones();
  if (typeof window.actualizarAutocompletadoEKG === 'function') window.actualizarAutocompletadoEKG();
  if (typeof window.actualizarAvisosPacienteEKG === 'function') window.actualizarAvisosPacienteEKG();
  if (typeof window.actualizarPresionFiliacion === 'function') window.actualizarPresionFiliacion();
  if (typeof window.actualizarEcoFiliacion === 'function') window.actualizarEcoFiliacion();
}

// Recepción de filiación raspada por el Bookmarklet de MyVete (modo iframe, o
// modo ventana cuando el navegador conserva el canal con el opener).
window.addEventListener('message', (evento) => {
  if (!evento.data || evento.data.type !== 'MYVETE_FILIACION') return;
  console.log('MyVete Panel: MYVETE_FILIACION recibido por postMessage.');
  aplicarFiliacion(evento.data.payload || {}, 'postMessage');
});

// ---------------------------------------------------------------------------
// 2.bis. Filiación por hash de URL — `#data=<JSON codificado>`
// ---------------------------------------------------------------------------
// El postMessage falla en el fallback de ventana nueva: MyVete bloquea el iframe
// por CSP/X-Frame-Options y, al abrir el panel con window.open, el canal con el
// opener no siempre sobrevive (bloqueadores, `noopener`, timing de carga). Para
// que la ventana nueva sea autosuficiente, el bookmarklet embute el payload en el
// fragmento de la URL (`...index.html?idTutor=123#data=%7B...%7D`). El fragmento
// NO viaja al servidor (no queda en logs de GitHub Pages) y lo lee el SPA acá.
// El 2do mensaje (tutor raspado aparte) sigue yendo por postMessage: si ese
// canal está vivo, completa; si no, el médico lo carga a mano.
function leerFiliacionDesdeHash() {
  try {
    const hash = window.location.hash || '';
    const marca = '#data=';
    if (hash.indexOf(marca) !== 0) return;

    const crudo = hash.slice(marca.length);
    if (!crudo) return;

    let json;
    try {
      json = decodeURIComponent(crudo);
    } catch {
      json = crudo; // por si ya venía sin codificar
    }
    const payload = JSON.parse(json);
    aplicarFiliacion(payload, 'hash #data=');

    // Limpia el fragmento para no re-aplicar datos viejos si el médico recarga
    // la pestaña, y para no dejar el payload a la vista en la barra de direcciones.
    try {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch (error) {
      window.location.hash = '';
    }
  } catch (error) {
    console.warn('MyVete Panel: no se pudo leer la filiación del hash #data=.', error);
  }
}

leerFiliacionDesdeHash();

// ---------------------------------------------------------------------------
// 3. Bloque Medicación — filas dinámicas con estado (continua/nueva/modificada)
// ---------------------------------------------------------------------------
const listaMedicacion = document.getElementById('lista-medicacion');
const plantillaFilaMedicamento = document.getElementById('plantilla-fila-medicamento');

const ETIQUETAS_ESTADO = {
  nueva: 'Nueva',
  modificada: 'Modificada',
};

// 8.7f (2026-10-02): el intervalo es un desplegable (lista de Marcelo, en este
// orden), sin opción elegida por defecto. El texto elegido viaja tal cual en
// payload.medicacion[].frecuencia. 8.7i (2026-10-03): 14 opciones.
const OPCIONES_INTERVALO = [
  'Cada 12 hs',
  'Cada 8 hs',
  'Cada 6 hs',
  'Cada 4 hs',
  'Dosis inyectable interpolada',
  'Todas las mañanas',
  'Todas las noches',
  'Todas las tardes',
  '2 veces al día',
  '3 veces al día',
  '4 veces al día',
  'Dosis única nocturna',
  'Lun, Mie y Vie solo dosis nocturna',
  'Lun y Jue solo dosis nocturna',
];

// Llena el <select> de intervalo. Un valor que no está en la lista (fila
// precargada de una consulta vieja, de cuando el campo era texto libre) se
// agrega como opción propia para no perderlo.
function poblarIntervalo(select, valor) {
  const agregar = (texto, etiqueta) => {
    const opcion = document.createElement('option');
    opcion.value = texto;
    opcion.textContent = etiqueta || texto;
    select.appendChild(opcion);
  };
  agregar('', '—');
  OPCIONES_INTERVALO.forEach((texto) => agregar(texto));
  if (valor && !OPCIONES_INTERVALO.includes(valor)) agregar(valor);
  select.value = valor || '';
}

function actualizarBadge(fila) {
  const badge = fila.querySelector('.estado-badge');
  const estado = fila.dataset.estado;
  if (estado === 'continua') {
    badge.hidden = true;
    return;
  }
  badge.hidden = false;
  badge.textContent = ETIQUETAS_ESTADO[estado] || estado;
}

// Estado completo de una fila (lo que hace falta para copiarla a la otra lista).
function leerFilaMedicamento(fila) {
  const campoDosis = fila.querySelector('.campo-dosis');
  const campoFrecuencia = fila.querySelector('.campo-frecuencia');
  return {
    medicamento: fila.querySelector('.campo-medicamento').textContent,
    dosis: campoDosis.value,
    frecuencia: campoFrecuencia.value,
    estado: fila.dataset.estado,
    eliminada: fila.dataset.eliminada === 'true',
    originalDosis: campoDosis.dataset.original,
    originalFrecuencia: campoFrecuencia.dataset.original,
  };
}

// Vuelca un estado sobre una fila ya creada, sin reemplazarla (no se pierde el
// foco ni el clic en curso). Los campos solo se pisan si cambiaron.
function aplicarFilaMedicamento(fila, datos) {
  const campoMedicamento = fila.querySelector('.campo-medicamento');
  const campoDosis = fila.querySelector('.campo-dosis');
  const campoFrecuencia = fila.querySelector('.campo-frecuencia');
  const btnEliminar = fila.querySelector('.btn-eliminar');

  if (campoMedicamento.textContent !== datos.medicamento) campoMedicamento.textContent = datos.medicamento;
  if (campoDosis.value !== datos.dosis) campoDosis.value = datos.dosis;
  if (campoFrecuencia.value !== datos.frecuencia) {
    // Intervalo fuera de la lista (consulta vieja): se agrega como opción propia.
    if (!Array.from(campoFrecuencia.options).some((opcion) => opcion.value === datos.frecuencia)) {
      const opcion = document.createElement('option');
      opcion.value = datos.frecuencia;
      opcion.textContent = datos.frecuencia;
      campoFrecuencia.appendChild(opcion);
    }
    campoFrecuencia.value = datos.frecuencia;
  }
  // Snapshot para detectar ediciones reales sobre filas "continua" (Sección 2.1
  // del contrato: "modificada" es la fila que existía y cuya dosis/frecuencia
  // se editó hoy — no basta con haber tocado el botón de editar).
  campoDosis.dataset.original = datos.originalDosis;
  campoFrecuencia.dataset.original = datos.originalFrecuencia;

  fila.dataset.estado = datos.estado;
  // 8.7e: "Eliminar" (✕) reemplaza al viejo estado "suspendida". La fila no
  // sale del DOM: queda marcada con data-eliminada (atenuada y tachada, sin
  // edición) y el mismo botón pasa a "Rehacer" (↺), que la deja como estaba,
  // con su estado y sus valores. Sin cartel de confirmación. leerMedicacion()
  // saltea las marcadas: no viajan en el payload ni existe un estado
  // "eliminado".
  if (datos.eliminada) {
    fila.dataset.eliminada = 'true';
  } else {
    delete fila.dataset.eliminada;
  }
  campoDosis.disabled = datos.eliminada;
  campoFrecuencia.disabled = datos.eliminada;
  campoMedicamento.contentEditable = !datos.eliminada && datos.estado === 'nueva' ? 'true' : 'false';
  btnEliminar.textContent = datos.eliminada ? '↺' : '✕';
  btnEliminar.title = datos.eliminada ? 'Rehacer (recuperar el medicamento)' : 'Eliminar medicamento';
  btnEliminar.setAttribute('aria-label', datos.eliminada ? 'Rehacer' : 'Eliminar');

  actualizarBadge(fila);
}

function crearFilaMedicamento({
  medicamento = '', dosis = '', frecuencia = '', estado = 'nueva',
  eliminada = false, originalDosis = dosis, originalFrecuencia = frecuencia,
} = {}) {
  const fragmento = plantillaFilaMedicamento.content.cloneNode(true);
  const fila = fragmento.querySelector('.fila-medicamento');
  const campoMedicamento = fila.querySelector('.campo-medicamento');
  const campoDosis = fila.querySelector('.campo-dosis');
  const campoFrecuencia = fila.querySelector('.campo-frecuencia');
  const btnEliminar = fila.querySelector('.btn-eliminar');

  poblarIntervalo(campoFrecuencia, frecuencia);

  // El nombre es una sola línea: Enter pasa a la dosis en vez de cortar renglón.
  campoMedicamento.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Enter') return;
    evento.preventDefault();
    campoDosis.focus();
  });
  campoDosis.readOnly = estado !== 'nueva';

  // 8.7e: la dosis se edita con solo pararse adentro (clic o Tab), sin botón
  // de editar. El intervalo es un <select> (8.7f): siempre se puede cambiar.
  campoDosis.addEventListener('focus', () => { campoDosis.readOnly = false; });

  const marcarSiModificada = () => {
    if (fila.dataset.estado !== 'continua') return;
    const cambioDosis = campoDosis.value !== campoDosis.dataset.original;
    const cambioFrecuencia = campoFrecuencia.value !== campoFrecuencia.dataset.original;
    if (cambioDosis || cambioFrecuencia) {
      fila.dataset.estado = 'modificada';
      actualizarBadge(fila);
    }
  };
  campoDosis.addEventListener('blur', marcarSiModificada);
  campoFrecuencia.addEventListener('change', marcarSiModificada);

  btnEliminar.addEventListener('click', () => {
    const actual = leerFilaMedicamento(fila);
    aplicarFilaMedicamento(fila, { ...actual, eliminada: !actual.eliminada });
  });

  aplicarFilaMedicamento(fila, {
    medicamento, dosis, frecuencia, estado, eliminada, originalDosis, originalFrecuencia,
  });
  return fila;
}

// 8.7i: la lista se muestra dos veces, en "Tratamiento crónico" y dentro de
// "Indicaciones". Es una sola lista: cada cambio en una (agregar, editar,
// eliminar, rehacer) se copia fila por fila a la otra. `focusout` cubre el paso
// a "modificada", que se decide al salir de la dosis.
const listaMedicacionIndicaciones = document.getElementById('lista-medicacion-indicaciones');
const LISTAS_MEDICACION = [listaMedicacion, listaMedicacionIndicaciones].filter(Boolean);

function espejarMedicacion(origen) {
  const filas = Array.from(origen.children);
  LISTAS_MEDICACION.filter((lista) => lista !== origen).forEach((destino) => {
    filas.forEach((fila, i) => {
      const datos = leerFilaMedicamento(fila);
      if (destino.children[i]) aplicarFilaMedicamento(destino.children[i], datos);
      else destino.appendChild(crearFilaMedicamento(datos));
    });
  });
}

LISTAS_MEDICACION.forEach((lista) => {
  ['input', 'change', 'click', 'focusout'].forEach((tipo) => {
    lista.addEventListener(tipo, () => espejarMedicacion(lista));
  });
});

[
  ['btn-agregar-medicamento', listaMedicacion],
  ['btn-agregar-medicamento-indicaciones', listaMedicacionIndicaciones],
].forEach(([idBoton, lista]) => {
  const boton = document.getElementById(idBoton);
  if (!boton || !lista) return;
  boton.addEventListener('click', () => {
    const fila = crearFilaMedicamento({ estado: 'nueva' });
    lista.appendChild(fila);
    espejarMedicacion(lista);
    fila.querySelector('.campo-medicamento').focus();
  });
});

// Las filas eliminadas (data-eliminada, a la espera de un posible "Rehacer")
// no se envían. Se lee una sola de las dos listas: son iguales.
function leerMedicacion() {
  return Array.from(
    listaMedicacion.querySelectorAll('.fila-medicamento:not([data-eliminada="true"])'),
  ).map((fila) => ({
    medicamento: fila.querySelector('.campo-medicamento').textContent.trim(),
    dosis: fila.querySelector('.campo-dosis').value.trim(),
    frecuencia: fila.querySelector('.campo-frecuencia').value.trim(),
    estado: fila.dataset.estado,
  }));
}

// ---------------------------------------------------------------------------
// 4. (libre) — el "Apéndice Métrico" / MAPEO_METRICAS / leerBloqueMetrico se
//     eliminó el 2026-09-08 al unificar todo el eco en un solo bloque. Las
//     métricas de ecocardiograma viven ahora en la Sección 8
//     (leerBloqueEcocardiografia → payload.datos_ecocardiografia) y las de
//     electrocardiograma en la 8.bis (leerEstudiosEKG → payload.datos_ekg). El viejo
//     payload.bloque_metrico ya no se emite. La columna `metricas` de
//     atenciones_cardiologia se eliminó en el Sprint 8 (Prompt 2a): las
//     constantes viajan ahora en payload.examen_clinico (Sección 9).
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 5. Consolidación del Payload Final
// ---------------------------------------------------------------------------
function consolidarPayloadFinal() {
  return {
    profesional_id: window.profesionalActual?.profesional_id || null,
    profesional: window.profesionalActual || null,
    filiacion: {
      tutor: {
        id_myvete: idTutorMyVete,
        nombre: document.getElementById('tutor-nombre').value.trim(),
        telefono: document.getElementById('tutor-telefono').value.trim() || null,
        email: document.getElementById('tutor-email').value.trim() || null,
      },
      mascota: {
        nombre: document.getElementById('paciente-nombre').value.trim(),
        especie: document.getElementById('paciente-especie').value || null,
        raza: document.getElementById('paciente-raza').value.trim() || null,
        peso: document.getElementById('paciente-peso').value === '' ? null : Number(document.getElementById('paciente-peso').value),
      },
      editado: bloqueFiliacionEditado,
    },
    // Consulta + examen clínico (Sprint 8.0). Reemplaza al viejo
    // payload.consulta: n8n (Prompt 2c) mapea cada clave a su columna de
    // atenciones_cardiologia. leerExamenClinico está en la Sección 9 (hoisted).
    examen_clinico: leerExamenClinico(),
    medicacion: leerMedicacion(),
    // Descripción morfológica (Sección 9.bis): una fila por opción, con el formato de
    // docs/APRENDIZAJE-DESCRIPCIONES-PATRONES.md, o null. n8n la imprime y la guarda (v90).
    descripciones: leerDescripcionMorfologica(),
    // Bloque para la tabla Supabase `datos_ecocardiografia` (Sección 8). Objeto
    // con todas las columnas de COLUMNAS_DATOS_ECO (null las vacías) o null si no se cargó ningún dato;
    // n8n lo inserta recién después de crear la atención, con atencion_id = id
    // de esa atención. leerBloqueEcocardiografia / leerEstudiosEKG son function
    // declarations (hoisted): disponibles aunque se definan más abajo.
    datos_ecocardiografia: leerBloqueEcocardiografia(),
    // Filas para la tabla Supabase `datos_ekg` (Sección 8.bis), una por estudio
    // (PDF o carga manual), o null. n8n las guarda y arma la sección del informe.
    datos_ekg: leerEstudiosEKG(),
    // Páginas de trazado (JPEG en base64) que n8n agrega al final del PDF del
    // informe, o null. No se guardan en ninguna tabla ni almacenamiento.
    trazados_ekg: leerTrazadosEKG(),
    // Presión arterial (Sección 8.ter): la fila de la tabla `datos_presion`, o
    // null. Es el único camino: examen_clinico no lleva PAS/PAM/PAD.
    datos_presion: leerDatosPresion(),
    // Bloque original del PDF de presión (JPEG en base64) que n8n agrega al final
    // del informe, antes del trazado EKG, o null. No se guarda en ningún lado.
    bloques_presion: leerBloquesPresion(),
    // Imágenes elegidas del PDF de eco (JPEG en base64) que n8n agrega al final del
    // informe, después del trazado EKG, o null (Sección 8.a). No se guardan en
    // ninguna tabla ni almacenamiento.
    imagenes_eco: leerImagenesElegidasEco(),
  };
}

window.consolidarPayloadFinal = consolidarPayloadFinal;

// ---------------------------------------------------------------------------
// 6. Envío del formulario — Fase 2: POST directo al webhook de n8n
// ---------------------------------------------------------------------------
// Workflow "MYVETE - Ingesta" (id lkOwTFmVTZu7EMoU, path "ingesta-filiacion")
// — ver n8n/README.md. El id 5gGWXOjY2BBOAfuw es el backup ("MYVETE - Ingesta
// (CORE) [BACKUP - NO TOCAR]", inactivo, path "ingesta-filiacion-v4"), no el
// workflow que atiende esta URL. El nodo
// "IA - Estructurar Anamnesis" (31/07/2026) devuelve el borrador en la clave
// `borrador_medico` de la respuesta del webhook.
const WEBHOOK_URL_N8N = 'https://echevanest.app.n8n.cloud/webhook/ingesta-filiacion';

// EMAIL_VALIDO y la corrección de dominios (8.7p) están en la Sección 1.bis.

const btnSubmitFormulario = document.getElementById('btn-submit-formulario');
const avisoFormulario = document.getElementById('aviso-formulario');
const bloqueResumen = document.getElementById('bloque-resumen');
const resumenClinicoTexto = document.getElementById('resumen-clinico-texto');

function mostrarAviso(mensaje) {
  avisoFormulario.textContent = mensaje;
  avisoFormulario.hidden = false;
}

function mostrarBorradorMedico(borradorMedico) {
  if (!bloqueResumen || !resumenClinicoTexto || !borradorMedico) return;
  if (typeof borradorMedico === 'string') {
    try {
      resumenClinicoTexto.value = JSON.stringify(JSON.parse(borradorMedico), null, 2);
    } catch {
      resumenClinicoTexto.value = borradorMedico;
    }
  } else {
    resumenClinicoTexto.value = JSON.stringify(borradorMedico, null, 2);
  }
  bloqueResumen.hidden = false;
}

if (btnSubmitFormulario) {
  const textoOriginalBoton = btnSubmitFormulario.textContent;

  btnSubmitFormulario.addEventListener('click', async () => {
    // Alcanza con el diagnóstico de lista o con el dictado (8.7i).
    if (!leerDiagnostico()) {
      mostrarAviso('Completá el diagnóstico antes de enviar la consulta.');
      // El diagnóstico está dentro de "Interpretación diagnóstica": si el
      // bloque está cerrado, se abre para que se vea qué falta.
      const bloqueDiagnostico = document.getElementById('bloque-interpretacion');
      if (bloqueDiagnostico) bloqueDiagnostico.open = true;
      return;
    }

    const faltaEKG = pendienteEKG();
    if (faltaEKG) {
      mostrarAviso(faltaEKG);
      document.getElementById('bloque-ekg').open = true;
      return;
    }

    const faltaPresion = pendientePresion();
    if (faltaPresion) {
      mostrarAviso(faltaPresion);
      document.getElementById('zona-presion').scrollIntoView({ block: 'center' });
      return;
    }

    const faltaEco = pendienteEco();
    if (faltaEco) {
      mostrarAviso(faltaEco);
      document.getElementById('bloque-ecocardiografia').open = true;
      return;
    }

    // 8.7h: un e-mail mal formado no se envía a n8n (el informe no podría
    // salir). Vacío sí se permite: tutor sin e-mail, informe sin mail.
    const campoEmailTutor = document.getElementById('tutor-email');
    // 8.7p: por si el campo nunca perdió el foco, se revisa antes de leerlo.
    revisarEmailTutor();
    const emailTutor = campoEmailTutor.value.trim();
    if (emailTutor && !EMAIL_VALIDO.test(emailTutor)) {
      mostrarAviso('El e-mail del tutor no tiene un formato válido (ej: juan@mail.com). Corregilo, o dejalo vacío para enviar sin mail al tutor.');
      campoEmailTutor.focus();
      return;
    }
    avisoFormulario.hidden = true;

    if (!window.profesionalActual?.profesional_id) {
      mostrarAviso('Necesitás identificarte antes de enviar.');
      abrirModalProfesional();
      return;
    }

    if (!WEBHOOK_URL_N8N) {
      mostrarAviso('Falta configurar WEBHOOK_URL_N8N en app.js — todavía no hay workflow publicado en n8n.');
      console.log('Payload consolidado (no enviado, sin webhook configurado):', consolidarPayloadFinal());
      return;
    }

    if (!(await confirmarConservada())) {
      mostrarAviso('Elegí si catalogar u omitir la clasificación ACVIM / MINE 2 antes de enviar.');
      return;
    }

    // Segundo aviso si el PDF de presión o el de eco parecen de otro paciente:
    // cancelar deja todo como está; confirmar envía, con el anexo incluido.
    if (!(await confirmarPresion())) return;
    if (!(await confirmarEco())) return;

    const payload = consolidarPayloadFinal();
    btnSubmitFormulario.disabled = true;
    btnSubmitFormulario.textContent = 'Enviando...';

    try {
      const respuesta = await fetch(WEBHOOK_URL_N8N, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!respuesta.ok) throw new Error(`n8n respondió ${respuesta.status}`);

      const datos = await respuesta.json();
      mostrarBorradorMedico(datos.borrador_medico);

      btnSubmitFormulario.textContent = 'Informe enviado';
      const destinoRetorno = destinoBookmarklet();
      if (destinoRetorno) {
        destinoRetorno.postMessage({ type: 'MYVETE_SUBMIT_OK' }, '*');
      }
    } catch (error) {
      console.error('Error al enviar a n8n:', error);
      console.log('Payload consolidado (no se pudo enviar):', payload);
      mostrarAviso('Error de conexión con n8n — el payload quedó impreso en la consola para no perder la carga.');
      btnSubmitFormulario.disabled = false;
      btnSubmitFormulario.textContent = textoOriginalBoton;
    }
  });
}

// ---------------------------------------------------------------------------
// 7. Dictado por voz — Web Speech API nativa (INFORME_CODE Sección B, 28/07/2026)
// ---------------------------------------------------------------------------
// Sin librerías nuevas: usa el reconocimiento de voz nativo del navegador.
// Un botón .btn-dictado por campo (data-target = id del textarea). Solo uno
// puede estar escuchando a la vez; al iniciar uno se apaga el anterior. El
// texto reconocido se concatena al final del campo, nunca borra lo existente.
const ReconocimientoVoz = window.SpeechRecognition || window.webkitSpeechRecognition;
let dictadoActivo = null; // { recognition, boton }

function detenerDictadoActivo() {
  if (dictadoActivo) dictadoActivo.recognition.stop();
}

function prepararBotonDictado(boton) {
  if (!ReconocimientoVoz) {
    boton.disabled = true;
    boton.title = 'Dictado por voz no soportado en este navegador';
    return;
  }

  const campo = document.getElementById(boton.dataset.target);
  if (!campo) return;

  const textoOriginalBoton = boton.textContent;

  boton.addEventListener('click', () => {
    const eraElActivo = dictadoActivo && dictadoActivo.boton === boton;
    detenerDictadoActivo();
    if (eraElActivo) return; // click sobre el propio botón activo = apagar

    const recognition = new ReconocimientoVoz();
    recognition.lang = 'es-AR';
    recognition.continuous = true;
    recognition.interimResults = true;

    let textoBase = campo.value + (campo.value && !/\s$/.test(campo.value) ? ' ' : '');

    // En cada evento 'result' se recorre solo el tramo nuevo (desde
    // resultIndex): los tramos ya marcados isFinal se suman una única vez a
    // textoBase (commit definitivo, no se vuelven a tocar); el tramo interino
    // (todavía no confirmado por el motor) se recalcula entero en cada evento
    // y se pisa sobre sí mismo al final de campo.value — así se ve la
    // transcripción en vivo sin duplicar ni perder el texto ya confirmado.
    recognition.addEventListener('result', (evento) => {
      let textoInterino = '';
      for (let i = evento.resultIndex; i < evento.results.length; i += 1) {
        const resultado = evento.results[i];
        if (resultado.isFinal) {
          textoBase += `${resultado[0].transcript.trim()} `;
        } else {
          textoInterino += resultado[0].transcript;
        }
      }
      campo.value = textoBase + textoInterino;
      campo.classList.toggle('campo-dictado-interino', textoInterino.trim() !== '');
    });

    recognition.addEventListener('error', (evento) => {
      console.error('Error de dictado por voz:', evento.error);
    });

    recognition.addEventListener('end', () => {
      // Al cortar el reconocimiento, cualquier resto interino sin confirmar
      // se descarta del DOM: el campo vuelve a valer exactamente textoBase
      // (lo que sí llegó a isFinal), para que no quede una frase a mitad
      // transcribir pegada en el textarea.
      campo.value = textoBase;
      campo.classList.remove('campo-dictado-interino');
      campo.classList.remove('campo-dictado-activo');
      boton.textContent = textoOriginalBoton;
      boton.classList.remove('btn-dictado-activo');
      if (dictadoActivo && dictadoActivo.boton === boton) dictadoActivo = null;
    });

    dictadoActivo = { recognition, boton };
    boton.textContent = '🔴 Escuchando...';
    boton.classList.add('btn-dictado-activo');
    campo.classList.add('campo-dictado-activo');
    recognition.start();
  });
}
document.querySelectorAll('.btn-dictado').forEach(prepararBotonDictado);

// ---------------------------------------------------------------------------
// 8. Datos Ecocardiográficos — extracción de PDF + bloque `datos_ecocardiografia`
// ---------------------------------------------------------------------------
// Sustituye al "MÓDULO DE PRUEBA" que estaba sin comitear. Dos responsabilidades:
//
//  a) Extraer valores del PDF del ecocardiograma (PDF.js ya cargado en
//     index.html) con heurística de regex y AUTOLLENAR los campos #eco-* del
//     bloque "Datos Ecocardiográficos". El PDF prellena, el profesional revisa
//     y corrige con solo pararse en el campo (8.7e, 2026-10-01: ya no hay que
//     habilitarlos), después envía. El botón "Mostrar campos vacíos" solo
//     decide si se ven los campos sin valor.
//
//  b) leerBloqueEcocardiografia(): arma el objeto con TODAS las columnas de la
//     tabla Supabase `datos_ecocardiografia` (menos atencion_id/created_at, que
//     los pone la base y n8n). Las columnas sin campo en la UI, o con el campo
//     vacío, viajan como null. consolidarPayloadFinal() lo agrega como
//     payload.datos_ecocardiografia (o null si no se cargó ningún dato).
//
// El id de cada input de dato es EXACTAMENTE `eco-<nombre_de_columna>`, así el
// mapeo UI → columna es directo y no hay una segunda tabla de nombres.
//
// Unidades (la tabla es `numeric` sin unidad): TODAS las lineales en mm (8.7d,
// 2026-10-01: antes las de Modo M iban en cm; el extractor convierte cm → mm),
// fracciones en %, TODAS las velocidades en cm/s (el extractor convierte
// m/s → cm/s; decisión 8.7, 2026-09-28), tiempos en ms, gradientes en mmHg.
// Se muestra y se guarda en esas unidades; los cálculos convierten por dentro
// (lineales a cm en calcularIndicesEco, velocidades a m/s en la Sección 10).
// Es una convención elegida acá, no un dato del schema.
//
// Correcciones ya incorporadas del módulo previo: separador sigla/número
// opcional; unidad capturada dentro del regex (grupo 2) con ventana corta de
// respaldo (5 chars) para no cruzar al campo siguiente; coma decimal; "%"
// opcional en FE/FS; límite de palabra (\b) antes de cada sigla.

// Columnas reales de public.datos_ecocardiografia (introspección 2026-09-08),
// sin atencion_id ni created_at. El orden es el de la tabla.
const COLUMNAS_DATOS_ECO = [
  'sivd', 'sivs', 'dvid', 'dvs', 'ppvid', 'ppvis',
  'fe_modom', 'fs_modom',
  'volumen_fdi_modom', 'volumen_fsi_modom', 'volumen_si_modom', 'gasto_cardiaco_modom',
  'masa_vi', 'indice_masa_vi', 'masa_vi_peso', 'mvcf', 'epr', 'tiempo_eyectivo',
  'fe_simpson',
  'volumen_ai_simp_simpson',
  'volumen_vi_fd_simpson', 'volumen_vi_fs_simpson',
  'ai_lineal', 'ao_lineal', 'ai_ao_lineal', 'ai_ao_area',
  'vmax_ao', 'gp_ao', 'vti_ao', 'thp_ao',
  'vmax_pulmonar', 'gp_pulmonar',
  'vmax_mitral', 'gp_mitral',
  'velocidad_e_mitral', 'velocidad_a_mitral', 'relacion_ea_mitral',
  'vmax_tricuspideo', 'gp_tricuspideo',
  'velocidad_e_tricuspideo', 'velocidad_a_tricuspideo', 'relacion_ea_tricuspideo',
  'mapse', 'tapse', 'fa_atrial',
  'vp_ap', 'ao_ap', 'dapd', 'dvccd',
  'efusion_pericardica', 'efusion_pleural', 'patron_llenado_vi', 'observaciones',
  'dvid_indexado', 'dvs_indexado', 'sivd_indexado', 'sivs_indexado',
  'ppvid_indexado', 'ppvis_indexado',
  'ai_indexado', 'ao_indexado', 'masa_vi_indexada', 'volumen_ai_indexado',
  'volumen_fdi_indexado', 'volumen_fsi_indexado', 'volumen_si_indexado', 'gasto_cardiaco_indexado',
  'volumen_vi_fd_indexado', 'volumen_vi_fs_indexado',
  // 8.7a-bis (2026-09-28): flujo pulmonar (at/et en ms, vel. en cm/s) y VD (mm).
  // Las 5 columnas de clasificación (acvim_estadio, mine2_puntaje,
  // mine2_clasificacion, hp_gradiente, hp_clasificacion) quedaron deprecadas en
  // 8.7a y ya no se envían: la interpretación viaja en payload.examen_clinico.
  'at_pulmonar', 'et_pulmonar', 'at_et_pulmonar', 'vel_regurg_pulmonar',
  'dvdd', 'dvds', 'plvdd', 'plvds',
];

// Columnas `text` de la tabla (el resto son `numeric`).
const COLUMNAS_DATOS_ECO_TEXTO = new Set([
  'efusion_pericardica', 'efusion_pleural', 'patron_llenado_vi', 'observaciones',
]);

// >>> PARSER-ECO-PURO
// Heurística PDF → columna. `unidad` es la de DESTINO: 'mm' dispara conversión
// desde cm (todas las lineales se guardan en mm) y 'cm/s' desde m/s (todas las
// velocidades se guardan en cm/s); el resto se toma tal cual.
// `siglas` alimenta el fallback cuando el regex principal no matchea.
const MAPEO_EXTRACCION_PDF = [
  { columna: 'dvid', siglas: ['DIVId', 'LVIDd', 'LVEDD', 'DVId', 'DVI'],
    regex: /\b(?:DIVId|LVIDd|LVEDD|DVId|DVI)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)?/i, unidad: 'mm' },
  { columna: 'dvs', siglas: ['DIVIs', 'LVIDs', 'LVESD', 'DVIs', 'DVS'],
    regex: /\b(?:DIVIs|LVIDs|LVESD|DVIs|DVS)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)?/i, unidad: 'mm' },
  { columna: 'sivd', siglas: ['SIVd', 'IVSd'],
    regex: /\b(?:SIVd|IVSd)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)?/i, unidad: 'mm' },
  { columna: 'sivs', siglas: ['SIVs', 'IVSs'],
    regex: /\b(?:SIVs|IVSs)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)?/i, unidad: 'mm' },
  { columna: 'ppvid', siglas: ['PPVId', 'LVPWd'],
    regex: /\b(?:PPVId|LVPWd)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)?/i, unidad: 'mm' },
  { columna: 'ppvis', siglas: ['PPVIs', 'LVPWs'],
    regex: /\b(?:PPVIs|LVPWs)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)?/i, unidad: 'mm' },
  { columna: 'fe_modom', siglas: ['FE(Teich)', 'EF(Teich)', 'FE', 'EF'],
    regex: /\b(?:FE\(Teich\)|EF\(Teich\)|FE|EF)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(%)?/i, unidad: '%' },
  { columna: 'fs_modom', siglas: ['FS(Teich)', 'FS'],
    regex: /(?:%\s*)?\b(?:FS\(Teich\)|FS)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(%)?/i, unidad: '%' },
  { columna: 'fe_simpson', siglas: ['FE Simpson', 'EF Simpson', 'Simpson'],
    regex: /\b(?:FE|EF)\s*\(?\s*Simpson\s*\)?\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(%)?/i, unidad: '%' },
  // Igual que la aorta (abajo): el diámetro, nunca un cociente, y sin respaldo por siglas.
  { columna: 'ai_lineal', siglas: [],
    regex: /(?:^|[^\/\s])\s*\b(?:Di[áa]metro\s+AI|(?:AI|LA)(?:\s+Diam)?)\s*[:=]?\s*(\d+(?:[.,]\d+)?)(?!\d|[.,]\d|\s*(?:c?m\/s|mmHg|%))\s*(mm|cm)?/i, unidad: 'mm' },
  // Solo el diámetro: ni un cociente ("LA/Ao 1.06", "LA Diam/Ao Diam : 1.63") ni una
  // velocidad ("Vmax Ao: 1 m/s"). Sin `siglas`: el respaldo no distingue esos casos, y
  // un campo vacío es mejor que un cociente guardado como milímetros.
  { columna: 'ao_lineal', siglas: [],
    regex: /(?:^|[^\/\s])\s*\b(?:Di[áa]metro\s+aorta|Ao(?:\s+Root)?(?:\s+Diam)?)\s*[:=]?\s*(\d+(?:[.,]\d+)?)(?!\d|[.,]\d|\s*(?:c?m\/s|mmHg|%))\s*(mm|cm)?/i, unidad: 'mm' },
  { columna: 'ai_ao_lineal', siglas: ['AI/Ao', 'LA/Ao'],
    regex: /\b(?:(?:AI|LA)(?:\s+Diam)?\s*\/\s*Ao(?:\s+Diam)?|Relaci[óo]n\s+AI\s*\/?\s*Ao)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i, unidad: null },
  // "E Vel VM" = formato Mindray (FORMATOS-ECO.md §2.1), en cm/s.
  { columna: 'velocidad_e_mitral', siglas: ['E Vel VM', 'Onda E', 'Vel E', 'E mitral'],
    regex: /\b(?:E\s*Vel\.?\s*(?:VM|MV)|Onda\s*E|Vel\.?\s*E|E\s*mitral|Vmax\s*E)\b\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(cm\/s|m\/s)?/i, unidad: 'cm/s' },
  // Campos que venían del "Apéndice Métrico" y no estaban ya arriba (2026-09-08).
  { columna: 'ai_ao_area', siglas: ['AI/Ao area', 'AI/Ao área', 'LA/Ao area'],
    regex: /\b(?:AI|LA)\s*\/\s*Ao\s*(?:\(?\s*[áa]rea\s*\)?|2D)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i, unidad: null },
  { columna: 'dvid_indexado', siglas: ['LVIDDN', 'LVIDdN', 'DVIDn', 'LVIDDn'],
    regex: /\bLVID[dD]?\s*[nN]\b\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i, unidad: null },
  { columna: 'volumen_ai_indexado', siglas: ['LAVI', 'LAV Index', 'LAV indexado'],
    regex: /\bLAVI\b\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(ml\/kg)?/i, unidad: null },
];

// "25,2" -> 25.2 ; "1.42" -> 1.42 ; basura -> NaN
function ecoANumero(valorCrudo) {
  if (valorCrudo == null) return NaN;
  return parseFloat(String(valorCrudo).replace(',', '.'));
}

// Devuelve el número ya en la unidad de destino, o null si no es numérico.
// Si la unidad no se detectó, se ASUME que ya viene en la de destino (RIESGO:
// un valor real en cm sin unidad explícita queda 10x más chico — no hay forma
// fiable de saberlo solo del texto). Excepción para velocidades: sin unidad y
// < 10 se toma como m/s (una velocidad cardíaca en cm/s no baja de 10; en m/s
// casi nunca pasa de 7).
function ecoNormalizarValor(valorCrudo, unidadDetectada, unidadDestino) {
  const num = ecoANumero(valorCrudo);
  if (isNaN(num)) return null;
  const u = String(unidadDetectada || '').toLowerCase();
  if (u === 'cm' && unidadDestino === 'mm') return Math.round(num * 10 * 1000) / 1000;
  if (unidadDestino === 'cm/s' && (u === 'm/s' || (u === '' && num < 10))) {
    return Math.round(num * 100 * 1000) / 1000;
  }
  return num;
}

function ecoEscaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function ecoExtraerPorRegex(texto, config) {
  let match = texto.match(config.regex);

  // Fallback: sigla suelta, separador y unidad opcionales.
  if (!match) {
    for (const sigla of config.siglas) {
      const rf = new RegExp(
        ecoEscaparRegex(sigla) + '\\s*[:=]?\\s*(\\d+(?:[.,]\\d+)?)\\s*(mm|cm|%|m\\/s|cm\\/s)?',
        'i',
      );
      match = texto.match(rf);
      if (match) break;
    }
  }

  if (!match) return null;

  // Unidad: la del propio match; si no vino, ventana corta (5 chars) pegada al
  // final del número.
  let unidad = match[2];
  if (!unidad && typeof match.index === 'number') {
    const cola = texto.slice(match.index + match[0].length, match.index + match[0].length + 5);
    const m2 = cola.match(/^\s*(mm|cm|%|m\/s|cm\/s)/i);
    if (m2) unidad = m2[1];
  }

  return ecoNormalizarValor(match[1], unidad, config.unidad);
}

// Recorre MAPEO_EXTRACCION_PDF y devuelve { <columna>: number|null }.
function extraerDatosEcocardiografia(texto) {
  const resultados = {};
  for (const config of MAPEO_EXTRACCION_PDF) {
    resultados[config.columna] = ecoExtraerPorRegex(texto, config);
  }
  return resultados;
}

// Algunos equipos exportan el eco y el electrocardiograma en un mismo PDF: si hay
// al menos dos medidas lineales de eco, no es un EKG solo.
const COLUMNAS_FIRMA_ECO = ['sivd', 'sivs', 'dvid', 'dvs', 'ppvid', 'ppvis', 'ai_lineal', 'ao_lineal'];
function ecoTraeMedidas(datos) {
  return COLUMNAS_FIRMA_ECO.filter((columna) => datos[columna] != null).length >= 2;
}
// <<< PARSER-ECO-PURO

// Vuelca lo extraído en los inputs #eco-<columna> (solo los no-null que tengan
// campo). Devuelve cuántos campos se llenaron.
function autollenarCamposEco(datos) {
  let llenos = 0;
  for (const [columna, valor] of Object.entries(datos)) {
    const campo = document.getElementById(`eco-${columna}`);
    if (!campo || valor == null) continue;
    campo.value = valor;
    llenos += 1;
  }
  return llenos;
}

// Objeto con todas las columnas de datos_ecocardiografia (null las vacías). Texto
// se manda trim; numéricos con Number (coma → punto). Devuelve null si no hay
// ni un dato cargado, para que n8n no inserte una fila vacía.
function leerBloqueEcocardiografia() {
  const obj = {};
  let algunDato = false;
  for (const columna of COLUMNAS_DATOS_ECO) {
    const campo = document.getElementById(`eco-${columna}`);
    const crudo = campo && !campo.disabled ? String(campo.value).trim() : '';
    if (crudo === '') {
      obj[columna] = null;
      continue;
    }
    if (COLUMNAS_DATOS_ECO_TEXTO.has(columna)) {
      obj[columna] = crudo;
    } else {
      const n = Number(crudo.replace(',', '.'));
      obj[columna] = Number.isFinite(n) ? n : null;
    }
    if (obj[columna] != null) algunDato = true;
  }
  return algunDato ? obj : null;
}

// --- Índices calculados a partir de las medidas y el peso ------------------
// Ampliado 2026-09-08 (antes solo dvid_indexado / volumen_ai_indexado /
// masa_vi_indexada). Cuando están los valores crudos necesarios se derivan:
//
//  · Índices por peso (Cornell 2004, crudo / peso^exp con EXPONENTE PROPIO de
//    cada parámetro — ver CORNELL_EXP): dvid_indexado, dvs_indexado,
//    sivd_indexado, sivs_indexado, ppvid_indexado, ppvis_indexado, ai_indexado,
//    ao_indexado.
//  · volumen_ai_indexado = volumen_ai_simp_simpson / peso   (LAVI, mL/kg).
//  · masa_vi (Devereux modif.) = 1.04·((dvid+sivd+ppvid)^3 − dvid^3) + 0.6
//    (en gato, sin el + 0.6: decisión de Marcelo, 2027-01-01)
//    — solo con dvid, sivd y ppvid; pisa el campo (no hay extracción de masa_vi
//    del PDF). Si faltan los 3 linelares, el campo queda para carga manual.
//  · masa_vi_indexada = indice_masa_vi = masa_vi / BSA (g/m²),
//    BSA = 0.1017·peso^0.6667 (Meeh-Rubner). El schema tiene las dos columnas,
//    se llenan con el mismo valor.
//  · masa_vi_peso = masa_vi / peso (g/kg), solo en gato (en perro viaja null).
//  · mvcf = (dvid − dvs) / (dvid · tiempo_eyectivo)  — solo con dvid, dvs y
//    tiempo_eyectivo (LVET en segundos, > 0). Si falta LVET → no se calcula.
//  · epr = (sivd + ppvid) / dvid  — solo con sivd, ppvid y dvid. OJO: NO hay
//    columna `epr` en datos_ecocardiografia; se muestra en la UI pero NO viaja
//    en el payload.
//
// Regla general: si falta un crudo, esa clave no aparece en el objeto devuelto
// (recalcular… no toca el campo). Si el peso es 0/negativo/no numérico no se
// calcula ningún índice por peso; masa_vi y epr sí, que no dependen del peso.
//
// Unidades (8.7d): las lineales llegan en mm, que es como se muestran y se
// guardan, y acá se pasan a cm SOLO para calcular: Cornell y Devereux están
// definidos en cm. Los índices resultantes no cambian respecto de antes.
// tests/clasificacion.test.mjs recorta este bloque entre los marcadores.

// >>> INDICES-ECO-PUROS
const BSA_K = 0.1017;
const BSA_EXP = 0.6667;

// Exponentes alométricos de Cornell (2004), uno por parámetro lineal:
// índice = medida (cm) / peso(kg)^exp. Hasta 2026-09-08 se usaba 0.294 para
// todos (aproximación); ahora cada parámetro lleva el suyo. La clave es el
// nombre de la columna de salida.
const CORNELL_EXP = {
  dvid_indexado: 0.294,  // LVIDd
  dvs_indexado: 0.315,   // LVIDs
  sivd_indexado: 0.241,  // IVSd
  sivs_indexado: 0.228,  // IVSs
  ppvid_indexado: 0.232, // LVFWd
  ppvis_indexado: 0.224, // LVFWs
  ai_indexado: 0.273,    // LA
  ao_indexado: 0.309,    // Ao
};

function redondear3(x) {
  return Math.round(x * 1000) / 1000;
}

function calcularIndicesEco(datos, peso, especie) {
  const p = ecoANumero(peso);
  const pesoValido = Number.isFinite(p) && p > 0;
  const n = (clave) => ecoANumero(datos[clave]);
  const cm = (clave) => n(clave) / 10; // lineal en mm → cm para calcular

  const dvid = cm('dvid');
  const dvs = cm('dvs');
  const sivd = cm('sivd');
  const sivs = cm('sivs');
  const ppvid = cm('ppvid');
  const ppvis = cm('ppvis');
  const aiLineal = cm('ai_lineal');
  const aoLineal = cm('ao_lineal');
  const volAi = n('volumen_ai_simp_simpson');
  const lvet = n('tiempo_eyectivo');

  const indices = {};

  // Índices lineales por peso (Cornell 2004: medida / peso^exp, con el exponente
  // propio de cada parámetro — ver CORNELL_EXP).
  if (pesoValido) {
    const idx = (v, columna) => redondear3(v / Math.pow(p, CORNELL_EXP[columna]));
    if (Number.isFinite(dvid)) indices.dvid_indexado = idx(dvid, 'dvid_indexado');
    if (Number.isFinite(dvs)) indices.dvs_indexado = idx(dvs, 'dvs_indexado');
    if (Number.isFinite(sivd)) indices.sivd_indexado = idx(sivd, 'sivd_indexado');
    if (Number.isFinite(sivs)) indices.sivs_indexado = idx(sivs, 'sivs_indexado');
    if (Number.isFinite(ppvid)) indices.ppvid_indexado = idx(ppvid, 'ppvid_indexado');
    if (Number.isFinite(ppvis)) indices.ppvis_indexado = idx(ppvis, 'ppvis_indexado');
    if (Number.isFinite(aiLineal)) indices.ai_indexado = idx(aiLineal, 'ai_indexado');
    if (Number.isFinite(aoLineal)) indices.ao_indexado = idx(aoLineal, 'ao_indexado');
    if (Number.isFinite(volAi)) indices.volumen_ai_indexado = redondear3(volAi / p);
  }

  // Masa VI (Devereux modificada) — requiere dvid, sivd y ppvid.
  let masaVi = n('masa_vi');
  if (Number.isFinite(dvid) && Number.isFinite(sivd) && Number.isFinite(ppvid)) {
    masaVi = redondear3(
      1.04 * (Math.pow(dvid + sivd + ppvid, 3) - Math.pow(dvid, 3)) + (especie === 'felino' ? 0 : 0.6),
    );
    indices.masa_vi = masaVi;
  }

  // Índice de masa VI = masa_vi / BSA (se llenan las dos columnas del schema).
  if (Number.isFinite(masaVi) && pesoValido) {
    const bsa = BSA_K * Math.pow(p, BSA_EXP);
    const indiceMasa = redondear3(masaVi / bsa);
    indices.masa_vi_indexada = indiceMasa;
    indices.indice_masa_vi = indiceMasa;
    indices.masa_vi_peso = redondear3(masaVi / p);
  }

  // MVCF — requiere dvid, dvs y tiempo_eyectivo (LVET en s, > 0).
  if (Number.isFinite(dvid) && dvid > 0 && Number.isFinite(dvs)
      && Number.isFinite(lvet) && lvet > 0) {
    indices.mvcf = redondear3((dvid - dvs) / (dvid * lvet));
  }

  // EPR — requiere sivd, ppvid y dvid (> 0). Sin columna en la tabla: solo UI.
  if (Number.isFinite(sivd) && Number.isFinite(ppvid) && Number.isFinite(dvid) && dvid > 0) {
    indices.epr = redondear3((sivd + ppvid) / dvid);
  }

  return indices;
}

// Protocolo felino (2027-01-01): índices que solo valen en caninos. En otra especie,
// o sin especie elegida, no se calculan ni se toman del PDF. LAVI (volumen de AI /
// peso), masa VI, MVCF, EPR y AI/Ao no están en la lista: valen en las dos especies.
const INDICES_SOLO_CANINO = [...Object.keys(CORNELL_EXP), 'masa_vi_indexada', 'indice_masa_vi'];
const INDICES_SOLO_FELINO = ['masa_vi_peso'];

// false si el campo no corresponde a la especie: no se muestra, no se puede cargar y
// no viaja.
function ecoCampoDisponible(columna, especie) {
  if (especie === 'felino') return !INDICES_SOLO_CANINO.includes(columna);
  return !INDICES_SOLO_FELINO.includes(columna);
}

// { <columna>: valor } sin los índices que no corresponden a la especie.
function filtrarIndicesPorEspecie(valores, especie) {
  return Object.fromEntries(Object.entries(valores).filter(([columna]) => ecoCampoDisponible(columna, especie)
    && (especie === 'canino' || !INDICES_SOLO_CANINO.includes(columna))));
}
// <<< INDICES-ECO-PUROS

// Estado de "Mostrar campos vacíos" del bloque eco (lo alterna
// btnMostrarVaciosEco, más abajo). En true, actualizarVisibilidadTodosEco()
// muestra todos los campos aunque estén vacíos, para poder cargarlos a mano.
let ecoMostrarVacios = false;

// Ids de los inputs con el valor CRUDO que alimenta algún índice. Escribir en
// cualquiera de ellos dispara un recálculo (listener delegado en §8.bis).
const CAMPOS_CRUDOS_INDICES_ECO = [
  'eco-dvid', 'eco-dvs', 'eco-sivd', 'eco-sivs', 'eco-ppvid', 'eco-ppvis',
  'eco-ai_lineal', 'eco-ao_lineal', 'eco-volumen_ai_simp_simpson',
  'eco-masa_vi', 'eco-tiempo_eyectivo',
];

let ecoLviddnPdf = null; // LVIDDN leído del último PDF, por si se corrige la especie
let ecoEspecie = document.getElementById('paciente-especie').value;

// Al cambiar la especie se vacían los índices propios de una sola; al volver, se
// recalculan (en canino, si no se puede, vuelve el LVIDDN del PDF).
function actualizarEcoEspecie() {
  const especie = document.getElementById('paciente-especie').value;
  if (especie === ecoEspecie) return;
  ecoEspecie = especie;
  [...INDICES_SOLO_CANINO, ...INDICES_SOLO_FELINO].forEach((columna) => {
    const campo = document.getElementById(`eco-${columna}`);
    if (campo) campo.value = '';
  });
  if (especie === 'canino') autollenarCamposEco({ dvid_indexado: ecoLviddnPdf });
  recalcularIndicesEcoDesdeFormulario();
}
document.getElementById('paciente-especie').addEventListener('change', actualizarEcoEspecie);

// Lee los valores crudos + #paciente-peso, calcula los índices y los vuelca en
// los campos #eco-*. Solo pisa los índices que se pudieron calcular — no borra
// un valor (del PDF o a mano) cuando falta su crudo. Refresca la visibilidad de
// los campos al terminar. Se llama tras autollenar el PDF, al cambiar el peso y
// al editar cualquier crudo.
function recalcularIndicesEcoDesdeFormulario() {
  const leerCampo = (id) => {
    const el = document.getElementById(id);
    return el ? el.value : '';
  };
  const datos = {};
  CAMPOS_CRUDOS_INDICES_ECO.forEach((id) => {
    datos[id.replace(/^eco-/, '')] = leerCampo(id);
  });

  const especie = leerCampo('paciente-especie');
  const indices = filtrarIndicesPorEspecie(calcularIndicesEco(datos, leerCampo('paciente-peso'), especie), especie);
  for (const [columna, valor] of Object.entries(indices)) {
    const campo = document.getElementById(`eco-${columna}`);
    if (campo) campo.value = valor;
  }

  actualizarVisibilidadTodosEco();
  return indices;
}

const campoPesoPaciente = document.getElementById('paciente-peso');
if (campoPesoPaciente) {
  campoPesoPaciente.addEventListener('input', recalcularIndicesEcoDesdeFormulario);
}

// 8.7e: los campos del eco están siempre habilitados; el botón ya no los
// habilita ni los bloquea, solo muestra u oculta los que no tienen valor.
const btnMostrarVaciosEco = document.getElementById('btn-mostrar-vacios-eco');
if (btnMostrarVaciosEco) {
  btnMostrarVaciosEco.addEventListener('click', () => {
    ecoMostrarVacios = !ecoMostrarVacios;
    btnMostrarVaciosEco.textContent = ecoMostrarVacios ? '➖ Ocultar campos vacíos' : '➕ Mostrar campos vacíos';
    actualizarVisibilidadTodosEco();
  });
}

// ---------------------------------------------------------------------------
// 8.bis. Visibilidad — ocultar los campos del bloque eco que no tienen valor
// ---------------------------------------------------------------------------
// Pedido 2026-09-08: tras autollenar el PDF y calcular los índices, el bloque de
// estudios complementarios muestra decenas de campos vacíos que ensucian la
// lectura. Reglas:
//   · por defecto: se oculta el <label> de cada input .campo-eco sin valor, y
//     el <fieldset> que quedó entero vacío;
//   · "Mostrar campos vacíos" (ecoMostrarVacios=true): se muestran TODOS,
//     también los vacíos, para poder cargar a mano; "Ocultar campos vacíos"
//     re-oculta los que quedaron sin valor;
//   · en vivo: escribir un valor lo muestra; un campo que se vacía mientras se
//     edita sigue visible hasta que pierde el foco (si no, desaparecería al
//     borrar el valor para corregirlo).
//
// Se usa element.style.display y NO el atributo `hidden` porque
// .campo-label { display: flex } (assets/styles.css) le gana a la regla de
// user-agent de `hidden` y el campo seguiría visible.
function contenedorCampoEco(campo) {
  return campo.closest('label') || campo.parentElement;
}

function campoEcoTieneValor(campo) {
  const crudo = String(campo.value == null ? '' : campo.value).trim();
  if (crudo === '') return false;
  if (campo.type === 'number') return Number.isFinite(Number(crudo.replace(',', '.')));
  return true;
}

function camposEco() {
  return Array.from(document.querySelectorAll('#bloque-ecocardiografia .campo-eco'));
}

function vaciarCamposEco(campos) {
  campos.forEach((campo) => {
    campo.value = '';
    delete campo.dataset.precargado;
    delete campo.dataset.auto;
  });
}

function actualizarVisibilidadTodosEco() {
  const bloque = document.getElementById('bloque-ecocardiografia');
  if (!bloque) return;

  bloque.querySelectorAll('.campo-eco').forEach((campo) => {
    const cont = contenedorCampoEco(campo);
    if (!cont) return;
    const disponible = ecoCampoDisponible(campo.id.replace(/^eco-/, ''), ecoEspecie);
    campo.disabled = !disponible;
    const visible = disponible && (ecoMostrarVacios || campoEcoTieneValor(campo) || campo === document.activeElement);
    cont.style.display = visible ? '' : 'none';
  });

  // Un <fieldset> con todos sus campos ocultos también se oculta.
  bloque.querySelectorAll('fieldset.grid-metricas').forEach((fs) => {
    const campos = fs.querySelectorAll('.campo-eco');
    if (!campos.length) return;
    const algunoVisible = Array.from(campos)
      .some((c) => contenedorCampoEco(c).style.display !== 'none');
    fs.style.display = (ecoMostrarVacios || algunoVisible) ? '' : 'none';
  });
}

// Listener delegado único: si el campo tocado es un crudo, recalcula los índices
// (que ya refresca la visibilidad); si no, solo refresca la visibilidad.
const bloqueEcoInteractivo = document.getElementById('bloque-ecocardiografia');
if (bloqueEcoInteractivo) {
  bloqueEcoInteractivo.addEventListener('input', (evento) => {
    const campo = evento.target;
    if (!campo.classList || !campo.classList.contains('campo-eco')) return;
    delete campo.dataset.precargado; // lo corrigió el profesional
    if (CAMPOS_CRUDOS_INDICES_ECO.includes(campo.id)) {
      recalcularIndicesEcoDesdeFormulario();
    } else {
      actualizarVisibilidadTodosEco();
    }
  });
  // Al salir de un campo que quedó vacío, se oculta (ver reglas de arriba). El
  // setTimeout espera a que document.activeElement ya sea el campo siguiente.
  bloqueEcoInteractivo.addEventListener('focusout', (evento) => {
    const campo = evento.target;
    if (!campo.classList || !campo.classList.contains('campo-eco')) return;
    setTimeout(actualizarVisibilidadTodosEco, 0);
  });
}

// Estado inicial: bloque colapsado y sin datos → todos los campos ocultos. Se
// revelan al pulsar "Mostrar campos vacíos" o al extraer el PDF.
actualizarVisibilidadTodosEco();

// 8.7f (2026-10-02): la extracción arranca sola al elegir el archivo; ya no
// hay botón "Extraer datos del PDF". Elegir otro archivo vuelve a extraer.
// Cancelar el selector deja el input sin archivo y no hace nada.
const inputEcoPdf = document.getElementById('eco-pdf-input');
if (inputEcoPdf) {
  inputEcoPdf.addEventListener('change', async () => {
    const input = inputEcoPdf;
    const log = document.getElementById('eco-pdf-log');
    const escribirLog = (txt) => { log.textContent = txt; log.hidden = false; };

    if (!input.files || input.files.length === 0) return;
    if (typeof pdfjsLib === 'undefined') {
      escribirLog('❌ PDF.js no cargó (revisá la conexión o los <script> de index.html).');
      return;
    }

    escribirLog('📄 Procesando PDF...');
    const [archivo] = input.files;
    ecoLeyendo = true;
    input.disabled = true;
    try {
      const paginas = await leerPaginasPdf(archivo);
      const textoCompleto = paginas
        .map((items, i) => `\n--- PÁGINA ${i + 1} ---\n${items.map((it) => it.str).join(' ')}`)
        .join('');
      const leidos = extraerDatosEcocardiografia(textoCompleto);
      const datos = filtrarIndicesPorEspecie(leidos, document.getElementById('paciente-especie').value);
      const traeEKG = extraerDatosEKG(paginas).ok;
      if (traeEKG && !ecoTraeMedidas(datos)) {
        escribirLog('⚠️ Este PDF es un electrocardiograma: cargalo en el bloque "Electrocardiograma", acá abajo. No se completó nada.');
        return;
      }
      if (extraerDatosPresion(paginas).ok) {
        escribirLog('⚠️ Este PDF es un informe de presión arterial: cargalo en "Constantes fisiológicas". No se completó nada.');
        return;
      }

      // Lo precargado de la consulta anterior no se mezcla con el estudio nuevo.
      vaciarCamposEco(camposEco().filter((campo) => campo.dataset.precargado));
      ecoLviddnPdf = leidos.dvid_indexado;
      const llenos = autollenarCamposEco(datos);
      const indices = recalcularIndicesEcoDesdeFormulario();
      if (typeof window.recalcularClasificaciones === 'function') window.recalcularClasificaciones();

      // El log lista SOLO lo que se pudo autollenar / calcular (2026-09-08): los
      // campos que el PDF no trae ya no aparecen como ruido.
      let resumen = traeEKG
        ? 'ℹ️ Este PDF también trae un electrocardiograma: para cargarlo, subí el mismo archivo en el bloque "Electrocardiograma", acá abajo.\n\n'
        : '';
      resumen += `📊 ${llenos} campo(s) autollenado(s) desde el PDF. Revisá y corregí directamente en cada campo; "Mostrar campos vacíos" muestra los que el PDF no trajo.\n\n`;
      const extraidos = Object.entries(datos).filter(([, valor]) => valor != null);
      if (extraidos.length) {
        resumen += 'Campos extraídos del PDF:\n';
        for (const [columna, valor] of extraidos) resumen += `  ${columna}: ${valor}\n`;
      } else {
        resumen += 'No se reconoció ningún campo del PDF.\n';
      }
      const entradasIndices = Object.entries(indices);
      if (entradasIndices.length) {
        resumen += `\nÍndices calculados (peso ${document.getElementById('paciente-peso')?.value || '?'} kg):\n`;
        for (const [columna, valor] of entradasIndices) resumen += `  ${columna}: ${valor}\n`;
      } else {
        resumen += '\nÍndices calculados: — (falta el peso o los valores crudos).\n';
      }
      escribirLog(resumen);
      await cargarImagenesEco(archivo, paginas);
    } catch (error) {
      escribirLog(`❌ Error al leer el PDF: ${error.message}`);
    } finally {
      ecoLeyendo = false;
      input.disabled = false;
      input.value = ''; // permite volver a elegir el mismo archivo
      window.actualizarBotonesLimpiar?.();
    }
  });
}

// ---------------------------------------------------------------------------
// 8.a Imágenes de ecocardiografía — payload.imagenes_eco (2026-12-30)
// ---------------------------------------------------------------------------
// Al cargar el PDF de eco se extraen sus imágenes (capturas del equipo), sin
// logos ni copias exactas. Las capturas casi iguales se agrupan y queda elegida
// la que tiene medidas; el profesional puede cambiarlo. Van al final del informe:
// no se guardan en ninguna tabla. De las imágenes NO se lee ningún número: los
// datos salen solo del texto del PDF (extraerDatosEcocardiografia).
// tests/eco_imagenes.test.mjs recorta el bloque entre los marcadores.

// >>> ECO-IMAGENES-PURO
// Parecido mínimo (0 a 1) para tratar dos capturas como la misma. Medido en 7 PDF
// reales (2026-12-30): misma captura con y sin medidas, 0,40 o más; capturas
// distintas, 0,20 o menos.
const ECO_UMBRAL_PARECIDO = 0.3;
// Con menos de 3 imágenes no se distinguen los rótulos fijos del equipo, que
// inflan el parecido: se pide más.
const ECO_UMBRAL_SIN_ROTULOS = 0.6;
const ECO_BLOQUE_PX = 40;
const ECO_CAMBIO_GRIS = 40; // diferencia de gris (0-255) que cuenta como cambio

// Captura del equipo, y no un logo, un ícono o una banda del membrete.
function ecoEsCaptura({ ancho, alto, anchoPt }) {
  const forma = ancho / alto;
  return ancho >= 480 && anchoPt >= 150 && forma >= 1.15 && forma <= 2.2;
}

function ecoBloquesIguales(a, b, x, y) {
  let cambios = 0;
  for (let j = y; j < y + ECO_BLOQUE_PX; j += 1) {
    for (let i = x; i < x + ECO_BLOQUE_PX; i += 1) {
      if (Math.abs(a.gris[j * a.ancho + i] - b.gris[j * a.ancho + i]) > ECO_CAMBIO_GRIS) cambios += 1;
    }
  }
  return cambios <= ECO_BLOQUE_PX * ECO_BLOQUE_PX * 0.01;
}

// El bloque tiene dibujo o texto (no es fondo liso).
function ecoBloqueConContenido({ gris, ancho }, x, y) {
  let suma = 0;
  let cuadrados = 0;
  for (let j = y; j < y + ECO_BLOQUE_PX; j += 1) {
    for (let i = x; i < x + ECO_BLOQUE_PX; i += 1) {
      const v = gris[j * ancho + i];
      suma += v;
      cuadrados += v * v;
    }
  }
  const n = ECO_BLOQUE_PX * ECO_BLOQUE_PX;
  return cuadrados / n - (suma / n) ** 2 >= 100;
}

// Cantidad de bordes finos: el cuadro de medidas la aumenta mucho.
function ecoDetalle({ gris, ancho, alto }) {
  let total = 0;
  for (let j = 1; j < alto - 1; j += 1) {
    for (let p = j * ancho + 1; p < (j + 1) * ancho - 1; p += 1) {
      total += (4 * gris[p] - gris[p - 1] - gris[p + 1] - gris[p - ancho] - gris[p + ancho]) ** 2;
    }
  }
  return total;
}

// Parecido entre cada par de imágenes del mismo tamaño: qué parte de los bloques
// con contenido es igual en las dos, sin contar los rótulos que se repiten en el
// resto del estudio. Devuelve { parecido: [[...]], umbral }.
function ecoParecidos(imagenes) {
  const n = imagenes.length;
  const [{ ancho, alto }] = imagenes;
  const iguales = imagenes.map(() => Array(n).fill(0));
  const contados = imagenes.map(() => Array(n).fill(0));
  for (let y = 0; y + ECO_BLOQUE_PX <= alto; y += ECO_BLOQUE_PX) {
    for (let x = 0; x + ECO_BLOQUE_PX <= ancho; x += ECO_BLOQUE_PX) {
      const contenido = imagenes.map((im) => ecoBloqueConContenido(im, x, y));
      const mismo = imagenes.map((a, i) => imagenes.map((b, j) => j > i && ecoBloquesIguales(a, b, x, y)));
      const repeticiones = imagenes.map((_, i) => 1 + imagenes.filter((__, j) => mismo[Math.min(i, j)][Math.max(i, j)]).length);
      if (n >= 3 && Math.max(...repeticiones) >= Math.max(3, n / 2)) continue; // rótulo fijo
      for (let i = 0; i < n; i += 1) {
        for (let j = i + 1; j < n; j += 1) {
          if (contenido[i] || contenido[j]) {
            contados[i][j] += 1;
            if (mismo[i][j]) iguales[i][j] += 1;
          }
        }
      }
    }
  }
  return {
    parecido: iguales.map((fila, i) => fila.map((v, j) => (contados[i][j] ? v / contados[i][j] : 0))),
    umbral: n >= 3 ? ECO_UMBRAL_PARECIDO : ECO_UMBRAL_SIN_ROTULOS,
  };
}

// imagenes: [{ ancho, alto, gris, huella }] en el orden del PDF. Devuelve
// { unicas, exactas }: sin las copias exactas (se cuentan en `exactas`), y en cada
// una `incluida` y, si es la repetida de otra, `repetidaDe` (posición en unicas).
function ecoSeleccionar(imagenes) {
  const unicas = [];
  for (const im of imagenes) {
    if (!unicas.some((u) => u.huella === im.huella && u.ancho === im.ancho && u.alto === im.alto)) unicas.push({ ...im, incluida: true, repetidaDe: null });
  }
  const grupo = unicas.map((_, i) => i);
  for (const tamano of new Set(unicas.map((u) => `${u.ancho}x${u.alto}`))) {
    const indices = unicas.map((_, i) => i).filter((i) => `${unicas[i].ancho}x${unicas[i].alto}` === tamano);
    if (indices.length < 2) continue;
    const { parecido, umbral } = ecoParecidos(indices.map((i) => unicas[i]));
    indices.forEach((a, i) => indices.forEach((b, j) => {
      if (j <= i || parecido[i][j] < umbral) return;
      const [queda, sale] = [grupo[a], grupo[b]];
      grupo.forEach((g, k) => { if (g === sale) grupo[k] = queda; });
    }));
  }
  for (const g of new Set(grupo)) {
    const miembros = grupo.flatMap((x, i) => (x === g ? [i] : []));
    if (miembros.length < 2) continue;
    // La que tiene medidas: claramente más detalle. Si empatan, la primera.
    const detalle = new Map(miembros.map((i) => [i, ecoDetalle(unicas[i])]));
    const elegida = miembros.reduce((m, i) => (detalle.get(i) > detalle.get(m) * 1.1 ? i : m));
    miembros.filter((i) => i !== elegida).forEach((i) => { Object.assign(unicas[i], { incluida: false, repetidaDe: elegida }); });
  }
  return { unicas, exactas: imagenes.length - unicas.length };
}

// Paciente según el texto del PDF, solo para el aviso de no coincidencia. Mindray:
// "Nomb: apellido,nombre"; Vinno: "Nombre : X ID Paciente :"; SonoScape: "ID paciente : X".
function ecoPacientePdf(paginas) {
  const lineas = paginas.flatMap(ekgLineasDePagina).map((l) => l.texto.replace(/\t/g, ' '));
  const buscar = (etiqueta) => {
    const regex = new RegExp(`(?:^|\\s)${etiqueta}\\s*:\\s*(.*?)(?=\\s+(?:ID|Animal|Especie|Sexo|G[ée]nero|Edad|N[º°]|Servidor|Fecha)\\b[^:]*:|\\s+N[º°]\\s*:|$)`, 'i');
    for (const linea of lineas) {
      const m = linea.match(regex);
      if (m && ekgTextoOVacio(m[1])) return m[1].trim();
    }
    return null;
  };
  const id = buscar('ID\\s+paciente');
  return {
    pdf_nombre: buscar('Nomb(?:re)?') || (/[a-záéíóúñ]{2}/i.test(id || '') ? id : null),
    pdf_especie: normalizarEspecie(buscar('(?:Animal|Especie)')),
    pdf_tutor: buscar('(?:Due[ñn]o|Tutor|Propietario)'),
  };
}
// <<< ECO-IMAGENES-PURO

// Peso del informe (2026-12-30): una captura de 1270x920 viaja a 1000x724. El tope es
// el alto y no el ancho, para que las pantallas anchas conserven el tamaño de sus letras.
const ECO_CALIDAD_JPEG = 0.7;
const ECO_ALTO_MAX_PX = 724;
// { paciente, unicas: [{ jpeg, pagina, incluida, repetidaDe }], exactas, error }
let ecoPdf = null;
let ecoLeyendo = false;

// Píxeles de una imagen de pdf.js -> { jpeg, gris, huella }. La comparación entre
// capturas (gris, huella) usa el tamaño real; solo el JPEG va reducido.
function ecoConvertirImagen({ width: ancho, height: alto, kind, data }) {
  const canales = { 2: 3, 3: 4 }[kind]; // ImageKind: 2 = RGB, 3 = RGBA
  if (!canales || !data) throw new Error('formato de imagen no soportado');
  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = alto;
  const contexto = canvas.getContext('2d');
  const salida = contexto.createImageData(ancho, alto);
  const gris = new Uint8Array(ancho * alto);
  let h1 = 0x811c9dc5;
  let h2 = 0x1b873593;
  for (let p = 0; p < gris.length; p += 1) {
    const o = p * canales;
    const alfa = canales === 4 ? data[o + 3] / 255 : 1;
    // El JPEG no tiene transparencia: se compone sobre blanco.
    const [r, g, b] = [0, 1, 2].map((c) => Math.round(data[o + c] * alfa + 255 * (1 - alfa)));
    const color = (r << 16) | (g << 8) | b;
    h1 = Math.imul(h1 ^ color, 0x01000193);
    h2 = Math.imul(h2 ^ color, 0x5bd1e995) + p | 0;
    gris[p] = 0.3 * r + 0.59 * g + 0.11 * b;
    salida.data.set([r, g, b, 255], p * 4);
  }
  contexto.putImageData(salida, 0, 0);
  const chico = document.createElement('canvas');
  chico.height = Math.min(alto, ECO_ALTO_MAX_PX);
  chico.width = Math.round(ancho * chico.height / alto);
  const reducido = chico.getContext('2d');
  reducido.imageSmoothingQuality = 'high';
  reducido.drawImage(canvas, 0, 0, chico.width, chico.height);
  const jpeg = chico.toDataURL('image/jpeg', ECO_CALIDAD_JPEG).split(',')[1];
  canvas.width = 0; // libera la memoria de los canvas
  chico.width = 0;
  return { ancho, alto, gris, huella: `${h1}/${h2}`, jpeg };
}

// Capturas del PDF en orden de lectura: por página, de arriba abajo y de izquierda a derecha.
async function leerImagenesEco(archivo) {
  const pdf = await pdfjsLib.getDocument({ data: await archivo.arrayBuffer() }).promise;
  try {
    const { OPS, Util } = pdfjsLib;
    const imagenes = [];
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const lista = await page.getOperatorList();
      const pila = [];
      const dibujadas = [];
      let matriz = [1, 0, 0, 1, 0, 0];
      lista.fnArray.forEach((fn, k) => {
        const args = lista.argsArray[k];
        if (fn === OPS.save) pila.push(matriz);
        else if (fn === OPS.restore) matriz = pila.pop() || matriz;
        else if (fn === OPS.transform) matriz = Util.transform(matriz, args);
        else if (fn === OPS.paintImageXObject) dibujadas.push({ id: args[0], ancho: args[1], alto: args[2], anchoPt: Math.hypot(matriz[0], matriz[1]), x: matriz[4], y: matriz[5] });
      });
      const capturas = dibujadas.filter(ecoEsCaptura).sort((a, b) => (Math.abs(a.y - b.y) > 20 ? b.y - a.y : a.x - b.x));
      const convertidas = new Map(); // el mismo archivo puede estar dibujado varias veces
      for (const { id } of capturas) {
        if (!convertidas.has(id)) {
          const objetos = id.startsWith('g_') ? page.commonObjs : page.objs;
          const cruda = await new Promise((resolver) => { objetos.get(id, resolver); });
          if (!cruda) throw new Error('una imagen del PDF está dañada');
          convertidas.set(id, ecoConvertirImagen(cruda));
        }
        imagenes.push({ ...convertidas.get(id), pagina: i });
      }
      page.cleanup();
    }
    return imagenes;
  } finally {
    pdf.destroy();
  }
}

function textoAvisoEco() {
  if (!ecoPdf) return '';
  const { difiere, motivo } = compararPacientePdf(ecoPdf.paciente);
  if (!motivo) return '';
  return difiere.length
    ? `⚠️ No coincide ${difiere.join(' ni ')} con la filiación de esta consulta. Revisá que el PDF sea del animal correcto.`
    : '⚠️ Falta el nombre del paciente en la filiación: no se puede comparar con el PDF.';
}

function actualizarImagenesEco() {
  const zona = document.getElementById('eco-imagenes');
  zona.hidden = !ecoPdf;
  if (!ecoPdf) return;
  const aviso = document.getElementById('eco-aviso-paciente');
  aviso.textContent = textoAvisoEco();
  aviso.hidden = !aviso.textContent;

  const { unicas, exactas, error } = ecoPdf;
  const elegidas = unicas.filter((u) => u.incluida);
  const partes = [];
  if (error) partes.push(`⚠️ No se pudieron preparar las imágenes (${error}). Las medidas se cargaron igual; el informe sale sin imágenes de eco.`);
  else if (!unicas.length) partes.push('Este PDF no trae imágenes de eco: el informe sale sin ellas.');
  else {
    partes.push(elegidas.length
      ? `📎 ${elegidas.length === 1 ? 'Se adjunta 1 imagen' : `Se adjuntan ${elegidas.length} imágenes`} al final del informe (${megasTrazado(elegidas).toFixed(1).replace('.', ',')} MB).`
      : 'No se adjunta ninguna imagen de eco.');
    if (exactas) partes.push(`${exactas === 1 ? 'Se descartó 1 copia exacta' : `Se descartaron ${exactas} copias exactas`}.`);
    if (elegidas.length && unicas.some((u) => u.repetidaDe !== null && !u.incluida)) partes.push('Las repetidas quedan afuera: podés incluirlas o cambiar la elegida.');
    if (!ecoPdf.paciente.pdf_nombre) partes.push('El PDF no trae el nombre del paciente en el texto: verificá que sea el correcto.');
  }
  document.getElementById('eco-imagenes-estado').textContent = partes.join(' ');
  document.getElementById('eco-imagenes-quitar').hidden = !elegidas.length;
}

function armarMiniaturasEco() {
  const zona = document.getElementById('eco-miniaturas');
  zona.replaceChildren();
  if (!ecoPdf) return;
  const pintores = ecoPdf.unicas.map((unica, i) => {
    const nombre = `Imagen ${i + 1} (pág. ${unica.pagina})`;
    const figura = document.createElement('figure');
    const imagen = document.createElement('img');
    const pie = document.createElement('figcaption');
    const boton = document.createElement('button');
    imagen.src = `data:image/jpeg;base64,${unica.jpeg}`;
    imagen.alt = nombre;
    pie.textContent = unica.repetidaDe === null ? nombre : `${nombre} · repetida de la ${unica.repetidaDe + 1}`;
    boton.type = 'button';
    boton.className = 'btn btn-secundario';
    boton.addEventListener('click', () => {
      unica.incluida = !unica.incluida;
      pintar();
      actualizarImagenesEco();
    });
    const pintar = () => {
      boton.textContent = unica.incluida ? 'Quitar' : 'Incluir';
      boton.setAttribute('aria-label', `${boton.textContent}: ${nombre}`);
      figura.classList.toggle('ekg-quitada', !unica.incluida);
    };
    figura.append(imagen, pie, boton);
    zona.appendChild(figura);
    return pintar;
  });
  pintores.forEach((pintar) => pintar());
}

function quitarImagenesEco() {
  if (!ecoPdf) return;
  ecoPdf.unicas.forEach((u) => { u.incluida = false; });
  armarMiniaturasEco();
  actualizarImagenesEco();
}

// Lee las imágenes de un PDF de eco ya aceptado. Reemplaza las del PDF anterior; si
// falla, las medidas no se pierden.
async function cargarImagenesEco(archivo, paginas) {
  const paciente = ecoPacientePdf(paginas);
  try {
    const { unicas, exactas } = ecoSeleccionar(await leerImagenesEco(archivo));
    // Los píxeles ya no hacen falta: quedan solo los JPEG.
    ecoPdf = { paciente, exactas, error: null, unicas: unicas.map(({ jpeg, pagina, incluida, repetidaDe }) => ({ jpeg, pagina, incluida, repetidaDe })) };
  } catch (error) {
    ecoPdf = { paciente, unicas: [], exactas: 0, error: error.message };
  }
  armarMiniaturasEco();
  actualizarImagenesEco();
}

// payload.imagenes_eco: [{ tipo: 'eco', jpeg }] en el orden del PDF, o null.
function leerImagenesElegidasEco() {
  const elegidas = ecoPdf ? ecoPdf.unicas.filter((u) => u.incluida) : [];
  return elegidas.length ? elegidas.map(({ jpeg }) => ({ tipo: 'eco', jpeg })) : null;
}

// Motivo por el que todavía no se puede enviar, o null. El límite es del envío
// entero: suma las imágenes de eco, el bloque de presión y el trazado EKG.
function pendienteEco() {
  if (ecoLeyendo) return 'Todavía se está leyendo el PDF de ecocardiograma. Esperá un momento y volvé a enviar.';
  const imagenes = leerImagenesElegidasEco();
  return imagenes && megasTrazado([...imagenes, ...(leerBloquesPresion() || []), ...(leerTrazadosEKG() || [])]) > TRAZADO_MAX_MB
    ? 'Los anexos (imágenes de eco, presión y electrocardiograma) son demasiado pesados para un solo envío: quitá algunas imágenes de eco.'
    : null;
}

function confirmarEco() {
  actualizarImagenesEco(); // por si la filiación cambió sin evento
  return preguntarSeguro('eco-dialogo', textoAvisoEco());
}

window.actualizarEcoFiliacion = actualizarImagenesEco;
document.getElementById('eco-imagenes-quitar').addEventListener('click', quitarImagenesEco);
['paciente-nombre', 'paciente-especie', 'tutor-nombre'].forEach((id) => {
  document.getElementById(id).addEventListener('change', actualizarImagenesEco);
});

// ---------------------------------------------------------------------------
// 8.bis Electrocardiograma — lectura del PDF + payload.datos_ekg (2026-12-28)
// ---------------------------------------------------------------------------
// Un estudio = un PDF o una carga manual; puede haber varios por atención y uno
// solo es el principal. El PDF se lee en el navegador y no sale de acá: a n8n viajan solo
// los datos. El diagnóstico y el comentario se copian tal cual, sin clasificar
// ni normalizar. Cubre los tres formatos vistos en los PDF reales: "acivet"
// (InCardioDuo, "Parámetros observados"), "generico" (InPulse, "Informe de
// Electrocardiograma") y "biomedic" ("Estudio ECG", 2026-12-29).
// tests/ekg.test.mjs recorta el bloque entre los marcadores.

// >>> PARSER-EKG-PURO
// Las claves de salida son EXACTAMENTE las columnas de public.datos_ekg. La fecha
// y la hora del estudio no se leen ni se guardan (decisión del 2026-12-29).
// `biomedic` es la etiqueta de esa medida en los PDF de Biomedic.
const MEDIDAS_EKG = [
  { columna: 'fc_promedio', etiqueta: 'FC promedio (lpm)', regex: /^FC (?:promedio|media)$/i },
  { columna: 'fc_minima', etiqueta: 'FC mínima (lpm)', regex: /^FC m[íi]nim[oa]$/i },
  { columna: 'fc_maxima', etiqueta: 'FC máxima (lpm)', regex: /^FC m[áa]xim[oa]$/i },
  { columna: 'p_ms', etiqueta: 'Duración P (ms)', regex: /^Duraci[óo]n de P$/i, biomedic: 'Dur P' },
  { columna: 'pr_ms', etiqueta: 'PR / PQ (ms)', regex: /^Intervalo (?:de )?P[QR]$/i, biomedic: 'Int PR' },
  { columna: 'qrs_ms', etiqueta: 'QRS (ms)', regex: /^Duraci[óo]n del? QRS$/i, biomedic: 'Int QRS' },
  { columna: 'qt_ms', etiqueta: 'QT (ms)', regex: /^Intervalo (?:de )?QT$/i, biomedic: 'Int QT' },
  { columna: 'qtc_ms', etiqueta: 'QTc (ms)', regex: /^(?:Intervalo (?:de )?)?QT ?c(?:orregido)?$|^(?:Intervalo (?:de )?)?QT corregido$/i },
  { columna: 't_ms', etiqueta: 'Duración T (ms)', regex: /^Duraci[óo]n de T$/i, biomedic: 'Dur T' },
  { columna: 'tpf_ms', etiqueta: 'TPF (ms)', biomedic: 'Int TPf' },
  { columna: 'p_mv', etiqueta: 'Onda P (mV)', regex: /^Amplitud de P$/i, biomedic: 'Amp P' },
  { columna: 'q_mv', etiqueta: 'Onda Q (mV)', regex: /^Amplitud de Q$/i },
  { columna: 'r_mv', etiqueta: 'Onda R (mV)', regex: /^Amplitud de R$/i },
  { columna: 'qrs_amp_mv', etiqueta: 'Amp QRS (mV)', regex: /^Amplitud del? QRS$/i, biomedic: 'Amp QRS' },
  { columna: 's_mv', etiqueta: 'Onda S (mV)', regex: /^Amplitud de S$/i },
  { columna: 't_mv', etiqueta: 'Onda T (mV)', regex: /^Amplitud de T$/i, biomedic: 'Amp T' },
  { columna: 'st_mv', etiqueta: 'Desnivel ST (mV)', regex: /^(?:Desnivel|Brecha) ST$/i },
  { columna: 'eje_qrs', etiqueta: 'Eje QRS (°)', regex: /^Eje QRS$/i, biomedic: 'Eje QRS' },
  { columna: 'eje_p', etiqueta: 'Eje P (°)', regex: /^Eje P$/i },
];

const IDENTIFICACION_EKG = {
  codigo_referencia: /^C[óo]digo de referencia$/i,
  pdf_nombre: /^(?:Nombre(?: del paciente)?|Paciente)$/i,
  pdf_tutor: /^(?:Tutor|Propietario|Due[ñn]o)$/i,
  pdf_especie: /^(?:Especie|Species)$/i,
  pdf_raza: /^Raza$/i,
  pdf_sexo: /^(?:Sexo|G[ée]nero)$/i,
  pdf_edad: /^Edad$/i,
};

// Reconstruye los renglones de una página de PDF.js por la posición de cada
// texto: [{ x, texto }]. Las columnas de un renglón quedan separadas por tabulación.
function ekgLineasDePagina(items) {
  const renglones = [];
  for (const item of items) {
    if (!item.str || !item.str.trim()) continue;
    const x = item.transform[4];
    const y = item.transform[5];
    let renglon = renglones.find((r) => Math.abs(r.y - y) <= 3);
    if (!renglon) { renglon = { y, items: [] }; renglones.push(renglon); }
    renglon.items.push({ x, fin: x + (item.width || 0), str: item.str });
  }
  renglones.sort((a, b) => b.y - a.y);
  return renglones.map((r) => {
    r.items.sort((a, b) => a.x - b.x);
    let texto = '';
    let fin = null;
    for (const it of r.items) {
      if (fin !== null) {
        const hueco = it.x - fin;
        if (hueco > 12) texto += '\t';
        else if (hueco > 1 && !/\s$/.test(texto)) texto += ' ';
      }
      texto += it.str;
      fin = it.fin;
    }
    return { x: r.items[0].x, texto: texto.split('\t').map((c) => c.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\t') };
  });
}

function ekgTextoOVacio(valor) {
  const t = String(valor == null ? '' : valor).trim();
  return (/^(?:-+|no informado|desconocid[oa])?$/i).test(t) ? null : t;
}

// "-0.14mV" -> -0.14 ; "82,79 °" -> 82.79 ; "---" -> null. Conserva el signo.
function ekgNumero(valor) {
  const m = String(valor == null ? '' : valor).replace(/[−–—]/g, '-').trim()
    .match(/^([-+]?\d+(?:[.,]\d+)?)\s*(?:bpm|lpm|ms|mV|°|º|kg)?$/i);
  return m ? Number(m[1].replace(',', '.')) : null;
}

function ekgEspecie(valor) {
  const t = ekgTextoOVacio(valor);
  return normalizarEspecie(t) || t;
}

// Texto que sigue a un título de sección, tal cual y con sus renglones, hasta
// la sección siguiente o el pie del informe. La firma va centrada o a la derecha
// (a más de 80 puntos del título), así que se la reconoce por la posición.
function ekgSeccion(lineas, titulo) {
  const inicio = lineas.findIndex((l) => titulo.test(l.texto));
  if (inicio === -1) return null;
  const texto = [];
  for (let i = inicio + 1; i < lineas.length; i += 1) {
    const l = lineas[i].texto;
    if (lineas[i].x > lineas[inicio].x + 80) break;
    if (/^(?:CRMV\b|Conclusi[óo]n(?:es)?|Comentarios|INPULSESIGNATURE|Firmado electr|Generado el\b|InPulse\b|\d+\/\d+$)/i.test(l)) break;
    texto.push(l.replace(/\t/g, ' '));
  }
  return texto.join('\n').trim() || null;
}

const MOTIVO_EKG_VACIO = 'Es un electrocardiograma, pero no se encontraron medidas ni conclusión.';

// Biomedic se reconoce por sus textos: el logo es una imagen.
function ekgEsBiomedic(texto) {
  return /Estudio ECG/i.test(texto) && /Mediciones \(/i.test(texto) && /Int RR/i.test(texto);
}

// Items de una página de Biomedic: sin las repeticiones (la negrita se dibuja
// dos veces, corrida una fracción de punto) y enderezados si vienen girados.
function ekgItemsBiomedic(items) {
  const limpios = [];
  for (const item of items) {
    if (!item.str || !item.str.trim()) continue;
    const [a, b, , , e, f] = item.transform;
    let [x, y] = [e, f];
    if (Math.abs(b) > Math.abs(a)) [x, y] = b > 0 ? [f, -e] : [-f, e];
    const repetido = limpios.some((o) => o.str === item.str
      && Math.abs(o.transform[4] - x) < 1 && Math.abs(o.transform[5] - y) < 1);
    if (!repetido) limpios.push({ str: item.str, width: item.width, transform: [1, 0, 0, 1, x, y] });
  }
  return limpios;
}

// Texto del recuadro "Conclusiones": al lado del título y en los renglones de
// abajo, hasta el trazado. A la derecha hay otro recuadro, con la firma.
function ekgConclusionesBiomedic(items) {
  const titulo = items.find((i) => /^Conclusiones/i.test(i.str.trim()));
  if (!titulo) return null;
  const [x0, y0] = titulo.transform.slice(4);
  const ancho = Math.max(...items.map((i) => i.transform[4] + (i.width || 0))) - x0;
  const trazado = Math.max(-Infinity, ...items
    .filter((i) => i.transform[5] < y0 - 3 && /^(?:I{1,3}|aV[RLF]|V\d|\d{2,4}|FC \d+ ?lpm|.*mm\/seg.*)$/i.test(i.str.trim()))
    .map((i) => i.transform[5]));
  const recuadro = items.filter((i) => i.transform[5] <= y0 + 3 && i.transform[5] > trazado + 3
    && i.transform[4] < x0 + ancho * 0.65);
  return ekgLineasDePagina(recuadro).map((l) => l.texto.replace(/\t/g, ' ')).join('\n')
    .replace(/^Conclusiones\s*:?\s*/i, '').trim() || null;
}

function extraerBiomedic(paginas) {
  const items = paginas.map(ekgItemsBiomedic);
  const texto = items.flatMap(ekgLineasDePagina).map((l) => l.texto).join('\n');
  // "Int PR: 96 ms." -> 96 ; "Amp T: -- mV" -> null
  const medida = (etiqueta) => {
    const m = texto.match(new RegExp(`(?:^|[^a-z])${etiqueta}:\\s*([-−–]?\\d+(?:[.,]\\d+)?)\\s*(?:ms|mV|°|º)`, 'i'));
    return m ? ekgNumero(m[1]) : null;
  };
  const grupo = (cadena, regex) => (cadena.match(regex) || [])[1];

  const estudio = { diagnostico: ekgConclusionesBiomedic(items[0]), comentario: null, formato: 'biomedic' };
  // Del encabezado solo se toman el nombre, tal cual ("APELLIDO, NOMBRE"), y la
  // especie ("Canino/Caniche" -> canino). Sirven para el aviso de no coincidencia.
  for (const columna of Object.keys(IDENTIFICACION_EKG)) estudio[columna] = null;
  const titulo = texto.split(/[\n\t]/).find((c) => /Estudio ECG$/i.test(c)) || '';
  estudio.pdf_nombre = ekgTextoOVacio(titulo.replace(/\s*-?\s*Estudio ECG$/i, ''));
  estudio.pdf_especie = ekgEspecie(grupo(texto, /Especie\/raza +([^\n\t/]+)/i));
  estudio.pdf_peso_kg = null;
  estudio.velocidad_mm_s = ekgNumero(grupo(texto, /(\d+(?:[.,]\d+)?)\s*mm\/seg/i));
  for (const { columna, biomedic } of MEDIDAS_EKG) estudio[columna] = biomedic ? medida(biomedic) : null;
  estudio.rr_ms = medida('Int RR');
  estudio.fc_promedio = ekgNumero(grupo(texto, /\bFC\s+(\d+(?:[.,]\d+)?)\s*lpm/i));

  if (!estudio.diagnostico && estudio.rr_ms === null && MEDIDAS_EKG.every(({ columna }) => estudio[columna] === null)) {
    return { ok: false, motivo: MOTIVO_EKG_VACIO };
  }
  let aviso = null;
  if (estudio.fc_promedio === null && estudio.rr_ms > 0) {
    estudio.fc_promedio = Math.round(60000 / estudio.rr_ms);
    aviso = `El PDF no trae la FC: se calculó con Int RR (60000 / ${estudio.rr_ms} = ${estudio.fc_promedio} lpm).`;
  }
  return { ok: true, estudio, aviso };
}

// paginas: [[items de getTextContent], ...]. Devuelve { ok: true, estudio } (y
// `aviso` si hay algo que revisar) o { ok: false, motivo } si el PDF no es un
// EKG de un formato conocido.
function extraerDatosEKG(paginas) {
  const renglones = paginas.flatMap(ekgLineasDePagina);
  const lineas = renglones.map((r) => r.texto);
  if (!lineas.length) return { ok: false, motivo: 'El PDF es una imagen, sin texto para leer (escaneado, o reimpreso con "Imprimir a PDF"). Cargá el archivo original que exporta el equipo o usá "Cargar a mano".' };
  if (ekgEsBiomedic(lineas.join('\n'))) return extraerBiomedic(paginas);

  const esTitulo = (l) => /^(?:Informe de )?Electrocardiograma$/i.test(l);
  if (!lineas.some(esTitulo) || !lineas.some((l) => /^Identificaci[óo]n(?:\t|$)/i.test(l))) {
    return { ok: false, motivo: 'No parece un informe de electrocardiograma de un formato conocido.' };
  }

  // "Etiqueta : valor" de cada celda. Se queda con la primera aparición: las
  // páginas de trazado no repiten medidas.
  const pares = [];
  lineas.forEach((linea, i) => {
    // Variante "(D2)": las columnas pueden venir pegadas, y la etiqueta larga
    // parte la sigla al renglón de abajo ("Intervalo de : 74ms" / "PQ").
    const siglas = (lineas[i + 1] || '').split('\t').filter((c) => /^(?:P[QR]|QRS|QT ?c?)$/i.test(c));
    for (const celda of linea.replace(/ (?=\(D2\) )/g, '\t').split('\t')) {
      const m = celda.match(/^(?:\(D2\) ?)?([^:]+?)\s*:\s*(.*)$/);
      if (!m) continue;
      const partida = /^(?:Intervalo|Duraci[óo]n) del?$/i.test(m[1]) && siglas.length;
      pares.push([partida ? `${m[1]} ${siglas.shift()}` : m[1], m[2]]);
    }
  });
  const valorDe = (regex) => (pares.find(([etiqueta]) => regex.test(etiqueta)) || [])[1];

  const estudio = {
    diagnostico: ekgSeccion(renglones, /^Conclusi[óo]n(?:es)?$/i),
    comentario: ekgSeccion(renglones, /^Comentarios$/i),
    formato: lineas.some((l) => /^Par[áa]metros observados$/i.test(l)) ? 'acivet' : 'generico',
  };
  for (const [columna, regex] of Object.entries(IDENTIFICACION_EKG)) {
    estudio[columna] = ekgTextoOVacio(valorDe(regex));
  }
  estudio.pdf_especie = ekgEspecie(estudio.pdf_especie);
  estudio.pdf_peso_kg = ekgNumero(valorDe(/^Peso(?: \(kg\))?$/i)) || null; // 0 = sin cargar
  for (const { columna, regex } of MEDIDAS_EKG) estudio[columna] = regex ? ekgNumero(valorDe(regex)) : null;
  estudio.rr_ms = null; // solo Biomedic

  if (!estudio.diagnostico && MEDIDAS_EKG.every(({ columna }) => estudio[columna] === null)) {
    return { ok: false, motivo: MOTIVO_EKG_VACIO };
  }
  return { ok: true, estudio };
}

// Valores que vienen puestos en la carga manual, según la especie de la
// filiación (2026-12-29). Sin especie reconocida no se supone ninguno.
const FORMATO_EKG_MANUAL = 'manual';
const VELOCIDAD_EKG_DEFECTO = 25;
const DEFECTOS_EKG_ESPECIE = {
  canino: { posicion: 'Estación', ritmo_base: 'Arritmia sinusal' },
  felino: { posicion: 'Decúbito esternal', ritmo_base: 'Taquicardia sinusal' },
};

// { columna: valor } de los campos que se completan solos en un estudio.
// Jerarquía (docs/AUTOCOMPLETADO.md): lo escrito por el profesional > el PDF
// (incluida la FC calculada con Int RR) > el módulo anterior. Acá se resuelven
// las dos últimas; lo escrito a mano lo protege actualizarAutocompletadoEKG.
function ekgAutocompletados(datos, { especie, fcClinica }) {
  const valores = {};
  if (datos.fc_promedio == null) valores.fc_promedio = ekgNumero(fcClinica);
  if (datos.formato === FORMATO_EKG_MANUAL) {
    const { posicion = null, ritmo_base = null } = DEFECTOS_EKG_ESPECIE[especie] || {};
    Object.assign(valores, { velocidad_mm_s: VELOCIDAD_EKG_DEFECTO, posicion, ritmo_base });
  }
  return valores;
}

// true si la fila no tiene ningún dato (p. ej. carga manual con todo borrado).
function ekgFilaVacia(fila) {
  return Object.entries(fila).every(([columna, valor]) => valor === null || ['principal', 'formato'].includes(columna));
}
// Qué es una página de un PDF de InPulse, según sus textos: 'trazado' (rótulos de
// derivación y pie con velocidad y ganancia), 'vfc' (análisis de variabilidad) o null.
function ekgTipoDePagina(items) {
  const textos = items.map((i) => (i.str || '').trim());
  if (textos.some((t) => /^An[áa]lisis de la VFC\b/i.test(t))) return 'vfc';
  const derivaciones = textos.some((t) => /^(?:D[1-3]|-?aV[RLF]|V\d)$/.test(t));
  return derivaciones && textos.some((t) => /mm\/s\b.*mm\/mV/i.test(t)) ? 'trazado' : null;
}

// Hoja de InCardioDuo: el trazado entero, con sus rótulos, es una foto; el texto es solo
// el encabezado y el pie. imagenes: [[x, y, ancho, alto], ...] en puntos del PDF.
const EKG_FOTO_AREA_MIN = 0.35; // de la página
const EKG_FOTO_TEXTOS_MAX = 10;
function ekgEsHojaFoto(items, imagenes, [anchoPagina, altoPagina]) {
  return items.filter((i) => (i.str || '').trim()).length <= EKG_FOTO_TEXTOS_MAX
    && imagenes.some(([, , w, h]) => w * h > anchoPagina * altoPagina * EKG_FOTO_AREA_MIN);
}

// Recuadro del trazado de Biomedic con su pie (velocidad, filtros y logo), en
// puntos del PDF: { x, y, ancho, alto }. rectangulos: [[x, y, ancho, alto], ...].
// Es el rectángulo más grande que contiene todos los rótulos de derivación sin
// ser la página entera. null si no se lo encuentra.
function ekgCajaBiomedic(rectangulos, items, [anchoPagina, altoPagina]) {
  const rotulos = items.filter((i) => /^(?:I{1,3}|-?aV[RLF]|V\d)$/.test((i.str || '').trim())).map((i) => i.transform.slice(4));
  if (rotulos.length < 2) return null;
  const caja = rectangulos
    .filter(([x, y, w, h]) => w * h < anchoPagina * altoPagina * 0.9
      && rotulos.every(([a, b]) => a >= x && a <= x + w && b >= y && b <= y + h))
    .sort((a, b) => b[2] * b[3] - a[2] * a[3])[0];
  return caja ? { x: caja[0] - 3, y: caja[1] - 24, ancho: caja[2] + 6, alto: caja[3] + 27 } : null;
}

// Páginas que viajan a n8n: primero el estudio principal; en cada estudio, el
// trazado y después la VFC. Sin las quitadas ni las de un paciente que no
// coincide con la filiación y que el profesional no confirmó.
function ekgPaginasAdjuntas(estudios) {
  return [...estudios].sort((a, b) => Number(b.principal) - Number(a.principal))
    .filter((e) => !e.difiere || e.confirmado)
    .flatMap((e) => [...e.trazados].sort((a, b) => Number(a.tipo === 'vfc') - Number(b.tipo === 'vfc')))
    .filter((t) => !t.quitado);
}
// <<< PARSER-EKG-PURO

// Lee todas las páginas de un PDF: [[items de texto], ...].
async function leerPaginasPdf(archivo) {
  const pdf = await pdfjsLib.getDocument({ data: await archivo.arrayBuffer() }).promise;
  const paginas = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i);
    paginas.push((await page.getTextContent()).items);
  }
  return paginas;
}

// --- Trazado (2026-12-29) ---------------------------------------------------
// Es un dibujo vectorial del PDF: se dibuja en un canvas y viaja como PNG de 16
// colores, que en líneas finas pesa mucho menos que un JPEG y no las ensucia.
const SIN_NOMBRE_FILIACION = 'sin nombre';
const TRAZADO_LADO_PX = 2000;
const TRAZADO_CALIDAD = 0.85; // del JPEG, si no se puede hacer el PNG
// El webhook de n8n acepta 16 MB por envío: se deja margen para el resto.
const TRAZADO_MAX_MB = 12;

async function rectangulosDePagina(page) {
  const { OPS, Util } = pdfjsLib;
  const lista = await page.getOperatorList();
  const coordenadas = { [OPS.moveTo]: 2, [OPS.lineTo]: 2, [OPS.curveTo]: 6, [OPS.curveTo2]: 4, [OPS.curveTo3]: 4, [OPS.closePath]: 0, [OPS.rectangle]: 4 };
  const rectangulos = [];
  const pila = [];
  let matriz = [1, 0, 0, 1, 0, 0];
  lista.fnArray.forEach((fn, i) => {
    const args = lista.argsArray[i];
    if (fn === OPS.save) pila.push(matriz);
    else if (fn === OPS.restore) matriz = pila.pop() || matriz;
    else if (fn === OPS.transform) matriz = Util.transform(matriz, args);
    else if (fn === OPS.constructPath) {
      let c = 0;
      for (const op of args[0]) {
        if (op === OPS.rectangle) {
          const [x, y, w, h] = args[1].slice(c, c + 4);
          const a = Util.applyTransform([x, y], matriz);
          const b = Util.applyTransform([x + w, y + h], matriz);
          rectangulos.push([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])]);
        }
        c += coordenadas[op];
      }
    }
  });
  return rectangulos;
}

// >>> IMAGEN-LIVIANA-PURO
// Parte del dibujo (lo que no es fondo blanco) que puede quedar con un color
// claramente distinto del original antes de pasar a más colores.
const COLORES_DESVIO_MAX = 0.01;

// Píxeles RGBA -> { paleta: [0xRRGGBB], indices, desvio }. Toma los colores más
// usados y bien separados entre sí, y lleva cada píxel al más parecido.
function reducirColores(rgba, maximo) {
  const total = rgba.length / 4;
  const usos = new Map();
  for (let q = 0; q < rgba.length; q += 4) {
    const color = (rgba[q] << 16) | (rgba[q + 1] << 8) | rgba[q + 2];
    usos.set(color, (usos.get(color) || 0) + 1);
  }
  const distancia = (a, b) => ((a >> 16) - (b >> 16)) ** 2 + (((a >> 8) & 255) - ((b >> 8) & 255)) ** 2 + ((a & 255) - (b & 255)) ** 2;
  const orden = [...usos].sort((a, b) => b[1] - a[1]);
  const paleta = [];
  for (const minima of maximo <= 16 ? [900, 400, 100, 0] : [100, 0]) {
    for (const [color] of orden) {
      if (paleta.length >= maximo) break;
      if (paleta.every((p) => distancia(p, color) > minima)) paleta.push(color);
    }
  }
  const destino = new Map();
  let dibujo = 0;
  let desviados = 0;
  for (const [color, veces] of orden) {
    let mejor = 0;
    let menor = Infinity;
    paleta.forEach((p, i) => {
      const d = distancia(p, color);
      if (d < menor) { menor = d; mejor = i; }
    });
    destino.set(color, mejor);
    if (distancia(color, 0xffffff) > 900) {
      dibujo += veces;
      if (menor > 1600) desviados += veces;
    }
  }
  const indices = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) indices[i] = destino.get((rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2]);
  return { paleta, indices, desvio: dibujo ? desviados / dibujo : 0 };
}

// Caja del dibujo sin los márgenes blancos, con unos píxeles de aire: [x, y, ancho, alto].
function cajaSinMargenes(rgba, ancho, alto) {
  let [x0, y0, x1, y1] = [ancho, alto, -1, -1];
  for (let y = 0; y < alto; y += 1) {
    for (let x = 0; x < ancho; x += 1) {
      const q = (y * ancho + x) * 4;
      if (rgba[q] < 245 || rgba[q + 1] < 245 || rgba[q + 2] < 245) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
  }
  if (x1 < 0) return [0, 0, ancho, alto]; // hoja en blanco
  x0 = Math.max(0, x0 - 6);
  y0 = Math.max(0, y0 - 6);
  return [x0, y0, Math.min(ancho, x1 + 7) - x0, Math.min(alto, y1 + 7) - y0];
}

// PNG con paleta. `comprimir`: bytes -> Promise de sus bytes en formato zlib.
async function armarPng({ paleta, indices }, ancho, alto, comprimir) {
  const bits = paleta.length <= 16 ? 4 : 8;
  const fila = Math.ceil((ancho * bits) / 8);
  // Dos versiones de los datos, y queda la que pesa menos: tal cual, y como
  // diferencia con el renglón de arriba.
  const [directo, resta] = [new Uint8Array((fila + 1) * alto), new Uint8Array((fila + 1) * alto)];
  for (let y = 0; y < alto; y += 1) {
    const inicio = y * (fila + 1) + 1;
    for (let x = 0; x < ancho; x += 1) {
      const v = indices[y * ancho + x];
      if (bits === 8) directo[inicio + x] = v;
      else directo[inicio + (x >> 1)] |= x & 1 ? v : v << 4;
    }
    resta[inicio - 1] = 2;
    for (let i = inicio; i < inicio + fila; i += 1) resta[i] = directo[i] - (y ? directo[i - fila - 1] : 0);
  }
  const [a, b] = [await comprimir(directo), await comprimir(resta)];
  const trozo = (tipo, datos) => {
    const salida = new Uint8Array(datos.length + 12);
    const vista = new DataView(salida.buffer);
    vista.setUint32(0, datos.length);
    for (let i = 0; i < 4; i += 1) salida[4 + i] = tipo.charCodeAt(i);
    salida.set(datos, 8);
    let crc = -1;
    for (let i = 4; i < datos.length + 8; i += 1) {
      crc ^= salida[i];
      for (let k = 0; k < 8; k += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    vista.setUint32(datos.length + 8, ~crc >>> 0);
    return salida;
  };
  const cabecera = new Uint8Array(13);
  new DataView(cabecera.buffer).setUint32(0, ancho);
  new DataView(cabecera.buffer).setUint32(4, alto);
  cabecera.set([bits, 3], 8); // 3: color con paleta
  const partes = [
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), trozo('IHDR', cabecera),
    trozo('PLTE', Uint8Array.from(paleta.flatMap((c) => [c >> 16, (c >> 8) & 255, c & 255]))),
    trozo('IDAT', a.length < b.length ? a : b), trozo('IEND', new Uint8Array(0)),
  ];
  const png = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  partes.reduce((desde, p) => { png.set(p, desde); return desde + p.length; }, 0);
  return png;
}
// <<< IMAGEN-LIVIANA-PURO

const comprimirZlib = async (bytes) => new Uint8Array(await new Response(
  new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate')),
).arrayBuffer());

function bytesABase64(bytes) {
  let texto = '';
  for (let i = 0; i < bytes.length; i += 32768) texto += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(texto);
}

// Canvas -> { png, coloresRaros } y, recortado, también { hoja: [ancho, alto], caja: [x, y] }.
// Con 16 colores; si el dibujo trae otros (coloresRaros), con 256. Sin `png` si tampoco
// alcanza o si el navegador no sabe comprimir: ahí queda el JPEG de siempre.
async function canvasAPng(canvas, recortar) {
  if (typeof CompressionStream === 'undefined') return {};
  const { width, height } = canvas;
  const contexto = canvas.getContext('2d');
  const caja = recortar
    ? cajaSinMargenes(contexto.getImageData(0, 0, width, height).data, width, height)
    : [0, 0, width, height];
  const { data } = contexto.getImageData(...caja);
  for (const colores of [16, 256]) {
    const reducida = reducirColores(data, colores);
    if (reducida.desvio <= COLORES_DESVIO_MAX) {
      const png = bytesABase64(await armarPng(reducida, caja[2], caja[3], comprimirZlib));
      return { png, coloresRaros: colores > 16, ...(recortar && { hoja: [width, height], caja: caja.slice(0, 2) }) };
    }
  }
  return { coloresRaros: true };
}

// Lo que viaja de una imagen de anexo, sin los datos propios del panel.
const imagenAnexo = ({ png, jpeg, hoja, caja }) => (png ? { png, ...(hoja && { hoja, caja }) } : { jpeg });
const fuenteImagen = ({ png, jpeg }) => (png ? `data:image/png;base64,${png}` : `data:image/jpeg;base64,${jpeg}`);

// Dibuja la página (o solo la caja) a TRAZADO_LADO_PX. Devuelve lo de canvasAPng, o con `jpeg` en vez de `png`.
async function dibujarTrazado(page, caja, recortar) {
  const base = page.getViewport({ scale: 1 });
  const ancho = caja ? caja.ancho : base.width;
  const alto = caja ? caja.alto : base.height;
  const scale = TRAZADO_LADO_PX / Math.max(ancho, alto);
  const viewport = page.getViewport(caja
    ? { scale, offsetX: -(caja.x - page.view[0]) * scale, offsetY: -(page.view[3] - caja.y - alto) * scale }
    : { scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(ancho * scale);
  canvas.height = Math.round(alto * scale);
  const canvasContext = canvas.getContext('2d');
  canvasContext.fillStyle = '#fff'; // el JPEG no tiene transparencia
  canvasContext.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext, viewport }).promise;
  const imagen = await canvasAPng(canvas, recortar).catch(() => ({}));
  if (!imagen.png) imagen.jpeg = canvas.toDataURL('image/jpeg', TRAZADO_CALIDAD).split(',')[1];
  canvas.width = 0; // libera la memoria del canvas
  return imagen;
}

// [{ tipo: 'recuadro' | 'trazado' | 'vfc', ...imagen }] de un PDF de EKG ya reconocido.
async function leerTrazadosPdf(archivo, formato) {
  const pdf = await pdfjsLib.getDocument({ data: await archivo.arrayBuffer() }).promise;
  try {
    const trazados = [];
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const { items } = await page.getTextContent();
      if (formato === 'biomedic') {
        const { width, height } = page.getViewport({ scale: 1 });
        const caja = page.rotate === 0 && ekgCajaBiomedic(await rectangulosDePagina(page), items, [width, height]);
        if (caja) trazados.push({ tipo: 'recuadro', ...await dibujarTrazado(page, caja, true) });
      } else {
        const { width, height } = page.getViewport({ scale: 1 });
        const esFoto = formato === 'acivet' && ekgEsHojaFoto(items, await imagenesDePagina(page), [width, height]);
        const tipo = ekgTipoDePagina(items) || (esFoto ? 'trazado' : null);
        if (tipo) trazados.push({ tipo, ...await dibujarTrazado(page, null, true) });
      }
    }
    return trazados;
  } finally {
    pdf.destroy();
  }
}

const megasTrazado = (trazados) => trazados.reduce((total, t) => total + (t.png || t.jpeg).length, 0) / 1048576;

function paginasAdjuntasEKG() {
  return ekgPaginasAdjuntas(estudiosEKG.map((estudio) => ({
    ...estudio, principal: estudio.tarjeta.querySelector('.ekg-principal').checked,
  })));
}

// Estado del trazado en la tarjeta: qué se adjunta, y si falta confirmar.
function actualizarTrazadoEKG(estudio) {
  const { tarjeta, trazados, difiere, confirmado, errorTrazado, datos } = estudio;
  if (datos.formato === FORMATO_EKG_MANUAL || estudio.precargado) return;
  const adjuntos = ekgPaginasAdjuntas([estudio]);
  let texto;
  if (errorTrazado) texto = `⚠️ No se pudo preparar el trazado (${errorTrazado}). El informe sale sin él.`;
  else if (!trazados.length) texto = 'Este PDF no trae trazado: el informe sale sin él.';
  else if (difiere && !confirmado) texto = `⛔ El trazado NO se adjunta: ${difiere === SIN_NOMBRE_FILIACION ? 'falta el nombre del paciente en la filiación' : 'el PDF no coincide con la filiación'}. Si es correcto, confirmalo.`;
  else if (!adjuntos.length) texto = 'No se adjunta el trazado: quitaste todas las páginas.';
  else texto = `📎 Se ${adjuntos.length === 1 ? 'adjunta 1 página' : `adjuntan ${adjuntos.length} páginas`} al final del informe (${megasTrazado(adjuntos).toFixed(1).replace('.', ',')} MB).`;
  // Aviso para revisar: el modo liviano está probado con los colores de siempre.
  if (adjuntos.some((t) => t.coloresRaros)) texto += ' ⚠️ Trae colores distintos de los habituales: va con más calidad y pesa más. Mirá que se vea bien.';
  tarjeta.querySelector('.ekg-trazado').hidden = false;
  tarjeta.querySelector('.ekg-trazado-estado').textContent = texto;
  tarjeta.querySelector('.ekg-trazado-confirmar').hidden = !(difiere && trazados.length);
  tarjeta.querySelector('.ekg-trazado-confirmar input').checked = confirmado;
  tarjeta.querySelector('.ekg-miniaturas').classList.toggle('ekg-sin-confirmar', Boolean(difiere && !confirmado));
}

function armarTrazadoEKG(estudio) {
  const { tarjeta, trazados } = estudio;
  const zona = tarjeta.querySelector('.ekg-miniaturas');
  trazados.forEach((trazado, i) => {
    const nombre = trazado.tipo === 'vfc' ? 'Variabilidad cardíaca (VFC)' : `Trazado${trazados.length > 1 ? ` (página ${i + 1})` : ''}`;
    const figura = document.createElement('figure');
    const imagen = document.createElement('img');
    const pie = document.createElement('figcaption');
    const boton = document.createElement('button');
    imagen.src = fuenteImagen(trazado);
    imagen.alt = nombre;
    pie.textContent = nombre;
    boton.type = 'button';
    boton.className = 'btn btn-secundario';
    const pintar = () => {
      boton.textContent = trazado.quitado ? 'Volver a incluir' : 'Quitar';
      boton.setAttribute('aria-label', `${boton.textContent}: ${nombre}`);
      figura.classList.toggle('ekg-quitada', Boolean(trazado.quitado));
    };
    boton.addEventListener('click', () => {
      trazado.quitado = !trazado.quitado;
      pintar();
      actualizarTrazadoEKG(estudio);
    });
    pintar();
    figura.append(imagen, pie, boton);
    zona.appendChild(figura);
  });
  tarjeta.querySelector('.ekg-trazado-confirmar input').addEventListener('change', ({ target }) => {
    estudio.confirmado = target.checked;
    actualizarTrazadoEKG(estudio);
  });
}

// payload.trazados_ekg: [{ tipo, png, hoja, caja }] (o { tipo, jpeg }) en el orden en que van al informe, o null.
function leerTrazadosEKG() {
  if (ekgOmitido) return null;
  actualizarAvisosPacienteEKG(); // por si la filiación cambió sin evento
  const paginas = paginasAdjuntasEKG().map((t) => ({ tipo: t.tipo, ...imagenAnexo(t) }));
  return paginas.length ? paginas : null;
}

const TEXTOS_EKG = { diagnostico: 'Diagnóstico', comentario: 'Comentario' };
// Campos del formulario clásico. Se completan solo en la carga manual: con PDF
// quedan deshabilitados los que el PDF no trae. Las opciones se guardan TAL CUAL. Una casilla sin marcar viaja como
// null: no es lo mismo que "ausente".
const OPCIONES_SOBRECARGA_EKG = [
  'Conservado', 'Sobrecarga eléctrica bilateral', 'Sobrecarga eléctrica derecha', 'Sobrecarga eléctrica izquierda',
];
const CAMPOS_EKG = [
  { columna: 'posicion', etiqueta: 'Posición', opciones: ['Decúbito lateral derecho', 'Decúbito lateral izquierdo', 'Estación', 'Decúbito esternal'] },
  { columna: 'velocidad_mm_s', etiqueta: 'Velocidad de corrido (mm/seg)', tipo: 'number' },
  { columna: 'ritmo_base', etiqueta: 'Ritmo de base', tipo: 'text' },
  { columna: 'disrritmias', etiqueta: 'Disrritmias y/o trastornos de la conducción', tipo: 'text' },
  { columna: 'eem', etiqueta: 'EEM (eje eléctrico medio)', opciones: ['Conservado', 'Izquierdo', 'Derecho'] },
  { columna: 'atriograma', etiqueta: 'Atriograma', opciones: OPCIONES_SOBRECARGA_EKG },
  { columna: 'ventriculograma', etiqueta: 'Ventriculograma', opciones: OPCIONES_SOBRECARGA_EKG },
  { columna: 'desnivel_st', etiqueta: 'Desnivel ST', tipo: 'checkbox' },
  { columna: 'slurring', etiqueta: 'Slurring', tipo: 'checkbox' },
  { columna: 'defecto_conduccion_iv', etiqueta: 'Defecto de conducción IV', tipo: 'checkbox' },
];

// { datos, tarjeta, trazados, errorTrazado, difiere, confirmado, precargado }, uno por PDF,
// carga manual o estudio de la consulta anterior
const estudiosEKG = [];
let ekgLeyendo = 0; // PDF en lectura: no se puede enviar hasta que terminen
let ekgOmitido = false; // botón "Omitir": no se guarda ni se informa nada del EKG
let ekgContador = 0; // para ids y nombres únicos de los campos de cada tarjeta

// Vuelve a completar los campos automáticos cuando cambia su origen (especie o
// FC del examen clínico). No toca los que el profesional editó.
function actualizarAutocompletadoEKG() {
  const origen = {
    especie: document.getElementById('paciente-especie').value,
    fcClinica: document.getElementById('clinica-fc').value,
  };
  estudiosEKG.forEach(({ datos, tarjeta }) => {
    for (const [columna, valor] of Object.entries(ekgAutocompletados(datos, origen))) {
      const control = tarjeta.querySelector(`[data-columna="${columna}"]`);
      if (!control.dataset.editado) control.value = valor == null ? '' : valor;
    }
  });
}
window.actualizarAutocompletadoEKG = actualizarAutocompletadoEKG;

// Al cambiar la especie, la posición y el ritmo de una carga manual vuelven al valor
// de la nueva, aunque estuvieran editados. Un PDF no se toca.
function reiniciarDefectosEKG() {
  estudiosEKG.filter(({ datos }) => datos.formato === FORMATO_EKG_MANUAL).forEach(({ tarjeta }) => {
    ['posicion', 'ritmo_base'].forEach((columna) => { delete tarjeta.querySelector(`[data-columna="${columna}"]`).dataset.editado; });
  });
  actualizarAutocompletadoEKG();
}

// PDF y carga manual son excluyentes. Al revés también: con una carga manual
// abierta hay que quitarla antes de subir un PDF, para no perder lo escrito.
function actualizarExclusividadEKG() {
  // Un estudio precargado no bloquea nada: lo reemplaza el que se cargue.
  const nuevos = estudiosEKG.filter(({ precargado }) => !precargado);
  const hayManual = nuevos.some(({ datos }) => datos.formato === FORMATO_EKG_MANUAL);
  const hayPdf = nuevos.length > 0 && !hayManual;
  document.getElementById('ekg-manual').hidden = hayPdf || ekgLeyendo > 0;
  document.getElementById('ekg-pdf-input').disabled = hayManual;
  document.getElementById('ekg-aviso-manual').hidden = !hayManual;
}

function alternarOmitirEKG() {
  ekgOmitido = !ekgOmitido;
  detenerDictadoActivo();
  document.getElementById('ekg-contenido').hidden = ekgOmitido;
  document.getElementById('ekg-aviso-omitido').hidden = !ekgOmitido;
  document.getElementById('ekg-titulo-omitido').hidden = !ekgOmitido;
  document.getElementById('ekg-omitir').textContent = ekgOmitido ? 'Volver a incluir' : 'Omitir';
}

// Compara el paciente de un PDF (EKG o presión) con la filiación. `difiere`: qué
// no coincide, para el aviso. `motivo`: '' si no hace falta confirmar nada.
function compararPacientePdf(datos) {
  const limpiar = (t) => normalizarTexto(t || '').replace(/[^a-z0-9]/g, '');
  const nombre = limpiar(document.getElementById('paciente-nombre').value);
  const especie = document.getElementById('paciente-especie').value;
  // El tutor puede venir como "Pérez, Juan": alcanza con una palabra en común.
  const palabras = (t) => normalizarTexto(t || '').split(/[^a-z0-9]+/).filter((p) => p.length > 2);
  const tutor = palabras(document.getElementById('tutor-nombre').value);
  const tutorPdf = palabras(datos.pdf_tutor);
  const delPdf = limpiar(datos.pdf_nombre);
  const difiere = [];
  if (nombre && delPdf && !nombre.includes(delPdf) && !delPdf.includes(nombre)) difiere.push(`el nombre (el PDF dice "${datos.pdf_nombre}")`);
  if (['canino', 'felino'].includes(datos.pdf_especie) && especie && datos.pdf_especie !== especie) difiere.push(`la especie (el PDF dice "${datos.pdf_especie}")`);
  if (tutor.length && tutorPdf.length && !tutorPdf.some((p) => tutor.includes(p))) difiere.push(`el tutor (el PDF dice "${datos.pdf_tutor}")`);
  // Con el nombre de la filiación vacío no se puede comparar: también hay que confirmar.
  const motivo = difiere.join('|') || (delPdf && !nombre ? SIN_NOMBRE_FILIACION : '');
  return { nombre, difiere, motivo };
}

// Avisa si el PDF parece de otro paciente. No bloquea el envío, pero el trazado
// (que puede llevar el nombre del otro animal) no se adjunta sin confirmación.
function actualizarAvisosPacienteEKG() {
  estudiosEKG.forEach((estudio) => {
    const { datos, tarjeta } = estudio;
    const { nombre, difiere, motivo } = compararPacientePdf(datos);
    const aviso = tarjeta.querySelector('.ekg-aviso-paciente');
    aviso.textContent = difiere.length
      ? `⚠️ No coincide ${difiere.join(' ni ')} con la filiación de esta consulta. Revisá que el PDF sea del animal correcto.`
      : '';
    aviso.hidden = difiere.length === 0;
    // La confirmación vale solo para ese paciente y esa diferencia.
    if (motivo !== estudio.difiere || nombre !== estudio.comparadoCon) estudio.confirmado = false;
    estudio.difiere = motivo;
    estudio.comparadoCon = nombre;
    actualizarTrazadoEKG(estudio);
  });
}
window.actualizarAvisosPacienteEKG = actualizarAvisosPacienteEKG;

// Diagnóstico y comentario: solo lectura hasta tocar ✏️, que abre un cuadro
// aparte (texto o dictado) para reemplazar o agregar al texto del PDF.
function armarTextoEKG(tarjeta, columna, valor, numero) {
  const nodo = document.getElementById('plantilla-ekg-texto').content.cloneNode(true).firstElementChild;
  const texto = nodo.querySelector('.ekg-texto');
  const editor = nodo.querySelector('.ekg-editor');
  const cuadro = nodo.querySelector('.ekg-editor-texto');
  const dictar = nodo.querySelector('.btn-dictado');
  nodo.querySelector('.ekg-texto-titulo').textContent = TEXTOS_EKG[columna];
  texto.dataset.columna = columna;
  texto.setAttribute('aria-label', TEXTOS_EKG[columna]);
  texto.value = valor || '';
  cuadro.id = `ekg-${numero}-${columna}-editor`;
  dictar.dataset.target = cuadro.id;
  tarjeta.querySelector('.ekg-textos').appendChild(nodo);

  const cerrar = () => { detenerDictadoActivo(); editor.hidden = true; };
  const aplicar = (agregar) => {
    const nuevo = cuadro.value.trim();
    if (!nuevo) { cuadro.focus(); return; }
    texto.value = agregar && texto.value.trim() ? `${texto.value.trim()}\n${nuevo}` : nuevo;
    cerrar();
  };
  nodo.querySelector('.ekg-editar').addEventListener('click', () => {
    if (!editor.hidden) return;
    cuadro.value = '';
    editor.hidden = false;
    cuadro.focus();
  });
  nodo.querySelector('.ekg-traer').addEventListener('click', () => {
    detenerDictadoActivo();
    cuadro.value = texto.value;
    cuadro.focus();
  });
  nodo.querySelector('.ekg-reemplazar').addEventListener('click', () => aplicar(false));
  nodo.querySelector('.ekg-agregar').addEventListener('click', () => aplicar(true));
  nodo.querySelector('.ekg-cancelar').addEventListener('click', cerrar);
}

function armarCampoEKG({ columna, etiqueta, tipo, opciones }, valor) {
  const label = document.createElement('label');
  const control = document.createElement(opciones ? 'select' : 'input');
  control.dataset.columna = columna;
  if (tipo === 'checkbox') {
    label.className = 'ekg-casilla';
    control.type = tipo;
    control.checked = valor === true;
    label.append(control, ` ${etiqueta}`);
    return label;
  }
  label.className = 'campo-label';
  label.textContent = etiqueta;
  control.className = 'input-control';
  if (opciones) control.append(new Option('—', ''), ...opciones.map((o) => new Option(o, o)));
  else control.type = tipo;
  if (tipo === 'number') control.step = 'any';
  control.value = valor == null ? '' : valor;
  label.appendChild(control);
  return label;
}

function leerCampoEKG(control) {
  if (control.type === 'checkbox') return control.checked || null;
  if (control.type === 'number') return ekgNumero(control.value);
  return control.value.trim() || null;
}

function quitarEstudiosEKG(estudios) {
  detenerDictadoActivo();
  estudios.forEach((estudio) => {
    estudiosEKG.splice(estudiosEKG.indexOf(estudio), 1);
    estudio.tarjeta.remove();
  });
  actualizarExclusividadEKG();
}

// Un estudio nuevo reemplaza a los precargados de la consulta anterior.
function agregarEstudioEKG(datos, { trazados = [], errorTrazado = null, precargado = false } = {}) {
  if (!precargado) quitarEstudiosEKG(estudiosEKG.filter((estudio) => estudio.precargado));
  ekgContador += 1;
  const numero = ekgContador;
  const tarjeta = document.getElementById('plantilla-ekg').content.cloneNode(true).firstElementChild;
  const manual = datos.formato === FORMATO_EKG_MANUAL;
  tarjeta.querySelector('.ekg-archivo').textContent = manual ? 'Carga manual (sin PDF)' : datos.archivo_original;
  if (precargado) tarjeta.querySelector('.ekg-archivo').textContent = 'Consulta anterior (solo datos, sin trazado)';
  // Paciente y tutor no se repiten acá: los del PDF solo se usan para el aviso.
  tarjeta.querySelector('.ekg-identificacion').textContent = datos.codigo_referencia ? `Ref. ${datos.codigo_referencia}` : '';
  tarjeta.querySelector('.ekg-principal').checked = estudiosEKG.length === 0;

  const medidas = tarjeta.querySelector('.ekg-medidas');
  for (const campo of MEDIDAS_EKG) medidas.appendChild(armarCampoEKG({ ...campo, tipo: 'number' }, datos[campo.columna]));
  const registro = tarjeta.querySelector('.ekg-registro');
  for (const campo of CAMPOS_EKG) {
    const nodo = armarCampoEKG(campo, datos[campo.columna]);
    nodo.querySelector('[data-columna]').disabled = !manual && datos[campo.columna] == null;
    registro.appendChild(nodo);
  }
  // Solo lo que cambia el profesional dispara estos eventos.
  ['input', 'change'].forEach((evento) => tarjeta.addEventListener(evento, ({ target }) => {
    if (target.dataset.columna) target.dataset.editado = 'si';
  }));

  // Se agrega antes de armar los textos: el dictado busca su campo por id.
  document.getElementById('ekg-estudios').appendChild(tarjeta);
  if (!manual) for (const columna of Object.keys(TEXTOS_EKG)) armarTextoEKG(tarjeta, columna, datos[columna], numero);
  tarjeta.querySelectorAll('.btn-dictado').forEach(prepararBotonDictado);

  // Lo precargado ya es un valor cargado: el autocompletado no lo cambia.
  if (precargado) tarjeta.querySelectorAll('[data-columna]').forEach((control) => { control.dataset.editado = 'si'; });

  const estudio = { datos, tarjeta, trazados, errorTrazado, difiere: '', confirmado: false, precargado };
  estudiosEKG.push(estudio);
  armarTrazadoEKG(estudio);
  tarjeta.querySelector('.ekg-quitar').addEventListener('click', () => {
    detenerDictadoActivo();
    const eraPrincipal = tarjeta.querySelector('.ekg-principal').checked;
    estudiosEKG.splice(estudiosEKG.indexOf(estudio), 1);
    tarjeta.remove();
    if (eraPrincipal && estudiosEKG.length) estudiosEKG[0].tarjeta.querySelector('.ekg-principal').checked = true;
    actualizarExclusividadEKG();
  });
  actualizarAutocompletadoEKG();
  actualizarExclusividadEKG();
  actualizarAvisosPacienteEKG();
}

// payload.datos_ekg: una fila por estudio, con las columnas de la tabla
// datos_ekg (menos id, atencion_id, profesional_id y created_at, que los
// resuelve n8n / la base). null si no se cargó ningún EKG o si se tocó
// "Omitir". Una carga manual sin cambios SÍ viaja: el profesional acepta los
// valores que venían puestos.
function leerEstudiosEKG() {
  if (ekgOmitido) return null;
  actualizarAutocompletadoEKG();
  const filas = estudiosEKG.map(({ datos, tarjeta }) => {
    const fila = { ...datos, principal: tarjeta.querySelector('.ekg-principal').checked };
    tarjeta.querySelectorAll('.ekg-medidas [data-columna], .ekg-registro [data-columna]').forEach((control) => {
      fila[control.dataset.columna] = leerCampoEKG(control);
    });
    tarjeta.querySelectorAll('.ekg-texto').forEach((campo) => {
      fila[campo.dataset.columna] = campo.value.trim() || null;
    });
    return fila;
  }).filter((fila) => !ekgFilaVacia(fila));
  if (!filas.length) return null;
  if (!filas.some((fila) => fila.principal)) filas[0].principal = true;
  // Supabase exige que todas las filas de un mismo insert tengan las mismas claves.
  const columnas = [...new Set(filas.flatMap(Object.keys))];
  return filas.map((fila) => Object.fromEntries(columnas.map((c) => [c, fila[c] ?? null])));
}

// Motivo por el que todavía no se puede enviar, o null.
function pendienteEKG() {
  if (ekgOmitido) return null;
  if (ekgLeyendo > 0) return 'Todavía se está leyendo un PDF de electrocardiograma. Esperá un momento y volvé a enviar.';
  const sinAplicar = estudiosEKG.some(({ tarjeta }) => Array.from(tarjeta.querySelectorAll('.ekg-editor'))
    .some((editor) => !editor.hidden && editor.querySelector('.ekg-editor-texto').value.trim()));
  if (sinAplicar) return 'Hay un texto del electrocardiograma sin aplicar: tocá "Reemplazar", "Agregar" o "Cancelar" antes de enviar.';
  return megasTrazado(paginasAdjuntasEKG()) > TRAZADO_MAX_MB
    ? 'Hay demasiadas páginas de trazado para un solo envío: quitá alguna en el bloque Electrocardiograma.'
    : null;
}

const inputEkgPdf = document.getElementById('ekg-pdf-input');
if (inputEkgPdf) {
  inputEkgPdf.addEventListener('change', async () => {
    const archivos = Array.from(inputEkgPdf.files || []);
    if (!archivos.length) return;
    inputEkgPdf.value = ''; // permite volver a elegir el mismo archivo
    const log = document.getElementById('ekg-pdf-log');
    const escribirLog = (txt) => { log.textContent = txt; log.hidden = false; };
    if (typeof pdfjsLib === 'undefined') {
      escribirLog('❌ PDF.js no cargó (revisá la conexión o los <script> de index.html).');
      return;
    }

    ekgLeyendo += 1;
    actualizarExclusividadEKG();
    escribirLog('📄 Procesando PDF...');
    const mensajes = [];
    try {
      for (const archivo of archivos) {
        try {
          const lectura = extraerDatosEKG(await leerPaginasPdf(archivo));
          if (!lectura.ok) {
            mensajes.push(`❌ ${archivo.name}: ${lectura.motivo} No se completó nada.`);
            continue;
          }
          const datos = { ...lectura.estudio, archivo_original: archivo.name };
          const repetido = estudiosEKG.some(({ datos: d, precargado }) => !precargado && (datos.codigo_referencia
            ? d.codigo_referencia === datos.codigo_referencia && d.pdf_nombre === datos.pdf_nombre
            : d.archivo_original === datos.archivo_original));
          if (repetido) {
            mensajes.push(`⚠️ ${archivo.name}: ese estudio ya está cargado.`);
            continue;
          }
          // Si el trazado falla, los datos ya leídos no se pierden.
          const trazado = await leerTrazadosPdf(archivo, datos.formato)
            .then((trazados) => ({ trazados }), (error) => ({ errorTrazado: error.message }));
          agregarEstudioEKG(datos, trazado);
          const leidas = MEDIDAS_EKG.filter(({ columna }) => datos[columna] != null).length;
          mensajes.push(`✅ ${archivo.name}: ${leidas} medida(s)${datos.diagnostico ? '' : ', sin diagnóstico en el PDF'}.${lectura.aviso ? ` ${lectura.aviso}` : ''} Revisá los datos antes de enviar.`);
        } catch (error) {
          mensajes.push(`❌ ${archivo.name}: no se pudo leer el PDF, puede estar dañado (${error.message}). No se completó nada.`);
        }
      }
    } finally {
      ekgLeyendo -= 1;
      actualizarExclusividadEKG();
      window.actualizarBotonesLimpiar?.();
    }
    escribirLog(mensajes.join('\n'));
  });
  document.getElementById('ekg-manual').addEventListener('click', () => {
    agregarEstudioEKG({ formato: FORMATO_EKG_MANUAL });
  });
  document.getElementById('ekg-omitir').addEventListener('click', alternarOmitirEKG);
  ['paciente-nombre', 'paciente-especie', 'tutor-nombre'].forEach((id) => {
    document.getElementById(id).addEventListener('change', actualizarAvisosPacienteEKG);
  });
  document.getElementById('paciente-especie').addEventListener('change', actualizarAutocompletadoEKG);
  document.getElementById('clinica-fc').addEventListener('input', actualizarAutocompletadoEKG);
}

// ---------------------------------------------------------------------------
// 8.ter Presión arterial — PDF de InPulse + payload.datos_presion (2026-12-30)
// ---------------------------------------------------------------------------
// Una sola presión por atención, en Constantes fisiológicas. El PDF se lee en el
// navegador: sus medias completan PAS/PAM/PAD (editables) y su bloque de
// resultados viaja como imagen para el final del informe. No se leen ni se mandan
// la fecha, la Ref, el método, los medicamentos ni las mediciones individuales.
// tests/presion.test.mjs recorta el bloque entre los marcadores.

// >>> PRESION-PURO
// Sugerencias de la carga manual por especie. No son valores cargados.
const SUGERENCIAS_PRESION = {
  canino: { pas: 145, pam: 115, pad: 95 },
  felino: { pas: 150, pam: 135, pad: 95 },
};

const PRESION_TITULO = /^(?:Informe de presi[óo]n|Relat[óo]rio de press[ãa]o) arterial$/i;
const PRESION_ENCABEZADO = /^(?:Medici[óo]n|Aferi[çc][ãa]o)$/i;
const PRESION_MEDIA = /^M[ée]dia$/i;
const PRESION_SECCION = /^(?:Coment[áa]rios|Conclus(?:iones|i[óo]n|[õo]es))(?:\s|$)/i;

// "214 ± 20 mmHg" -> [214, 20] ; "144 mmHg" (una sola medición) -> [144, null]
function presionValor(celda) {
  const m = String(celda || '').match(/^(\d+(?:[.,]\d+)?)(?:\s*±\s*(\d+(?:[.,]\d+)?))?\s*mmHg$/i);
  const numero = (t) => (t == null ? null : Number(t.replace(',', '.')));
  return m ? [numero(m[1]), numero(m[2])] : null;
}

// Texto de Comentarios o Conclusiones: al lado del título y en los renglones de
// abajo. La firma se reconoce porque va corrida a la derecha.
function presionSeccion(lineas, titulo) {
  const inicio = lineas.findIndex((l) => titulo.test(l.texto));
  if (inicio === -1) return null;
  const texto = [lineas[inicio].texto.replace(PRESION_SECCION, '')];
  for (const { x, texto: l } of lineas.slice(inicio + 1)) {
    if (x > lineas[inicio].x + 80 || PRESION_SECCION.test(l)) break;
    if (/^(?:CRMV\b|InPulse\b|Generado el\b|Gerado em\b|INPULSESIGNATURE|Firmado electr|\d+ ?\/ ?\d+$)/i.test(l)) break;
    texto.push(l);
  }
  return texto.join('\n').replace(/\t/g, ' ').trim() || null;
}

// paginas: [[items de getTextContent], ...]. Devuelve { ok: true, datos, paciente }
// o { ok: false, motivo }. `datos` lleva columnas de datos_presion; `paciente`
// solo se usa para el aviso de no coincidencia y no sale del panel.
function extraerDatosPresion(paginas) {
  const lineas = paginas.flatMap(ekgLineasDePagina);
  if (!lineas.length) return { ok: false, motivo: 'El PDF es una imagen, sin texto para leer. Cargá el archivo original que exporta el equipo o completá los valores a mano.' };
  if (!lineas.some((l) => PRESION_TITULO.test(l.texto))) return { ok: false, motivo: 'No parece un informe de presión arterial de InPulse.' };

  const encabezado = lineas.findIndex((l) => /^(?:Medici[óo]n|Aferi[çc][ãa]o)\t[^\t]*sist[óo]lica\t[^\t]*m[ée]dia\t[^\t]*diast[óo]lica$/i.test(l.texto));
  const media = encabezado === -1 ? -1 : lineas.findIndex((l, i) => i > encabezado && PRESION_MEDIA.test(l.texto.split('\t')[0]));
  const valores = media === -1 ? [] : lineas[media].texto.split('\t').slice(1).map(presionValor);
  if (valores.length !== 3 || valores.includes(null)) return { ok: false, motivo: 'Es un informe de presión arterial, pero no se encontraron las tres medias.' };
  const [pas, pam, pad] = valores;

  const deEtiqueta = (regex) => {
    const linea = lineas.slice(0, encabezado).find((l) => regex.test(l.texto));
    return linea ? ekgTextoOVacio(linea.texto.replace(regex, '').replace(/\t/g, ' ')) : null;
  };
  // "ZULMITA, F, Gato, Siamés": nombre, sexo, especie y raza; pueden faltar partes.
  const [nombre, ...resto] = (deEtiqueta(/^Paciente\s*:\s*/i) || '').split(',').map((p) => p.trim());
  const abajo = lineas.slice(media + 1);
  return {
    ok: true,
    datos: {
      pas_media: pas[0], pam_media: pam[0], pad_media: pad[0],
      pas_desvio: pas[1], pam_desvio: pam[1], pad_desvio: pad[1],
      comentarios: presionSeccion(abajo, /^Coment[áa]rios(?:\s|$)/i),
      conclusions: presionSeccion(abajo, /^Conclus(?:iones|i[óo]n|[õo]es)(?:\s|$)/i),
    },
    paciente: {
      pdf_nombre: ekgTextoOVacio(nombre),
      pdf_especie: resto.map(normalizarEspecie).find(Boolean) || null,
      pdf_tutor: deEtiqueta(/^(?:Due[ñn]o|Tutor|Propietario)\s*:\s*/i),
    },
  };
}

// Recorte del bloque original, en puntos del PDF: { x, y, ancho, alto, curva }.
// Va del encabezado de la tabla a la fila Media, o al pie de la curva si la hay.
// imagenes: [[x, y, ancho, alto], ...]. null si la página no tiene la tabla.
// La curva es una imagen en el diseño viejo y un dibujo con su rótulo en el nuevo.
function presionCaja(items, imagenes, anchoPagina) {
  const yDe = (regex, tope) => {
    const item = items.find((i) => regex.test((i.str || '').trim()) && i.transform[5] < tope);
    return item ? item.transform[5] : null;
  };
  const encabezado = yDe(PRESION_ENCABEZADO, Infinity);
  const media = encabezado === null ? null : yDe(PRESION_MEDIA, encabezado);
  if (media === null) return null;
  const rotulo = yDe(/^(?:Presi[óo]n|Press[ãa]o) arterial \(mmHg\)$/i, media);
  const imagen = imagenes.find(([, y, w, h]) => w > anchoPagina / 2 && y + h < media + 5);
  let abajo = media;
  if (rotulo !== null) abajo = rotulo;
  else if (imagen) [, abajo] = imagen;
  return { x: 30, y: abajo - 7, ancho: anchoPagina - 60, alto: encabezado + 10 - (abajo - 7), curva: rotulo !== null || Boolean(imagen) };
}

// Fila de datos_presion, o null si no hay nada cargado. campos: { pas, pam, pad }
// tal como quedaron en el panel; datosPdf: lo leído del PDF, o null.
function presionFila(campos, datosPdf) {
  if (!datosPdf && [campos.pas, campos.pam, campos.pad].every((v) => v === null)) return null;
  const { pas_desvio = null, pam_desvio = null, pad_desvio = null, comentarios = null, conclusions = null } = datosPdf || {};
  return {
    pas_media: campos.pas, pam_media: campos.pam, pad_media: campos.pad,
    pas_desvio, pam_desvio, pad_desvio, comentarios, conclusions,
  };
}
// <<< PRESION-PURO

const CAMPOS_PRESION = { pas: 'clinica-pas', pam: 'clinica-pam', pad: 'clinica-pad' };
// { datos, paciente, png o jpeg, curva, errorAnexo, previos }
let presionPdf = null;
let presionLeyendo = false;

function hayPresionPdf() {
  return presionPdf !== null;
}

function escribirCamposPresion(valores) {
  for (const [clave, id] of Object.entries(CAMPOS_PRESION)) document.getElementById(id).value = valores[clave] ?? '';
}

function leerCamposPresion() {
  return Object.fromEntries(Object.entries(CAMPOS_PRESION).map(([clave, id]) => [clave, leerEntero(id)]));
}

// Al cambiar la especie se borra la presión escrita a mano y queda la sugerencia de la
// nueva. La medida por un PDF se conserva, con sus correcciones.
function reiniciarPresionManual() {
  if (presionPdf) presionPdf.previos = {};
  else escribirCamposPresion({});
}

// Sugerencia de cada campo: la del perfil clínico elegido o, si no tiene, la de la especie.
function actualizarSugerenciasPresion() {
  const sugerencias = { ...SUGERENCIAS_PRESION[document.getElementById('paciente-especie').value] };
  const perfil = valoresPerfilActivo();
  CLAVES_PRESION.forEach((clave) => { sugerencias[clave] = perfil[clave] ?? sugerencias[clave]; });
  for (const [clave, id] of Object.entries(CAMPOS_PRESION)) {
    const campo = document.getElementById(id);
    campo.dataset.referencia = sugerencias[clave] ?? '';
    campo.placeholder = sugerencias[clave] ? `Ej: ${sugerencias[clave]}` : '';
  }
}

// Aviso de no coincidencia con la filiación, o '' si no hay nada que avisar. Mismo
// criterio y mismas palabras que el EKG (compararPacientePdf).
function textoAvisoPresion() {
  if (!presionPdf) return '';
  const { difiere, motivo } = compararPacientePdf(presionPdf.paciente);
  if (!motivo) return '';
  return difiere.length
    ? `⚠️ No coincide ${difiere.join(' ni ')} con la filiación de esta consulta. Revisá que el PDF sea del animal correcto.`
    : '⚠️ Falta el nombre del paciente en la filiación: no se puede comparar con el PDF.';
}

function actualizarAvisosPresion() {
  const aviso = document.getElementById('presion-aviso-paciente');
  const estado = document.getElementById('presion-anexo-estado');
  const miniatura = document.getElementById('presion-miniatura');
  document.getElementById('presion-quitar').hidden = !presionPdf;
  if (!presionPdf) {
    [aviso, estado, miniatura].forEach((nodo) => { nodo.hidden = true; });
    miniatura.removeAttribute('src');
    return;
  }
  aviso.textContent = textoAvisoPresion();
  aviso.hidden = !aviso.textContent;

  const { png, jpeg, curva, errorAnexo } = presionPdf;
  if (errorAnexo) estado.textContent = `⚠️ No se pudo preparar el anexo (${errorAnexo}). Las medias se guardan igual; el informe sale sin el anexo de presión.`;
  else estado.textContent = `📎 Se anexa el bloque original del PDF al final del informe${curva ? '' : ' (este PDF no trae curva)'}.`;
  estado.hidden = false;
  miniatura.hidden = !(png || jpeg);
  if (png || jpeg) miniatura.src = fuenteImagen(presionPdf);
}

function confirmarPresion() {
  actualizarAvisosPresion(); // por si la filiación cambió sin evento
  return preguntarSeguro('presion-dialogo', textoAvisoPresion());
}

// Con una no coincidencia, pregunta antes de enviar: true si se puede seguir. Es un
// <dialog> y no window.confirm(): Chrome lo anula dentro del iframe de MyVete.
function preguntarSeguro(id, aviso) {
  if (!aviso) return Promise.resolve(true);
  const dialogo = document.getElementById(id);
  document.getElementById(`${id}-texto`).textContent = aviso;
  dialogo.returnValue = ''; // Escape cierra sin cambiarlo: cuenta como cancelar
  dialogo.showModal();
  return new Promise((resolver) => {
    dialogo.addEventListener('close', () => resolver(dialogo.returnValue === 'enviar'), { once: true });
  });
}

window.actualizarPresionFiliacion = () => {
  actualizarSugerenciasPresion();
  actualizarAvisosPresion();
};

// { png o jpeg, curva } del bloque de resultados del PDF.
async function dibujarBloquePresion(archivo) {
  const pdf = await pdfjsLib.getDocument({ data: await archivo.arrayBuffer() }).promise;
  try {
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const { items } = await page.getTextContent();
      const caja = presionCaja(items, await imagenesDePagina(page), page.getViewport({ scale: 1 }).width);
      if (caja) return { ...await dibujarTrazado(page, caja), curva: caja.curva };
    }
    throw new Error('no se encontró la tabla de mediciones');
  } finally {
    pdf.destroy();
  }
}

// [[x, y, ancho, alto], ...] de las imágenes de una página, en puntos del PDF.
async function imagenesDePagina(page) {
  const { OPS, Util } = pdfjsLib;
  const lista = await page.getOperatorList();
  const imagenes = [];
  const pila = [];
  let matriz = [1, 0, 0, 1, 0, 0];
  lista.fnArray.forEach((fn, i) => {
    if (fn === OPS.save) pila.push(matriz);
    else if (fn === OPS.restore) matriz = pila.pop() || matriz;
    else if (fn === OPS.transform) matriz = Util.transform(matriz, lista.argsArray[i]);
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
      const [a, , , d, x, y] = matriz;
      imagenes.push([Math.min(x, x + a), Math.min(y, y + d), Math.abs(a), Math.abs(d)]);
    }
  });
  return imagenes;
}

function quitarPresionPdf() {
  if (!presionPdf) return;
  escribirCamposPresion(presionPdf.previos);
  presionPdf = null;
  document.getElementById('presion-pdf-log').hidden = true;
  actualizarAvisosPresion();
}

// payload.datos_presion: las medias como quedaron en el panel y lo demás, del PDF.
function leerDatosPresion() {
  return presionFila(leerCamposPresion(), presionPdf && presionPdf.datos);
}

// payload.bloques_presion: [{ tipo: 'presion', png }] (o jpeg) o null.
function leerBloquesPresion() {
  if (!presionPdf || !(presionPdf.png || presionPdf.jpeg)) return null;
  return [{ tipo: 'presion', ...imagenAnexo(presionPdf) }];
}

// Motivo por el que todavía no se puede enviar, o null.
function pendientePresion() {
  if (presionLeyendo) return 'Todavía se está leyendo el PDF de presión arterial. Esperá un momento y volvé a enviar.';
  const bloques = leerBloquesPresion();
  return bloques && megasTrazado([...bloques, ...(leerTrazadosEKG() || [])]) > TRAZADO_MAX_MB
    ? 'Los anexos de presión y electrocardiograma son demasiado pesados para un solo envío: quitá alguna página de trazado.'
    : null;
}

const inputPresionPdf = document.getElementById('presion-pdf-input');
if (inputPresionPdf) {
  inputPresionPdf.addEventListener('change', async () => {
    const [archivo] = inputPresionPdf.files || [];
    if (!archivo) return;
    const log = document.getElementById('presion-pdf-log');
    const escribirLog = (txt) => { log.textContent = txt; log.hidden = false; };
    if (typeof pdfjsLib === 'undefined') {
      escribirLog('❌ PDF.js no cargó (revisá la conexión o los <script> de index.html).');
      return;
    }
    presionLeyendo = true;
    inputPresionPdf.disabled = true;
    escribirLog('📄 Procesando PDF...');
    try {
      const paginas = await leerPaginasPdf(archivo);
      const lectura = extraerDatosPresion(paginas);
      if (!lectura.ok) {
        const motivo = extraerDatosEKG(paginas).ok ? 'Es un electrocardiograma: cargalo en el bloque "Electrocardiograma".' : lectura.motivo;
        escribirLog(`❌ ${archivo.name}: ${motivo} No se cambió nada.`);
        return;
      }
      // Si falla el dibujo, las medias ya leídas no se pierden.
      const anexo = await dibujarBloquePresion(archivo).catch((error) => ({ errorAnexo: error.message }));
      const reemplaza = hayPresionPdf();
      // Un segundo PDF reemplaza al primero; lo manual sigue siendo lo de antes de ambos.
      const previos = reemplaza ? presionPdf.previos : leerCamposPresion();
      const { datos, paciente } = lectura;
      presionPdf = { datos, paciente, previos, ...anexo };
      escribirCamposPresion({ pas: datos.pas_media, pam: datos.pam_media, pad: datos.pad_media });
      const conDesvio = (media, desvio) => (desvio === null ? media : `${media} ± ${desvio}`);
      const partes = [`✅ ${archivo.name}: PAS ${conDesvio(datos.pas_media, datos.pas_desvio)}, PAM ${conDesvio(datos.pam_media, datos.pam_desvio)}, PAD ${conDesvio(datos.pad_media, datos.pad_desvio)} mmHg. Revisá los datos antes de enviar.`];
      if (reemplaza) partes.push('Reemplaza al PDF anterior.');
      if (Object.values(previos).some((v) => v !== null)) partes.push('Los valores que habías escrito antes vuelven si tocás la ✕.');
      escribirLog(partes.join('\n'));
      actualizarAvisosPresion();
    } catch (error) {
      escribirLog(`❌ ${archivo.name}: no se pudo leer el PDF, puede estar dañado (${error.message}). No se cambió nada.`);
    } finally {
      presionLeyendo = false;
      inputPresionPdf.disabled = false;
      inputPresionPdf.value = ''; // permite volver a elegir el mismo archivo
      window.actualizarBotonesLimpiar?.();
    }
  });
  document.getElementById('presion-quitar').addEventListener('click', quitarPresionPdf);
  ['paciente-nombre', 'paciente-especie', 'tutor-nombre'].forEach((id) => {
    document.getElementById(id).addEventListener('change', window.actualizarPresionFiliacion);
  });
  window.actualizarPresionFiliacion();
}

// ---------------------------------------------------------------------------
// 9. Examen clínico (Sprint 8.0, Prompt 2b — 2026-09-23)
// ---------------------------------------------------------------------------
// Fuente única de opciones y defaults del examen clínico. index.html solo trae
// los <select data-catalogo="..."> vacíos; acá se llenan. Las opciones se
// guardan TAL CUAL (con tildes) en las columnas text de atenciones_cardiologia,
// así que corregir un texto después deja historial con el texto viejo.
// Todos los selects llevan una opción vacía "—" (value ""), que viaja como null
// y no se imprime en el informe. Los defaults son los del paciente típico de
// consultorio (mayormente nervioso), no el estado normal.
// Última opción del motivo: habilita el campo de texto libre (leerMotivo).
const MOTIVO_OTRO = 'Otro';

const CATALOGO_EXAMEN = {
  // 8.7i: el motivo de la consulta pasó de texto libre a desplegable.
  motivo: {
    opciones: [
      'Control evolutivo',
      'Tos',
      'Soplo detectado en consulta',
      'Agitación',
      'Disritmia',
      'Ascitis',
      'Descompensación hemodinámica',
      'Evaluación prequirúrgica',
      'Evaluación preanestésica',
      'Evaluación prequimioterápica',
      'Pérdida transitoria de la conciencia',
      'Pérdida abrupta de la visión',
      'Mareo o trastorno de la marcha',
      'Control por la edad',
      'Apto físico / Deporte',
      'IRC',
      MOTIVO_OTRO,
    ],
    default: 'Soplo detectado en consulta',
  },
  fr_tipo: {
    opciones: [
      'Polipnea',
      'Eupneico',
      'Distrés respiratorio obstructivo leve',
      'Distrés respiratorio obstructivo moderado',
      'Distrés respiratorio leve',
      'Distrés respiratorio moderado',
      'Distrés respiratorio severo',
    ],
    default: 'Eupneico',
  },
  sensorio: {
    opciones: [
      'Excitación',
      'Excitación y agresividad',
      'Alerta',
      'Alerta (relatan decaimiento leve)',
      'Alerta (relatan decaimiento moderado)',
      'Depresión leve',
      'Depresión moderada',
      'Estupor',
      'Coma',
    ],
    default: 'Excitación',
  },
  mucosas: {
    opciones: [
      'Rosadas y húmedas',
      'Rosadas y secas',
      'Rosado pálido y húmedas',
      'Rosado pálido y secas',
      'Rosado intenso y húmedas',
      'Rosado intenso y secas',
      'Levemente cianóticas (lengua)',
      'Francamente cianóticas',
      'Ictéricas',
    ],
    default: 'Rosadas y húmedas',
  },
  pulso_femoral: {
    opciones: [
      'Imperceptible',
      'Débil',
      'Moderado. Coincidente con auscultación y sin déficit',
      'Moderado. Coincidente con auscultación con déficit esporádico',
      'Moderado. Coincidente con auscultación con déficit frecuente',
      'Moderado. Coincidente con auscultación con déficit muy frecuente',
      'Caótico',
      'Hipercinético',
    ],
    default: 'Moderado. Coincidente con auscultación y sin déficit',
  },
  reflejo_tusigeno: {
    opciones: ['Negativo', 'Levemente positivo', 'Francamente positivo', 'No provocado'],
    default: 'No provocado',
  },
  hidratacion: {
    opciones: [
      'Normal',
      'Déficit menor a 5 %',
      'Déficit 5 %',
      'Déficit 8 %',
      'Déficit 10 a 12 %',
      'Déficit mayor a 12 %',
    ],
    default: 'Normal',
  },
  tllc: {
    opciones: ['Normal', 'Disminuido', 'Aumentado'],
    default: '', // frecuentemente no se evalúa
  },
  sucusion: {
    opciones: ['Positiva', 'Negativa', 'No evaluada'],
    default: '',
  },
  auscultacion_pulmonar_patron: {
    opciones: [
      'Toraco-abdominal',
      'Refuerzo abdominal',
      'Francamente abdominal',
      'Obstructivo inspiratorio',
      'Obstructivo espiratorio',
      'Restrictivo',
    ],
    default: 'Toraco-abdominal',
  },
  auscultacion_pulmonar_amplitud: {
    opciones: ['Muy superficial', 'Superficial', 'Media', 'Profunda'],
    default: 'Superficial',
  },
  auscultacion_pulmonar_sltb: {
    opciones: ['Normal', 'Aumentado', 'Disminuido'],
    default: 'Aumentado',
  },
};

// Atributos de cada soplo. En el informe: "SOPLO [MOMENTO] [FOCO] [INTENSIDAD]".
const CATALOGO_SOPLO = {
  momento: {
    opciones: ['Sistólico', 'Diastólico', 'Holosistólico', 'Continuo', 'Sistodiastólico / vaivén'],
    default: 'Sistólico',
  },
  foco: {
    opciones: [
      'Mitral',
      'Tricuspídeo',
      'Aórtico',
      'Pulmonar',
      'Basal izquierdo',
      'Basal derecho',
      'Esternal izquierdo',
      'Esternal derecho',
    ],
    default: 'Mitral',
  },
  intensidad: {
    opciones: ['1/6', '2/6', '3/6', '4/6', '5/6', '6/6'],
    default: '3/6',
  },
};
// Protocolo felino (2027-01-01): foco con el que arranca el renglón en un gato. El
// momento y la intensidad son los mismos en las dos especies.
const FOCO_SOPLO_FELINO = 'Basal izquierdo';
// Foco con el que arranca un soplo agregado después de otro. Aórtico y Pulmonar no
// tienen: lo elige el profesional.
const PAREJA_FOCO_SOPLO = {
  Mitral: 'Tricuspídeo',
  'Tricuspídeo': 'Mitral',
  'Basal izquierdo': 'Basal derecho',
  'Basal derecho': 'Basal izquierdo',
  'Esternal izquierdo': 'Esternal derecho',
  'Esternal derecho': 'Esternal izquierdo',
};
// focos: los de los renglones anteriores, en orden ('' si no tiene). Nunca repite uno.
function focoSoploInicial(focos, especie) {
  if (!focos.length) return especie === 'felino' ? FOCO_SOPLO_FELINO : CATALOGO_SOPLO.foco.default;
  const pareja = PAREJA_FOCO_SOPLO[focos[focos.length - 1]];
  return pareja && !focos.includes(pareja) ? pareja : '';
}

// Auscultación cardíaca: selección múltiple; "Normal" es excluyente.
const AUSC_CARDIACA_NORMAL = 'Normal';
const OPCIONES_AUSC_CARDIACA = [
  AUSC_CARDIACA_NORMAL,
  'Refuerzo del segundo ruido',
  'Desdoblamiento del segundo ruido',
  'Cadencia con ritmo de galope',
  'Sonidos cardíacos levemente apagados',
  'Sonidos cardíacos francamente apagados',
];

function poblarSelect(select, { opciones, default: valorDefault }) {
  select.innerHTML = '';
  const vacia = document.createElement('option');
  vacia.value = '';
  vacia.textContent = '—';
  select.appendChild(vacia);
  opciones.forEach((texto) => {
    const opcion = document.createElement('option');
    opcion.value = texto;
    opcion.textContent = texto;
    select.appendChild(opcion);
  });
  select.value = valorDefault;
}

document.querySelectorAll('select[data-catalogo]').forEach((select) => {
  const catalogo = CATALOGO_EXAMEN[select.dataset.catalogo];
  if (catalogo) poblarSelect(select, catalogo);
});

// --- Auscultación cardíaca ---------------------------------------------------
// Mientras el profesional no la toque, el campo sigue a los soplos: con soplos
// cargados queda vacío; si se borran todos, vuelve a ["Normal"]. Una vez que
// el profesional la toca a mano (elección adrede), deja de ajustarse sola.
const grupoAuscCardiaca = document.getElementById('clinica-ausc-cardiaca');
let auscCardiacaTocadaAMano = false;

function checksAuscCardiaca() {
  return grupoAuscCardiaca
    ? Array.from(grupoAuscCardiaca.querySelectorAll('input[type="checkbox"]'))
    : [];
}

function marcarAuscCardiaca(valores) {
  checksAuscCardiaca().forEach((check) => {
    check.checked = valores.includes(check.value);
  });
}

if (grupoAuscCardiaca) {
  OPCIONES_AUSC_CARDIACA.forEach((texto) => {
    const label = document.createElement('label');
    label.className = 'opcion-check';
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = texto;
    label.append(check, ` ${texto}`);
    grupoAuscCardiaca.appendChild(label);
  });

  grupoAuscCardiaca.addEventListener('change', (evento) => {
    const check = evento.target;
    auscCardiacaTocadaAMano = true;
    if (!check.checked) return;
    // Marcar "Normal" desmarca el resto; marcar otra desmarca "Normal".
    checksAuscCardiaca().forEach((otro) => {
      if (otro === check) return;
      if (check.value === AUSC_CARDIACA_NORMAL || otro.value === AUSC_CARDIACA_NORMAL) otro.checked = false;
    });
  });

  marcarAuscCardiaca([AUSC_CARDIACA_NORMAL]);
}

// --- Soplos ------------------------------------------------------------------
const listaSoplos = document.getElementById('lista-soplos');
const plantillaFilaSoplo = document.getElementById('plantilla-fila-soplo');
const btnAgregarSoplo = document.getElementById('btn-agregar-soplo');

// Renglones con al menos un atributo cargado; los totalmente vacíos no cuentan
// (ni para la regla de auscultación ni para el payload). `orden` = posición
// entre los renglones que sí se envían.
function leerSoplos() {
  if (!listaSoplos) return [];
  return Array.from(listaSoplos.querySelectorAll('.fila-soplo'))
    .map((fila) => {
      const valor = (clave) => fila.querySelector(`[data-soplo="${clave}"]`).value || null;
      return { momento: valor('momento'), foco: valor('foco'), intensidad: valor('intensidad') };
    })
    .filter((soplo) => soplo.momento || soplo.foco || soplo.intensidad)
    .map((soplo, orden) => ({ ...soplo, orden }));
}

function sincronizarAuscCardiacaConSoplos() {
  if (auscCardiacaTocadaAMano) return;
  marcarAuscCardiaca(leerSoplos().length ? [] : [AUSC_CARDIACA_NORMAL]);
}

function selectsFocoSoplo() {
  return Array.from(listaSoplos.querySelectorAll('[data-soplo="foco"]'));
}

// Cada desplegable oculta los focos ya usados en los otros renglones. El botón para
// agregar otro aparece con los renglones completos, mientras queden focos libres.
function actualizarSoplos() {
  const selects = selectsFocoSoplo();
  selects.forEach((select) => {
    const usados = selects.filter((otro) => otro !== select).map((otro) => otro.value);
    Array.from(select.options).forEach((opcion) => {
      opcion.hidden = opcion.value !== '' && usados.includes(opcion.value);
      opcion.disabled = opcion.hidden;
    });
  });
  const completos = Array.from(listaSoplos.querySelectorAll('select')).every((select) => select.value !== '');
  btnAgregarSoplo.hidden = !completos || selects.length >= CATALOGO_SOPLO.foco.opciones.length;
  btnAgregarSoplo.textContent = selects.length ? '+ Agregar otro soplo' : '+ Agregar soplo';
  sincronizarAuscCardiacaConSoplos();
}

// Agrega un renglón con los valores por defecto, o con los de `soplo`.
function agregarSoplo(soplo) {
  const foco = focoSoploInicial(selectsFocoSoplo().map((select) => select.value), especieActual());
  const fila = crearFilaSoplo();
  fila.querySelector('[data-soplo="foco"]').value = foco;
  if (soplo) fila.querySelectorAll('[data-soplo]').forEach((select) => { select.value = soplo[select.dataset.soplo] || ''; });
  listaSoplos.appendChild(fila);
  actualizarSoplos();
  return fila;
}

function crearFilaSoplo() {
  const fila = plantillaFilaSoplo.content.firstElementChild.cloneNode(true);
  fila.querySelectorAll('select[data-soplo]').forEach((select) => {
    poblarSelect(select, CATALOGO_SOPLO[select.dataset.soplo]);
  });
  fila.addEventListener('change', actualizarSoplos);
  fila.querySelector('.btn-eliminar-soplo').addEventListener('click', () => {
    fila.remove();
    actualizarSoplos();
  });
  return fila;
}

if (btnAgregarSoplo && listaSoplos && plantillaFilaSoplo) {
  btnAgregarSoplo.addEventListener('click', () => {
    const fila = agregarSoplo();
    fila.querySelector(fila.querySelector('[data-soplo="foco"]').value ? 'select' : '[data-soplo="foco"]').focus();
  });
}

// --- Examen y conclusión de un perfil clínico (Sección 1) ----------------------
// Campos de una sola casilla o texto: { clave: campo }.
function camposPerfil() {
  const { fc, fr, anamnesis } = CAMPOS_PERFIL;
  return Object.entries({ fc, fr, anamnesis, ...CAMPOS_PERFIL_EXAMEN })
    .map(([clave, id]) => [clave, document.getElementById(id)]);
}

// Guarda solo lo que difiere del valor por defecto: un perfil puede tener dos datos o un
// paciente típico completo. De los signos de corazón derecho van los visuales; "No
// coincide" se refiere a las medidas de ese paciente y no se guarda.
function leerExamenPerfil() {
  const valores = { examen: true };
  camposPerfil().forEach(([clave, campo]) => {
    const valor = campo.value.trim();
    if (valor !== valorDefecto(campo)) valores[clave] = valor;
  });
  const { deshabilitados, ...signos } = leerSignosHP();
  const auscultacion = checksAuscCardiaca().filter((check) => check.checked).map((check) => check.value);
  if (leerSoplos().length) valores.soplos = leerSoplos();
  if (auscCardiacaTocadaAMano) valores.auscultacion_cardiaca = auscultacion;
  if (decisionConservada) valores.conservada = decisionConservada;
  if (leerDescripcionMorfologica()) valores.descripciones = leerDescripcionMorfologica();
  if (Object.keys(signos).length) valores.hp_signos = signos;
  return valores;
}

function cargarSoplosYAuscultacion(soplos, auscultacion) {
  auscCardiacaTocadaAMano = Array.isArray(auscultacion);
  if (auscCardiacaTocadaAMano) marcarAuscCardiaca(auscultacion);
  listaSoplos.replaceChildren();
  soplos.forEach(agregarSoplo);
  actualizarSoplos();
}

function cargarMorfologia(descripciones) {
  checksMorfologia().forEach((check) => { check.checked = false; });
  const libres = descripciones.filter(({ subgrupo, opcion }) => {
    const check = checksMorfologia().find((c) => c.dataset.subgrupo === subgrupo && c.value === opcion);
    if (check) check.checked = true;
    return !check;
  });
  document.getElementById('morfologia-texto').value = libres.map(({ opcion }) => opcion).join('\n');
}

// Signos visuales. Con alguno, la sección queda habilitada, igual que al marcarlo a mano.
function cargarSignosHP(signos) {
  const selects = Array.from(hpSignosVisuales.querySelectorAll('select[data-sitio]'));
  selects.forEach((select) => {
    select.value = { true: 'si', false: 'no' }[signos[select.dataset.sitio]?.[select.dataset.clave]] || '';
  });
  if (selects.some((select) => select.value)) selectHpSeccion.value = 'habilitada';
  else if (selectHpSeccion.value === 'habilitada') selectHpSeccion.value = 'auto';
}

// Lo que va en casillas y textos ya lo cargó aplicarPerfil. El perfil reemplaza: lo que no
// trae vuelve a su valor por defecto, para no mezclar dos perfiles.
function aplicarExamenPerfil(valores) {
  camposPerfil().forEach(([clave, campo]) => { if (!(clave in valores)) campo.value = valorDefecto(campo); });
  grupoMotivoOtro.hidden = selectMotivo.value !== MOTIVO_OTRO;
  cargarSoplosYAuscultacion(valores.soplos || [], valores.auscultacion_cardiaca);
  cargarMorfologia(valores.descripciones || []);
  cargarSignosHP(valores.hp_signos || {});
  decisionConservada = valores.conservada || null;
  recalcularClasificaciones();
}

// --- Cambio de especie (regla de Marcelo, 2027-01-01) --------------------------
// Los campos con valor por defecto según la especie toman el de la nueva, aunque
// estuvieran editados a mano. Con varios soplos queda la misma cantidad de renglones,
// cada uno con el foco que tendría al agregarlo; si no le toca ninguno, queda a elegir.
// Lo demás (medidas, diagnóstico, textos) no se toca.
//
// Valores por defecto de paciente nuevo que dependen de la especie: { <id del campo>: valor }.
// Vacía hasta tener la lista de Marcelo. Lo que no esté acá usa el valor general
// (CATALOGO_EXAMEN o index.html). Soplo, presión y EKG tienen sus propias tablas.
const DEFECTOS_EXAMEN_ESPECIE = { canino: {}, felino: {} };

// Valor con el que arranca un campo en la especie elegida.
function valorDefecto(campo) {
  const general = campo.dataset.catalogo ? CATALOGO_EXAMEN[campo.dataset.catalogo].default : campo.defaultValue;
  return String(DEFECTOS_EXAMEN_ESPECIE[especieActual()]?.[campo.id] ?? general ?? '');
}

function aplicarDefectosExamen() {
  new Set(Object.values(DEFECTOS_EXAMEN_ESPECIE).flatMap(Object.keys)).forEach((id) => {
    const campo = document.getElementById(id);
    campo.value = valorDefecto(campo);
  });
}
if (especieActual()) aplicarDefectosExamen();

let especieDefectos = especieActual();
function aplicarDefectosEspecie() {
  const especie = especieActual();
  if (!especie || especie === especieDefectos) return;
  especieDefectos = especie;
  aplicarDefectosExamen();
  const cantidad = listaSoplos.children.length;
  listaSoplos.replaceChildren();
  for (let i = 0; i < cantidad; i += 1) agregarSoplo();
  actualizarSoplos();
  reiniciarPresionManual();
  reiniciarDefectosEKG();
}
window.aplicarDefectosEspecie = aplicarDefectosEspecie;
if (selectEspecie) selectEspecie.addEventListener('change', aplicarDefectosEspecie);

// --- Flechas de los campos numéricos con valor de referencia (8.7e) ----------
// Con el campo vacío, el navegador arranca las flechas (↑↓ del teclado o del
// control) desde `min`: PAS pasaba de vacío a 1. Los campos con data-referencia
// (FC, FR, PAS, PAM, PAD) parten de ese valor: vacío + ↑ = referencia + paso,
// vacío + ↓ = referencia − paso. Con valor cargado, las flechas siguen siendo
// las nativas. La referencia NO es un valor cargado: si el profesional no toca
// el campo, viaja null. La de PAS/PAM/PAD depende de la especie (Sección 8.ter);
// sin especie reconocida no hay referencia y las flechas son las nativas.
const valorPrevioNumerico = new WeakMap();

function pasoDesdeReferencia(campo, sentido) {
  const paso = Number(campo.step) || 1;
  let valor = Number(campo.dataset.referencia) + sentido * paso;
  if (campo.min !== '') valor = Math.max(valor, Number(campo.min));
  return String(valor);
}

document.querySelectorAll('input[type="number"][data-referencia]').forEach((campo) => {
  const recordar = () => valorPrevioNumerico.set(campo, campo.value);
  campo.addEventListener('focus', recordar);
  campo.addEventListener('pointerdown', recordar);

  // Teclado: se intercepta antes de que el navegador dé el paso.
  campo.addEventListener('keydown', (evento) => {
    if (!campo.dataset.referencia || campo.value !== '' || (evento.key !== 'ArrowUp' && evento.key !== 'ArrowDown')) return;
    evento.preventDefault();
    campo.value = pasoDesdeReferencia(campo, evento.key === 'ArrowUp' ? 1 : -1);
    recordar();
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  });

  // Flechas del control (mouse): no se pueden interceptar, así que se corrige
  // el paso ya dado. Se distingue del tipeo porque el evento no trae inputType.
  // Desde vacío el navegador deja min + paso al subir y min al bajar.
  campo.addEventListener('input', (evento) => {
    const estabaVacio = valorPrevioNumerico.get(campo) === '';
    if (campo.dataset.referencia && estabaVacio && !evento.inputType && campo.value !== '') {
      const minimo = campo.min === '' ? 0 : Number(campo.min);
      campo.value = pasoDesdeReferencia(campo, Number(campo.value) > minimo ? 1 : -1);
    }
    recordar();
  });
});

// --- Lectura para el payload -------------------------------------------------
// Los números son integer en Supabase: se redondean (un 120.5 rompería el
// insert) y vacío / inválido viaja como null. Los textos vacíos también.
function leerEntero(idCampo) {
  const campo = document.getElementById(idCampo);
  if (!campo || campo.value === '') return null;
  const numero = Number(campo.value);
  return Number.isFinite(numero) ? Math.round(numero) : null;
}

function leerTexto(idCampo) {
  const campo = document.getElementById(idCampo);
  const valor = campo ? campo.value.trim() : '';
  return valor === '' ? null : valor;
}

// Con "Otro" viaja el texto que escribió el profesional; si lo dejó vacío,
// viaja "Otro".
function leerMotivo() {
  const motivo = leerTexto('consulta-motivo');
  return motivo === MOTIVO_OTRO ? leerTexto('consulta-motivo-otro') || MOTIVO_OTRO : motivo;
}

const selectMotivo = document.getElementById('consulta-motivo');
const grupoMotivoOtro = document.getElementById('grupo-motivo-otro');
if (selectMotivo && grupoMotivoOtro) {
  selectMotivo.addEventListener('change', () => {
    const esOtro = selectMotivo.value === MOTIVO_OTRO;
    grupoMotivoOtro.hidden = !esOtro;
    if (esOtro) document.getElementById('consulta-motivo-otro').focus();
  });
}

// 8.7i: el diagnóstico de lista (Interpretación diagnóstica) va antes del
// dictado del profesional, en renglones separados de la misma clave.
function leerDiagnostico() {
  const partes = [leerTexto('interp-diagnostico'), leerTexto('consulta-diagnostico')].filter(Boolean);
  return partes.length ? partes.join('\n') : null;
}

function leerExamenClinico() {
  return {
    motivo: leerMotivo(),
    anamnesis: leerTexto('consulta-anamnesis'),
    fc_numero: leerEntero('clinica-fc'),
    soplos: leerSoplos(),
    fr_numero: leerEntero('clinica-fr'),
    fr_tipo: leerTexto('clinica-fr-tipo'),
    sensorio: leerTexto('clinica-sensorio'),
    mucosas: leerTexto('clinica-mucosas'),
    pulso_femoral: leerTexto('clinica-pulso-femoral'),
    reflejo_tusigeno: leerTexto('clinica-reflejo-tusigeno'),
    hidratacion: leerTexto('clinica-hidratacion'),
    tllc: leerTexto('clinica-tllc'),
    sucusion: leerTexto('clinica-sucusion'),
    auscultacion_pulmonar_patron: leerTexto('clinica-ausc-pulmonar-patron'),
    auscultacion_pulmonar_amplitud: leerTexto('clinica-ausc-pulmonar-amplitud'),
    auscultacion_pulmonar_sltb: leerTexto('clinica-ausc-pulmonar-sltb'),
    auscultacion_cardiaca: checksAuscCardiaca().filter((check) => check.checked).map((check) => check.value),
    diagnostico: leerDiagnostico(),
    indicaciones: leerTexto('consulta-indicaciones'),
    // Interpretación diagnóstica (8.7b, Sección 10). leerInterpretacion es una
    // function declaration (hoisted).
    ...leerInterpretacion(),
  };
}

// ---------------------------------------------------------------------------
// 9.bis Descripción morfológica — payload.descripciones (2027-01-01)
// ---------------------------------------------------------------------------
// Opciones por válvula, todas de selección múltiple, más un texto libre con dictado.
// Textos exactos de Marcelo. `alteracionAV`: cualquiera de sus opciones cuenta como
// alteración de una válvula auriculoventricular (CRITERIOS §1.1 bis). "mixta" es
// provisional (STATUS, ítem 34).
// >>> MORFOLOGIA-PURA
const OPCIONES_MORFOLOGIA = [
  { subgrupo: 'general', titulo: 'General', alteracionAV: false, opciones: [
    'Valvas atrioventriculares y sigmoideas sin cambios significativos.',
  ] },
  { subgrupo: 'mitral', titulo: 'Mitral', alteracionAV: true, opciones: [
    'Engrosamiento de valvas mitrales.',
    'Engrosamiento de valvas mitrales con prolapso evidente.',
    'Defectos en la implantación de valvas mitrales.',
    'Degeneración vegetativa de valvas mitrales con defecto de cierre.',
    'Apertura defectuosa de valvas mitrales.',
  ] },
  { subgrupo: 'tricuspidea', titulo: 'Tricúspide', alteracionAV: true, opciones: [
    'Defectos en la implantación de valvas tricuspideas.',
    'Engrosamiento de valvas tricuspideas.',
    'Engrosamiento de valvas tricuspideas con prolapso evidente.',
    'Degeneración vegetativa de valvas tricuspideas con defecto de cierre.',
    'Apertura defectuosa de valvas tricuspideas.',
  ] },
  { subgrupo: 'aortica', titulo: 'Aórtica', alteracionAV: false, opciones: [
    'Degeneración vegetativa de valvas aorticas con defecto de cierre.',
    'Estrechamiento del TSVI y aumento del ángulo aortoseptal.',
  ] },
  { subgrupo: 'pulmonar', titulo: 'Pulmonar', alteracionAV: false, opciones: [
    'Hipoplasia de anillo pulmonar, engrosamiento de valvas y falta de movilidad con apertura defectuosa.',
    'Dilatación postestenotica de arteria pulmonar principal.',
    'Valvas pulmonares en domo con movilidad reducida y apertura defectuosa.',
    'Dilatacion de la arteria pulmonar principal en todo su recorrido',
  ] },
  { subgrupo: 'mixta', titulo: 'Mixta (provisional)', alteracionAV: true, opciones: [
    'Engrosamiento de valvas mitrales y tricuspideas.',
  ] },
];

// elegidas: [{ subgrupo, opcion }]. El texto libre va al final, sin subgrupo.
function armarDescripciones(elegidas, texto) {
  const filas = texto ? [...elegidas, { subgrupo: null, opcion: texto }] : elegidas;
  return filas.length
    ? filas.map(({ subgrupo, opcion }, orden) => ({ grupo: 'valvulas', subgrupo, opcion, orden }))
    : null;
}

function hayAlteracionAV(descripciones) {
  const subgruposAV = OPCIONES_MORFOLOGIA.filter((g) => g.alteracionAV).map((g) => g.subgrupo);
  return (descripciones || []).some((d) => subgruposAV.includes(d.subgrupo));
}
// <<< MORFOLOGIA-PURA

const morfologiaOpciones = document.getElementById('morfologia-opciones');
if (morfologiaOpciones) {
  OPCIONES_MORFOLOGIA.forEach(({ subgrupo, titulo, opciones }) => {
    const grupo = document.createElement('fieldset');
    grupo.className = 'campo-ancho grupo-checks';
    const leyenda = document.createElement('legend');
    leyenda.className = 'campo-label';
    leyenda.textContent = titulo;
    grupo.appendChild(leyenda);
    opciones.forEach((texto) => {
      const label = document.createElement('label');
      label.className = 'opcion-check';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.value = texto;
      check.dataset.subgrupo = subgrupo;
      label.append(check, ` ${texto}`);
      grupo.appendChild(label);
    });
    morfologiaOpciones.appendChild(grupo);
  });
  morfologiaOpciones.addEventListener('change', () => recalcularClasificaciones());
}

function leerDescripcionMorfologica() {
  const elegidas = morfologiaOpciones
    ? Array.from(morfologiaOpciones.querySelectorAll('input:checked'))
      .map((check) => ({ subgrupo: check.dataset.subgrupo, opcion: check.value }))
    : [];
  return armarDescripciones(elegidas, leerTexto('morfologia-texto'));
}

// ---------------------------------------------------------------------------
// 10. Interpretación diagnóstica — ACVIM, MINE 2 y HP (Sub-fase 8.7b)
// ---------------------------------------------------------------------------
// Fuente única de umbrales: CRITERIOS DE CLASIFICACION.md (v1.4). Ningún umbral
// que no esté en ese archivo se usa acá. La parte 10a son funciones PURAS (sin
// DOM): tests/clasificacion.test.mjs la recorta entre los marcadores >>> / <<<
// y la corre en Node. La 10b cablea la UI.
//
// Unidades: todas las velocidades se guardan en cm/s; MINE 2 y HP las pasan a
// m/s solo para calcular. Tiempos en ms. Todas las lineales en mm (8.7d).

// >>> CLASIFICACION-PURA
const ESTADIOS_ACVIM = ['B1', 'B2', 'C', 'D'];

// §1.3 — B2 si se cumplen los dos.
const UMBRALES_ACVIM = { laAoB2: 1.60, lviddnB2: 1.70 };

// §5 — hallazgos de ecografía pulmonar (orden = número del hallazgo).
const HALLAZGOS_ECO_PULMONAR = [
  'Síndrome alveolointersticial leve en región perihiliar',
  'Síndrome alveolointersticial leve que excede la región perihiliar en hemitórax izquierdo',
  'Síndrome alveolointersticial leve que excede la región perihiliar en hemitórax derecho',
  'Síndrome alveolointersticial leve que excede la región perihiliar en ambos hemitórax',
  'Síndrome alveolointersticial en todos los campos pulmonares con abundantes líneas B',
  'Síndrome alveolointersticial coalescente (líneas B en cortina)',
  'Síndrome alveolointersticial con signo de fragmentación',
  'Signo de nódulo',
];

// §1.4 — regla de prellenado de C (una sola constante, fácil de ajustar).
// Edema documentado = ecografía pulmonar 1–7, colecta pleural o ascitis.
const REGLA_PRELLENADO_C = {
  hallazgosEcoPulmonarQueSuman: HALLAZGOS_ECO_PULMONAR.slice(0, 7),
  colectaPleural: true,
  ascitisDesdeAnamnesis: true,
};

// §1.4 (v1.4) — ascitis leída de la anamnesis. Textos ya normalizados
// (minúsculas, sin tildes). Una negación en las 3 palabras previas la descarta.
const ASCITIS_TERMINOS = ['ascitis', 'efusion abdominal', 'liquido libre abdominal'];
const ASCITIS_NEGACIONES = ['sin', 'no', 'niega', 'descarta'];

// §2.2 / §2.3 — MINE 2.
const MINE2_MAX_PUNTOS = { laAo: 4, lviddn: 4, eVel: 3 };
const MINE2_ETIQUETAS = { laAo: 'LA/Ao', lviddn: 'LVIDDN', eVel: 'velocidad E mitral' };

// §3.2 / §3.3 — HP.
const UMBRALES_HP = {
  trvBajo: 3.0,           // m/s — alerta y franja: TRV > 3.0
  trvAlto: 3.4,           // m/s — franja: TRV > 3.4
  tpAo: 1.0,              // TP/Ao > 1.0
  velRegurgPulmonar: 2.5, // m/s (> 250 cm/s)
  rpad: 30,               // RPAD < 30 %
  at: 58,                 // AT < 58 ms
  atEt: 0.30,             // AT:ET < 0.30
  dvdDvi: 0.70,           // DVD/DVI ≥ 0.70 (v1.4)
};
// Umbrales absolutos de DVDd/DVDs/PLVDd/PLVDs (mm): PENDIENTES (§7). Vacía a
// propósito; no disparan signo ni alerta hasta que se completen.
const UMBRALES_VD_MM = {};
const MORFO_NOTCHING = 'Aortisada Tipo III';
const OPCIONES_MORFO_AORTICA = ['Conservada', 'En Daga'];
const OPCIONES_MORFO_PULMONAR = [
  'Conservada', 'Aortisada Tipo I', 'Aortisada Tipo II', 'Aortisada Tipo III', 'En Daga',
];

// Signos visuales (hp_signos). Ausente = no evaluado.
const SIGNOS_HP_VISUALES = [
  { sitio: 'sitio1', clave: 'aplanamiento_septal', etiqueta: 'Aplanamiento del septo interventricular' },
  { sitio: 'sitio1', clave: 'llenado_insuficiente_vi', etiqueta: 'Llenado insuficiente del VI' },
  { sitio: 'sitio1', clave: 'hipertrofia_dilatacion_vd', etiqueta: 'Hipertrofia y/o dilatación del VD' },
  { sitio: 'sitio1', clave: 'disfuncion_sistolica_vd', etiqueta: 'Disfunción sistólica del VD' },
  { sitio: 'sitio3', clave: 'dilatacion_ad', etiqueta: 'Dilatación del AD' },
  { sitio: 'sitio3', clave: 'vena_cava_dilatada', etiqueta: 'Vena cava caudal dilatada (sin colapso respiratorio)' },
];

// Signos numéricos (salen de las medidas). `alerta` = habilita "Corazón derecho".
const SIGNOS_HP_NUMERICOS = [
  { sitio: 'sitio1', clave: 'dvd_dvi', etiqueta: 'DVD/DVI ≥ 0.70', alerta: true },
  { sitio: 'sitio2', clave: 'tp_ao', etiqueta: 'TP/Ao > 1.0', alerta: true },
  { sitio: 'sitio2', clave: 'vel_regurg_pulmonar', etiqueta: 'Vel. regurgitación pulmonar > 250 cm/s', alerta: true },
  { sitio: 'sitio2', clave: 'rpad', etiqueta: 'RPAD < 30 %', alerta: true },
  { sitio: 'sitio2', clave: 'at_pulmonar', etiqueta: 'AT < 58 ms', alerta: true },
  { sitio: 'sitio2', clave: 'at_et_pulmonar', etiqueta: 'AT:ET < 0.30', alerta: true },
  { sitio: 'sitio2', clave: 'notching', etiqueta: 'Muesca sistólica (Aortisada Tipo III)', alerta: false },
];

// Faltante → columna eco + unidad (casilla del disclaimer, §0.3).
const DESTINO_FALTANTES = {
  'LA/Ao': { columna: 'ai_ao_lineal', unidad: '' },
  LVIDDN: { columna: 'dvid_indexado', unidad: '' },
  'velocidad E mitral': { columna: 'velocidad_e_mitral', unidad: 'cm/s' },
  TRV: { columna: 'vmax_tricuspideo', unidad: 'cm/s' },
  DVDd: { columna: 'dvdd', unidad: 'mm' },
  DVDs: { columna: 'dvds', unidad: 'mm' },
  PLVDd: { columna: 'plvdd', unidad: 'mm' },
  PLVDs: { columna: 'plvds', unidad: 'mm' },
};

// §0.4 — redondeo a 2 decimales (vía notación exponencial, para que 1.905 dé
// 1.91 y no 1.9 por el error binario de coma flotante).
function r2(x) {
  return Number(`${Math.round(Number(`${x}e2`))}e-2`);
}

// null / '' / no numérico → null; si no, el número redondeado a 2 decimales.
function num2(valor) {
  if (valor == null || valor === '') return null;
  const n = typeof valor === 'number' ? valor : parseFloat(String(valor).replace(',', '.'));
  return Number.isFinite(n) ? r2(n) : null;
}

function normalizarTexto(texto) {
  return String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// §1.4 — true si la anamnesis menciona ascitis sin negarla.
function detectarAscitis(anamnesis) {
  const texto = normalizarTexto(anamnesis);
  if (!texto) return false;
  return ASCITIS_TERMINOS.some((termino) => {
    let desde = 0;
    for (;;) {
      const i = texto.indexOf(termino, desde);
      if (i === -1) return false;
      const previas = texto.slice(0, i).split(/[^a-z0-9ñ]+/).filter(Boolean).slice(-3);
      if (!previas.some((p) => ASCITIS_NEGACIONES.includes(p))) return true;
      desde = i + termino.length;
    }
  });
}

// `efusion_pleural` es text: cuenta si está cargado y no es una negación.
function colectaPleuralPresente(valor) {
  const t = normalizarTexto(valor).trim();
  if (!t) return false;
  return !/^(no\b|sin\b|ausente|negativ|-)/.test(t);
}

// §1.4 — edema documentado → { presente, fuentes[] }.
function detectarEdemaDocumentado(ctx) {
  const fuentes = [];
  const hallazgos = (ctx.manual && ctx.manual.eco_pulmonar_hallazgos) || [];
  if (hallazgos.some((h) => REGLA_PRELLENADO_C.hallazgosEcoPulmonarQueSuman.includes(h))) {
    fuentes.push('ecografía pulmonar');
  }
  if (REGLA_PRELLENADO_C.colectaPleural && colectaPleuralPresente(ctx.eco && ctx.eco.efusion_pleural)) {
    fuentes.push('colecta pleural');
  }
  if (REGLA_PRELLENADO_C.ascitisDesdeAnamnesis && detectarAscitis(ctx.anamnesis)) {
    fuentes.push('ascitis (anamnesis)');
  }
  return { presente: fuentes.length > 0, fuentes };
}

// §1.1 (v1.7) — grupos del diagnóstico de lista que son otra enfermedad: el soplo
// mitral no se debe a endocardiosis y no se clasifica.
const GRUPOS_NO_ENDOCARDIOSIS = [
  'CMD', 'CMAVD', 'Estenosis Pulmonar', 'Conducto Arterioso Persistente', 'Comunicación Interatrial',
];

const GRUPO_CONSERVADA = 'Estructura y función conservada';

function aplicaACVIM(ctx) {
  return ctx.especie === 'canino' && (ctx.soplos || []).some((s) => s && s.foco === 'Mitral')
    && !GRUPOS_NO_ENDOCARDIOSIS.includes(ctx.diagnostico_grupo)
    && !ctx.clasificacion_omitida;
}

// §1.1 bis (v1.8) — criterio cruzado: alteración valvular AV + soplo (cualquier foco).
// Es solo una etiqueta: no habilita ni cambia ACVIM / MINE 2.
function criteriosCruzados(ctx) {
  const endocardiosis = ctx.especie === 'canino' && ctx.alteracion_av === true && (ctx.soplos || []).length > 0
    && !GRUPOS_NO_ENDOCARDIOSIS.includes(ctx.diagnostico_grupo) && !ctx.clasificacion_omitida;
  return endocardiosis ? ['endocardiosis'] : [];
}

// §1 — ACVIM. Orden: manual → historial D → edema documentado (C) → historial C
// (nunca baja a B) → B1/B2 calculado → última consulta → estimado.
function calcularACVIM(ctx) {
  if (!aplicaACVIM(ctx)) return null;
  const eco = ctx.eco || {};
  const laAo = num2(eco.ai_ao_lineal);
  const lviddn = num2(eco.dvid_indexado);
  const datosUsados = { 'LA/Ao': laAo, LVIDDN: lviddn };
  const faltantesB = [];
  if (laAo == null) faltantesB.push('LA/Ao');
  if (lviddn == null) faltantesB.push('LVIDDN');
  const advertencias = [];
  const historial = ctx.historial && ESTADIOS_ACVIM.includes(ctx.historial.acvim_estadio)
    ? ctx.historial.acvim_estadio : null;
  const resultado = (valor, origen, faltantes = []) => ({
    valor, origen, datos_usados: datosUsados, faltantes, advertencias,
  });

  const manual = ctx.manual && ESTADIOS_ACVIM.includes(ctx.manual.acvim_estadio)
    ? ctx.manual.acvim_estadio : null;
  if (manual) return resultado(manual, 'manual');

  const edema = detectarEdemaDocumentado(ctx);
  if (edema.presente) datosUsados.edema_documentado = edema.fuentes;
  if (historial === 'D') {
    advertencias.push('Estadio D tomado de la última consulta.');
    return resultado('D', 'ultima_consulta');
  }
  if (edema.presente) {
    advertencias.push(`Prellenado C por edema documentado: ${edema.fuentes.join(', ')}.`);
    return resultado('C', 'estimado');
  }
  if (historial === 'C') {
    advertencias.push('Estadio C tomado de la última consulta (no vuelve a B).');
    return resultado('C', 'ultima_consulta');
  }

  if (!faltantesB.length) {
    const b2 = laAo >= UMBRALES_ACVIM.laAoB2 && lviddn >= UMBRALES_ACVIM.lviddnB2;
    return resultado(b2 ? 'B2' : 'B1', 'calculado');
  }
  if (historial) return resultado(historial, 'ultima_consulta', faltantesB);

  // Estimado con un solo criterio: si el que hay no cumple → B1 (B2 exige los
  // dos); si cumple → B2 (el estadio más coincidente); sin ninguno → B1.
  let cumpleDisponible = false;
  if (laAo != null) cumpleDisponible = laAo >= UMBRALES_ACVIM.laAoB2;
  else if (lviddn != null) cumpleDisponible = lviddn >= UMBRALES_ACVIM.lviddnB2;
  return resultado(cumpleDisponible ? 'B2' : 'B1', 'estimado', faltantesB);
}

function puntosLaAo(v) {
  if (v < 1.70) return 1;
  if (v <= 1.90) return 2;
  if (v <= 2.50) return 3;
  return 4;
}

function puntosLviddn(v) {
  if (v < 1.70) return 1;
  if (v <= 2.00) return 2;
  if (v <= 2.30) return 3;
  return 4;
}

function puntosEVel(vMs) {
  if (vMs < 1.20) return 1;
  if (vMs <= 1.50) return 2;
  return 3;
}

function clasificacionMINE2(puntaje) {
  if (puntaje == null) return null;
  if (puntaje <= 4) return 'leve';
  if (puntaje <= 6) return 'moderado';
  if (puntaje <= 10) return 'severo';
  return 'tardio';
}

// §2.1 — solo preclínicos (B1 / B2). En C o D no se calcula: la medicación y
// los signos clínicos alteran las variables y el puntaje no es válido.
function aplicaMINE2(ctx) {
  return ctx.especie === 'canino' && (ctx.estadioACVIM === 'B1' || ctx.estadioACVIM === 'B2');
}

// §2 — MINE 2. ctx.estadioACVIM = estadio propuesto por calcularACVIM (si no
// viene, se calcula acá).
function calcularMINE2(ctx) {
  const estadio = ctx.estadioACVIM !== undefined
    ? ctx.estadioACVIM
    : (calcularACVIM(ctx) || {}).valor;
  if (!aplicaMINE2({ ...ctx, estadioACVIM: estadio })) return null;

  const eco = ctx.eco || {};
  const eCms = num2(eco.velocidad_e_mitral);
  const valores = {
    laAo: num2(eco.ai_ao_lineal),
    lviddn: num2(eco.dvid_indexado),
    eVel: eCms == null ? null : r2(eCms / 100), // cm/s → m/s solo para puntuar
  };
  const puntuar = { laAo: puntosLaAo, lviddn: puntosLviddn, eVel: puntosEVel };
  const puntos = {};
  const faltantes = [];
  Object.keys(valores).forEach((k) => {
    if (valores[k] == null) faltantes.push(MINE2_ETIQUETAS[k]);
    else puntos[k] = puntuar[k](valores[k]);
  });
  const datosUsados = {
    'LA/Ao': valores.laAo, LVIDDN: valores.lviddn, 'E (m/s)': valores.eVel, puntos,
  };
  const advertencias = [];
  const resultado = (puntaje, origen, clasificacion) => {
    const clas = clasificacion || clasificacionMINE2(puntaje);
    return {
      valor: puntaje,
      clasificacion: clas,
      b2_avanzado: estadio === 'B2' && clas === 'severo',
      origen,
      datos_usados: datosUsados,
      faltantes,
      advertencias,
    };
  };

  if (!faltantes.length) {
    return resultado(puntos.laAo + puntos.lviddn + puntos.eVel, 'calculado');
  }

  const h = ctx.historial;
  if (h && Number.isInteger(h.mine2_puntaje)) {
    return resultado(h.mine2_puntaje, 'ultima_consulta', h.mine2_clasificacion || null);
  }

  // P7 — coherencia: el faltante recibe el promedio de los presentes,
  // redondeado hacia arriba, sin pasar el máximo de su variable. Sin ninguno → 1.
  const presentes = Object.values(puntos);
  const promedio = presentes.length
    ? Math.ceil(presentes.reduce((a, b) => a + b, 0) / presentes.length)
    : 1;
  const completos = { ...puntos };
  Object.keys(valores).forEach((k) => {
    if (completos[k] == null) completos[k] = Math.min(promedio, MINE2_MAX_PUNTOS[k]);
  });
  datosUsados.puntos_estimados = completos;
  advertencias.push('Puntaje estimado: los datos faltantes se puntuaron en coherencia con los disponibles.');
  return resultado(completos.laAo + completos.lviddn + completos.eVel, 'estimado');
}

// §3.3 — evalúa cada signo HP. Devuelve { items, valores, alerta }.
// items[sitio][clave] = true (presente) | false (evaluado: ausente o
// deshabilitado) | undefined (no evaluado).
function evaluarSignosHP(ctx) {
  const eco = ctx.eco || {};
  const manual = ctx.manual || {};
  const signos = manual.hp_signos || {};
  const deshabilitados = new Set(signos.deshabilitados || []);

  const trvCms = num2(eco.vmax_tricuspideo);
  const aoAp = num2(eco.ao_ap);
  const velRpCms = num2(eco.vel_regurg_pulmonar);
  const at = num2(eco.at_pulmonar);
  const et = num2(eco.et_pulmonar);
  let atEt = num2(eco.at_et_pulmonar);
  if (atEt == null && at != null && et != null && et > 0) atEt = r2(at / et);
  const dvdd = num2(eco.dvdd);
  const dvid = num2(eco.dvid);

  const valores = {
    trv: trvCms == null ? null : r2(trvCms / 100),
    tp_ao: aoAp != null && aoAp > 0 ? r2(1 / aoAp) : null,
    vel_regurg_pulmonar: velRpCms == null ? null : r2(velRpCms / 100),
    rpad: num2(eco.dapd),
    at_pulmonar: at,
    at_et_pulmonar: atEt,
    // dvdd y dvid en mm (8.7d): el cociente no necesita conversión.
    dvd_dvi: dvdd != null && dvid != null && dvid > 0 ? r2(dvdd / dvid) : null,
    morfo_pulmonar: manual.morfo_pulmonar || null,
  };

  const evaluar = (v, presente) => (v == null ? undefined : presente(v));
  const numericos = {
    dvd_dvi: evaluar(valores.dvd_dvi, (v) => v >= UMBRALES_HP.dvdDvi),
    tp_ao: evaluar(valores.tp_ao, (v) => v > UMBRALES_HP.tpAo),
    vel_regurg_pulmonar: evaluar(valores.vel_regurg_pulmonar, (v) => v > UMBRALES_HP.velRegurgPulmonar),
    rpad: evaluar(valores.rpad, (v) => v < UMBRALES_HP.rpad),
    at_pulmonar: evaluar(valores.at_pulmonar, (v) => v < UMBRALES_HP.at),
    at_et_pulmonar: evaluar(valores.at_et_pulmonar, (v) => v < UMBRALES_HP.atEt),
    notching: evaluar(valores.morfo_pulmonar, (v) => v === MORFO_NOTCHING),
  };

  const items = { sitio1: {}, sitio2: {}, sitio3: {} };
  SIGNOS_HP_VISUALES.forEach(({ sitio, clave }) => {
    const v = signos[sitio] ? signos[sitio][clave] : undefined;
    items[sitio][clave] = typeof v === 'boolean' ? v : undefined;
  });
  SIGNOS_HP_NUMERICOS.forEach(({ sitio, clave }) => {
    items[sitio][clave] = numericos[clave];
  });
  // Deshabilitado por el profesional → evaluado, pero no cuenta.
  Object.keys(items).forEach((sitio) => {
    Object.keys(items[sitio]).forEach((clave) => {
      if (deshabilitados.has(`${sitio}.${clave}`) && items[sitio][clave] !== undefined) {
        items[sitio][clave] = false;
      }
    });
  });

  const alertaTrv = valores.trv != null && valores.trv > UMBRALES_HP.trvBajo
    && !deshabilitados.has('trv');
  const alertaSignos = SIGNOS_HP_NUMERICOS
    .filter((s) => s.alerta)
    .some((s) => items[s.sitio][s.clave] === true);
  return { items, valores, alerta: alertaTrv || alertaSignos };
}

function matrizHP(trv, nSitios) {
  if (trv == null || trv <= UMBRALES_HP.trvBajo) {
    if (nSitios <= 1) return 'baja';
    return nSitios === 2 ? 'intermedia' : 'alta';
  }
  if (trv <= UMBRALES_HP.trvAlto) return nSitios <= 1 ? 'intermedia' : 'alta';
  return nSitios === 0 ? 'intermedia' : 'alta';
}

// hp_sospecha (§3.1): sección habilitada a mano, o por alerta numérica, y no
// deshabilitada. manual.hp_seccion ∈ 'auto' | 'habilitada' | 'deshabilitada'.
function hpSospecha(ctx, evaluacion) {
  if (ctx.especie !== 'canino') return false;
  const seccion = (ctx.manual && ctx.manual.hp_seccion) || 'auto';
  if (seccion === 'deshabilitada') return false;
  if (seccion === 'habilitada') return true;
  return (evaluacion || evaluarSignosHP(ctx)).alerta;
}

// §3 — HP.
function calcularHP(ctx) {
  if (ctx.especie !== 'canino') return null;
  const evaluacion = evaluarSignosHP(ctx);
  if (!hpSospecha(ctx, evaluacion)) return null;

  const { items, valores } = evaluacion;
  const sitios = ['sitio1', 'sitio2', 'sitio3'];
  const evaluados = sitios.filter((s) => Object.values(items[s]).some((v) => v !== undefined));
  const conSigno = sitios.filter((s) => Object.values(items[s]).some((v) => v === true));
  const nSitios = conSigno.length;

  const faltantes = [];
  if (valores.trv == null) faltantes.push('TRV');
  const eco = ctx.eco || {};
  [['DVDd', 'dvdd'], ['DVDs', 'dvds'], ['PLVDd', 'plvdd'], ['PLVDs', 'plvds']].forEach(([etiqueta, col]) => {
    if (num2(eco[col]) == null) faltantes.push(etiqueta);
  });

  const advertencias = [];
  if (items.sitio1.dvd_dvi === true) {
    advertencias.push('DVD/DVI ≥ 0.70: sobrecarga del VD sospechosa.');
  }
  const base = {
    n_sitios: nSitios,
    sitios_evaluados: evaluados.length,
    alerta: evaluacion.alerta,
    datos_usados: { ...valores, sitios_con_signo: conSigno },
    faltantes,
    advertencias,
  };

  // Tabla de §3.1: TRV + 3 sitios evaluados → cerrado. Si no, prima la última
  // consulta; sin ella, se estima con la matriz y lo disponible (sin nada → baja).
  if (valores.trv != null && evaluados.length === 3) {
    return { ...base, valor: matrizHP(valores.trv, nSitios), origen: 'calculado' };
  }
  const h = ctx.historial;
  if (h && ['baja', 'intermedia', 'alta'].includes(h.hp_clasificacion)) {
    return { ...base, valor: h.hp_clasificacion, origen: 'ultima_consulta' };
  }
  if (evaluados.length === 2) advertencias.push('Orientación con 2 de los 3 sitios evaluados.');
  return { ...base, valor: matrizHP(valores.trv, nSitios), origen: 'estimado' };
}

// Orquestador: las tres clasificaciones con un mismo ctx.
function calcularClasificaciones(ctx) {
  const acvim = calcularACVIM(ctx);
  const mine2 = calcularMINE2({ ...ctx, estadioACVIM: acvim ? acvim.valor : null });
  const hp = calcularHP(ctx);
  return { acvim, mine2, hp };
}
// <<< CLASIFICACION-PURA

// --- 10b. UI -------------------------------------------------------------------
// Historial de "última consulta": lo va a cargar un webhook nuevo de n8n (fuera
// de 8.7b). Mientras tanto queda null y las funciones saltan ese paso.
window.historialUltimaConsulta = window.historialUltimaConsulta || null;

const ORIGEN_TEXTO = {
  calculado: 'calculado',
  ultima_consulta: 'última consulta',
  estimado: 'estimado',
  manual: 'manual',
};

const bloqueInterpretacion = document.getElementById('bloque-interpretacion');
const interpResultados = document.getElementById('interp-resultados');
const interpDisclaimers = document.getElementById('interp-disclaimers');
const selectAcvimManual = document.getElementById('interp-acvim-manual');
const selectMorfoAortica = document.getElementById('interp-morfo-aortica');
const selectMorfoPulmonar = document.getElementById('interp-morfo-pulmonar');
// 8.7f: la ecografía pulmonar ya no tiene casilla "Activar". Queda activada
// al abrir el bloque por primera vez (y sigue activada aunque se lo vuelva a
// cerrar, para no perder lo elegido).
const bloqueEcoPulmonar = document.getElementById('bloque-eco-pulmonar');
let ecoPulmonarActivada = false;
const selectEcoPulmonar = document.getElementById('eco-pulmonar-hallazgos');
const bloqueCorazonDerecho = document.getElementById('bloque-corazon-derecho');
const selectHpSeccion = document.getElementById('hp-seccion-estado');
const hpAlerta = document.getElementById('hp-alerta');
const hpSignosVisuales = document.getElementById('hp-signos-visuales');
const hpSignosNumericos = document.getElementById('hp-signos-numericos');

function valorEco(columna) {
  const campo = document.getElementById(`eco-${columna}`);
  return campo ? String(campo.value).trim() : '';
}

// AT:ET (§3.3): si el PDF no lo trae y hay AT y ET, se calcula at/et. El campo
// calculado lleva data-auto para recalcularlo (o vaciarlo) cuando cambian AT/ET;
// un valor cargado a mano o del PDF no se pisa.
function sincronizarAtEtPulmonar() {
  const campo = document.getElementById('eco-at_et_pulmonar');
  if (!campo) return;
  const esAuto = campo.dataset.auto === '1';
  if (campo.value !== '' && !esAuto) return;
  const at = num2(valorEco('at_pulmonar'));
  const et = num2(valorEco('et_pulmonar'));
  const antes = campo.value;
  if (at != null && et != null && et > 0) {
    campo.value = r2(at / et);
    campo.dataset.auto = '1';
  } else if (esAuto) {
    campo.value = '';
    delete campo.dataset.auto;
  }
  if (campo.value !== antes) actualizarVisibilidadTodosEco();
}

function leerSignosHP() {
  const signos = {};
  if (hpSignosVisuales) {
    hpSignosVisuales.querySelectorAll('select[data-sitio]').forEach((select) => {
      if (select.value === '') return;
      const { sitio, clave } = select.dataset;
      signos[sitio] = signos[sitio] || {};
      signos[sitio][clave] = select.value === 'si';
    });
  }
  const deshabilitados = hpSignosNumericos
    ? Array.from(hpSignosNumericos.querySelectorAll('input[data-item]:checked')).map((c) => c.dataset.item)
    : [];
  if (deshabilitados.length) signos.deshabilitados = deshabilitados;
  return signos;
}

// Grupo del diagnóstico de lista elegido ('Mitral', 'CMD', ...), o null.
function grupoDiagnosticoElegido() {
  const elegido = leerTexto('interp-diagnostico');
  const grupo = DIAGNOSTICOS_INTERPRETACION.find(([, opciones]) => opciones.includes(elegido));
  return grupo ? grupo[0] : null;
}

// 'catalogar' | 'omitir' | null (sin decidir): qué hacer con ACVIM / MINE 2 cuando el
// diagnóstico es de estructura y función conservada (CRITERIOS §1.1 ter).
let decisionConservada = null;

// Solo hay algo que decidir si, sin omitir, ACVIM aplicaría.
function conservadaAplica(ctx) {
  return ctx.diagnostico_grupo === GRUPO_CONSERVADA && aplicaACVIM({ ...ctx, clasificacion_omitida: false });
}

async function preguntarConservada() {
  const dialogo = document.getElementById('conservada-dialogo');
  dialogo.returnValue = ''; // Escape cierra sin cambiarlo: no decide nada
  dialogo.showModal();
  await new Promise((resolver) => { dialogo.addEventListener('close', resolver, { once: true }); });
  if (['catalogar', 'omitir'].includes(dialogo.returnValue)) decisionConservada = dialogo.returnValue;
  recalcularClasificaciones();
}

// Al enviar: si falta decidir, pregunta. true si se puede seguir.
async function confirmarConservada() {
  const falta = () => !decisionConservada && conservadaAplica(leerContextoClasificacion());
  if (falta()) await preguntarConservada();
  return !falta();
}

function actualizarEstadoConservada(ctx) {
  const estado = document.getElementById('conservada-estado');
  estado.hidden = !conservadaAplica(ctx);
  estado.querySelector('span').textContent = {
    catalogar: 'Se incluye la clasificación ACVIM / MINE 2.',
    omitir: 'Clasificación ACVIM / MINE 2 omitida.',
  }[decisionConservada] || '⚠️ Falta elegir si catalogar u omitir ACVIM / MINE 2.';
  estado.querySelector('button').textContent = decisionConservada ? 'Cambiar' : 'Elegir';
}

function leerContextoClasificacion() {
  const grupoDiagnostico = grupoDiagnosticoElegido();
  const hallazgos = ecoPulmonarActivada && selectEcoPulmonar
    ? Array.from(selectEcoPulmonar.selectedOptions).map((o) => o.value)
    : null;
  return {
    especie: document.getElementById('paciente-especie').value || null,
    soplos: leerSoplos(),
    anamnesis: leerTexto('consulta-anamnesis'),
    diagnostico_grupo: grupoDiagnostico,
    clasificacion_omitida: grupoDiagnostico === GRUPO_CONSERVADA && decisionConservada === 'omitir',
    alteracion_av: hayAlteracionAV(leerDescripcionMorfologica()),
    eco: leerBloqueEcocardiografia() || {},
    manual: {
      acvim_estadio: selectAcvimManual ? selectAcvimManual.value || null : null,
      eco_pulmonar_hallazgos: hallazgos,
      morfo_aortica: selectMorfoAortica ? selectMorfoAortica.value || null : null,
      morfo_pulmonar: selectMorfoPulmonar ? selectMorfoPulmonar.value || null : null,
      hp_signos: leerSignosHP(),
      hp_seccion: selectHpSeccion ? selectHpSeccion.value : 'auto',
    },
    historial: window.historialUltimaConsulta || null,
  };
}

function textoResultados(ctx, { acvim, mine2, hp }) {
  const lineas = [];
  const otraEnfermedad = ctx.especie === 'canino' && GRUPOS_NO_ENDOCARDIOSIS.includes(ctx.diagnostico_grupo);
  let sinAcvim = 'ACVIM: no aplica (solo perros con soplo de foco mitral).';
  if (otraEnfermedad) sinAcvim = `ACVIM: no aplica (el diagnóstico elegido, ${ctx.diagnostico_grupo}, no es endocardiosis).`;
  else if (ctx.clasificacion_omitida && conservadaAplica(ctx)) sinAcvim = 'ACVIM: omitido por el profesional (estructura y función conservada).';
  lineas.push(acvim ? `ACVIM: ${acvim.valor} (${ORIGEN_TEXTO[acvim.origen]})` : sinAcvim);
  if (mine2) {
    const avanzado = mine2.b2_avanzado ? ' · B2 avanzado' : '';
    lineas.push(`MINE 2: ${mine2.valor}/11 — ${mine2.clasificacion}${avanzado} (${ORIGEN_TEXTO[mine2.origen]})`);
  } else {
    lineas.push(acvim && (acvim.valor === 'C' || acvim.valor === 'D')
      ? `MINE 2: no se calcula en estadio ${acvim.valor} (solo es válido en B1 o B2).`
      : 'MINE 2: no aplica (solo perros en estadio B1 o B2).');
  }
  if (hp) {
    const trv = hp.datos_usados.trv == null ? 'no medible' : `${hp.datos_usados.trv} m/s`;
    lineas.push(`HP: probabilidad ${hp.valor} · TRV ${trv} · ${hp.n_sitios} sitio(s) con signos (${ORIGEN_TEXTO[hp.origen]})`);
  } else {
    lineas.push(ctx.especie === 'canino'
      ? 'HP: sección "Corazón derecho" sin habilitar.'
      : 'HP: no aplica (solo perros).');
  }
  if (criteriosCruzados(ctx).includes('endocardiosis')) {
    lineas.push('Criterio cruzado: endocardiosis (alteración valvular AV + soplo).');
  }
  [acvim, mine2, hp].forEach((r) => {
    if (r) r.advertencias.forEach((a) => lineas.push(`⚠️ ${a}`));
  });
  return lineas.join('\n');
}

// §0.3 — disclaimer con una casilla por dato faltante. Solo en pantalla.
function renderizarDisclaimers(resultados) {
  if (!interpDisclaimers) return;
  interpDisclaimers.innerHTML = '';
  const nombres = { acvim: 'ACVIM', mine2: 'MINE 2', hp: 'HP' };
  const yaMostrados = new Set();
  Object.entries(resultados).forEach(([clave, r]) => {
    if (!r || !r.faltantes.length) return;
    const caja = document.createElement('div');
    caja.className = 'interp-disclaimer';
    const texto = document.createElement('p');
    texto.textContent = `${nombres[clave]}: falta ${r.faltantes.join(', ')} para clasificar.`;
    caja.appendChild(texto);
    r.faltantes.forEach((faltante) => {
      const destino = DESTINO_FALTANTES[faltante];
      if (!destino || yaMostrados.has(destino.columna)) return;
      yaMostrados.add(destino.columna);
      const label = document.createElement('label');
      label.className = 'campo-label';
      label.textContent = destino.unidad ? `${faltante} (${destino.unidad})` : faltante;
      const input = document.createElement('input');
      input.type = 'number';
      input.step = 'any';
      input.className = 'input-control';
      input.dataset.columna = destino.columna;
      label.appendChild(input);
      caja.appendChild(label);
    });
    interpDisclaimers.appendChild(caja);
  });
}

function textoItemNumerico(evaluacion, sitio, clave) {
  const estado = evaluacion.items[sitio][clave];
  const valor = clave === 'notching' ? evaluacion.valores.morfo_pulmonar : evaluacion.valores[clave];
  if (estado === undefined) return 'sin dato';
  return `${valor} → ${estado ? 'presente' : 'no cuenta'}`;
}

function renderizarSignosNumericos(evaluacion) {
  if (!hpSignosNumericos) return;
  hpSignosNumericos.querySelectorAll('[data-valor-item]').forEach((span) => {
    const item = span.dataset.valorItem;
    if (item === 'trv') {
      const trv = evaluacion.valores.trv;
      span.textContent = trv == null ? 'sin dato' : `${trv} m/s${trv > UMBRALES_HP.trvBajo ? ' → alerta' : ''}`;
      return;
    }
    const [sitio, clave] = item.split('.');
    span.textContent = textoItemNumerico(evaluacion, sitio, clave);
  });
}

function recalcularClasificaciones() {
  if (!bloqueInterpretacion) return null;
  sincronizarAtEtPulmonar();
  const ctx = leerContextoClasificacion();
  const resultados = calcularClasificaciones(ctx);
  const evaluacion = evaluarSignosHP(ctx);

  // "Corazón derecho" vacía por defecto; una alerta numérica la abre sola
  // (salvo que el profesional la haya deshabilitado).
  const alertaActiva = ctx.especie === 'canino' && evaluacion.alerta
    && ctx.manual.hp_seccion !== 'deshabilitada';
  if (hpAlerta) {
    hpAlerta.hidden = !alertaActiva;
    hpAlerta.textContent = alertaActiva ? '⚠️ Signo de alerta numérico: se habilitó la sección.' : '';
  }
  if (alertaActiva && bloqueCorazonDerecho && ctx.manual.hp_seccion === 'auto') {
    bloqueCorazonDerecho.open = true;
  }

  if (interpResultados) interpResultados.textContent = textoResultados(ctx, resultados);
  actualizarEstadoConservada(ctx);
  renderizarDisclaimers(resultados);
  renderizarSignosNumericos(evaluacion);
  window.actualizarBotonesLimpiar?.();
  return resultados;
}

// Claves de la interpretación para payload.examen_clinico (n8n las mapea a
// atenciones_cardiologia en 8.7c). Recalcula en el momento del envío.
function leerInterpretacion() {
  if (!bloqueInterpretacion) return {};
  const ctx = leerContextoClasificacion();
  const { acvim, mine2, hp } = calcularClasificaciones(ctx);
  const traza = (r) => (r ? { origen: r.origen, faltantes: r.faltantes, advertencias: r.advertencias } : null);
  const advertencias = { acvim: traza(acvim), mine2: traza(mine2), hp: traza(hp) };
  const cruzados = criteriosCruzados(ctx);
  if (cruzados.length) advertencias.criterios_cruzados = cruzados;
  const hayAdvertencias = Object.values(advertencias).some(Boolean);
  return {
    acvim_estadio: acvim ? acvim.valor : null,
    acvim_origen: acvim ? acvim.origen : null,
    mine2_puntaje: mine2 ? mine2.valor : null,
    mine2_clasificacion: mine2 ? mine2.clasificacion : null,
    hp_clasificacion: hp ? hp.valor : null,
    hp_sospecha: ctx.especie === 'canino' ? Boolean(hp) : null,
    hp_signos: hp ? ctx.manual.hp_signos : null,
    hp_n_sitios: hp ? hp.n_sitios : null,
    clasificacion_advertencias: hayAdvertencias ? advertencias : null,
    morfo_aortica: ctx.manual.morfo_aortica,
    morfo_pulmonar: ctx.manual.morfo_pulmonar,
    eco_pulmonar_hallazgos: ctx.manual.eco_pulmonar_hallazgos,
  };
}

// --- Armado de los controles ---------------------------------------------------
if (selectMorfoAortica) poblarSelect(selectMorfoAortica, { opciones: OPCIONES_MORFO_AORTICA, default: '' });
if (selectMorfoPulmonar) poblarSelect(selectMorfoPulmonar, { opciones: OPCIONES_MORFO_PULMONAR, default: '' });

// 8.7i: diagnóstico de lista, agrupado por patología (42 opciones). Selección
// única, vacío por defecto. El texto elegido viaja tal cual (leerDiagnostico,
// Sección 9).
const DIAGNOSTICOS_INTERPRETACION = [
  ['Mitral', [
    'Hallazgos compatibles con: ENFERMEDAD MITRAL ACVIM B1.',
    'Hallazgos compatibles con: ENFERMEDAD MITRAL ACVIM B2.',
    'Hallazgos compatibles con: INSUFICIENCIA MITRAL ACVIM Ca.',
    'Hallazgos compatibles con: INSUFICIENCIA MITRAL ACVIM Cc.',
    'Hallazgos compatibles con: INSUFICIENCIA MITRAL ACVIM Da.',
    'Hallazgos compatibles con: INSUFICIENCIA MITRAL ACVIM Dc.',
  ]],
  ['Tricuspídea', [
    'Hallazgos compatibles con: ENFERMEDAD TRICUSPÍDEA ACVIM B1.',
    'Hallazgos compatibles con: ENFERMEDAD TRICUSPÍDEA ACVIM B2.',
    'Hallazgos compatibles con: INSUFICIENCIA TRICUSPÍDEA ACVIM Ca.',
    'Hallazgos compatibles con: INSUFICIENCIA TRICUSPÍDEA ACVIM Cc.',
    'Hallazgos compatibles con: INSUFICIENCIA TRICUSPÍDEA ACVIM Da.',
    'Hallazgos compatibles con: INSUFICIENCIA TRICUSPÍDEA ACVIM Dc.',
  ]],
  ['AV Bilateral', [
    'Hallazgos compatibles con: ENFERMEDAD AV BILATERAL ACVIM B1.',
    'Hallazgos compatibles con: ENFERMEDAD AV BILATERAL ACVIM B2.',
    'Hallazgos compatibles con: INSUFICIENCIA AV BILATERAL ACVIM Ca.',
    'Hallazgos compatibles con: INSUFICIENCIA AV BILATERAL ACVIM Cc.',
    'Hallazgos compatibles con: INSUFICIENCIA AV BILATERAL ACVIM Da.',
  ]],
  ['CMD', [
    'Hallazgos sugerentes de: CMD/ Miocarditis / Hipotiroidismo.',
    'Hallazgos sugerentes de: Hipotiroidismo / CMD/ Miocarditis.',
    'Hallazgos sugerentes de: CMD en fase oculta / CMAVD.',
    'Hallazgos compatibles con: CMD LEVE.',
    'Hallazgos compatibles con: CMD MODERADA.',
    'Hallazgos compatibles con: CMD SEVERA.',
  ]],
  ['CMAVD', [
    'Hallazgos compatibles con: CMAVD LEVE.',
    'Hallazgos compatibles con: CMAVD MODERADA.',
    'Hallazgos compatibles con: CMAVD SEVERA.',
  ]],
  ['Estenosis Pulmonar', [
    'Hallazgos compatibles con: ESTENOSIS PULMONAR TIPO I LEVE.',
    'Hallazgos compatibles con: ESTENOSIS PULMONAR TIPO I MODERADA.',
    'Hallazgos compatibles con: ESTENOSIS PULMONAR TIPO I SEVERA.',
    'Hallazgos compatibles con: ESTENOSIS PULMONAR TIPO II LEVE.',
    'Hallazgos compatibles con: ESTENOSIS PULMONAR TIPO II MODERADA.',
    'Hallazgos compatibles con: ESTENOSIS PULMONAR TIPO II SEVERA.',
  ]],
  ['Conducto Arterioso Persistente', [
    'Hallazgos compatibles con: CONDUCTO ARTERIOSO PERSISTENTE LEVE.',
    'Hallazgos compatibles con: CONDUCTO ARTERIOSO PERSISTENTE MODERADO.',
    'Hallazgos compatibles con: CONDUCTO ARTERIOSO PERSISTENTE SEVERO.',
    'Hallazgos sugerentes de: CONDUCTO ARTERIOSO PERSISTENTE LEVE.',
    'Hallazgos sugerentes de: CONDUCTO ARTERIOSO PERSISTENTE MODERADO.',
    'Hallazgos sugerentes de: CONDUCTO ARTERIOSO PERSISTENTE SEVERO.',
  ]],
  ['Comunicación Interatrial', [
    'Hallazgos sugerentes de: Comunicación interatrial.',
    'Hallazgos compatibles con: Comunicación interatrial.',
  ]],
  ['Estructura y función conservada', [
    'Hallazgos compatibles con: Estructura y función cardíaca conservada sin evidencias de cardiopatía primaria.',
    'Hallazgos compatibles con: Estructura y función cardíaca conservada.',
  ]],
];

const selectDiagnostico = document.getElementById('interp-diagnostico');
if (selectDiagnostico) {
  const vacia = document.createElement('option');
  vacia.value = '';
  vacia.textContent = '—';
  selectDiagnostico.appendChild(vacia);
  DIAGNOSTICOS_INTERPRETACION.forEach(([grupo, opciones]) => {
    const optgroup = document.createElement('optgroup');
    optgroup.label = grupo;
    opciones.forEach((texto) => {
      const opcion = document.createElement('option');
      opcion.value = texto;
      opcion.textContent = texto;
      optgroup.appendChild(opcion);
    });
    selectDiagnostico.appendChild(optgroup);
  });
  // Otro diagnóstico = otra decisión.
  selectDiagnostico.addEventListener('change', () => {
    decisionConservada = null;
    if (conservadaAplica(leerContextoClasificacion())) preguntarConservada();
  });
  document.querySelector('#conservada-estado button').addEventListener('click', preguntarConservada);
}

if (selectEcoPulmonar) {
  HALLAZGOS_ECO_PULMONAR.forEach((texto, i) => {
    const opcion = document.createElement('option');
    opcion.value = texto;
    opcion.textContent = `${i + 1}. ${texto}`;
    selectEcoPulmonar.appendChild(opcion);
  });
}
if (bloqueEcoPulmonar && selectEcoPulmonar) {
  bloqueEcoPulmonar.addEventListener('toggle', () => {
    if (!bloqueEcoPulmonar.open || ecoPulmonarActivada) return;
    ecoPulmonarActivada = true;
    recalcularClasificaciones();
  });
}

if (hpSignosVisuales) {
  SIGNOS_HP_VISUALES.forEach(({ sitio, clave, etiqueta }) => {
    const label = document.createElement('label');
    label.className = 'campo-label';
    label.textContent = etiqueta;
    const select = document.createElement('select');
    select.className = 'input-control';
    select.dataset.sitio = sitio;
    select.dataset.clave = clave;
    [['', 'Sin evaluar'], ['si', 'Sí'], ['no', 'No']].forEach(([valor, texto]) => {
      const opcion = document.createElement('option');
      opcion.value = valor;
      opcion.textContent = texto;
      select.appendChild(opcion);
    });
    label.appendChild(select);
    hpSignosVisuales.appendChild(label);
  });
}

if (hpSignosNumericos) {
  const items = [{ item: 'trv', etiqueta: 'TRV > 3.0 m/s' }]
    .concat(SIGNOS_HP_NUMERICOS.map((s) => ({ item: `${s.sitio}.${s.clave}`, etiqueta: s.etiqueta })));
  items.forEach(({ item, etiqueta }) => {
    const fila = document.createElement('div');
    fila.className = 'fila-signo-hp';
    const nombre = document.createElement('span');
    nombre.textContent = etiqueta;
    const valor = document.createElement('span');
    valor.className = 'valor-signo-hp';
    valor.dataset.valorItem = item;
    const label = document.createElement('label');
    label.className = 'opcion-check';
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.dataset.item = item;
    label.append(check, ' No coincide (deshabilitar)');
    fila.append(nombre, valor, label);
    hpSignosNumericos.appendChild(fila);
  });
}

// --- Disparadores de recálculo -------------------------------------------------
if (bloqueInterpretacion) {
  // Selector ACVIM, morfologías, estado de la sección, signos y deshabilitados.
  bloqueInterpretacion.addEventListener('change', (evento) => {
    const objetivo = evento.target;
    if (objetivo.dataset && objetivo.dataset.columna) return; // casillas: abajo
    // Marcar un signo visual a mano habilita la sección si estaba en automático.
    if (objetivo.dataset && objetivo.dataset.sitio && objetivo.value !== ''
        && selectHpSeccion && selectHpSeccion.value === 'auto') {
      selectHpSeccion.value = 'habilitada';
    }
    recalcularClasificaciones();
  });
}

// Casillas del disclaimer: el valor tipeado va a su campo eco (y de ahí al
// payload, como si viniera del PDF) y se recalcula todo.
if (interpDisclaimers) {
  interpDisclaimers.addEventListener('change', (evento) => {
    const input = evento.target;
    if (!input.dataset || !input.dataset.columna || input.value === '') return;
    const campo = document.getElementById(`eco-${input.dataset.columna}`);
    if (!campo) return;
    campo.value = input.value;
    delete campo.dataset.precargado;
    recalcularIndicesEcoDesdeFormulario();
    recalcularClasificaciones();
  });
}

if (selectEcoPulmonar) selectEcoPulmonar.addEventListener('change', recalcularClasificaciones);
if (bloqueEcoInteractivo) bloqueEcoInteractivo.addEventListener('input', recalcularClasificaciones);
if (campoPesoPaciente) campoPesoPaciente.addEventListener('input', recalcularClasificaciones);
if (selectEspecie) selectEspecie.addEventListener('change', recalcularClasificaciones);
if (listaSoplos) {
  listaSoplos.addEventListener('change', recalcularClasificaciones);
  listaSoplos.addEventListener('click', (evento) => {
    if (evento.target.closest('.btn-eliminar-soplo')) recalcularClasificaciones();
  });
}
if (btnAgregarSoplo) btnAgregarSoplo.addEventListener('click', recalcularClasificaciones);
const campoAnamnesis = document.getElementById('consulta-anamnesis');
if (campoAnamnesis) campoAnamnesis.addEventListener('input', recalcularClasificaciones);

// Para los llamados desde secciones anteriores (filiación, PDF), que pueden
// correr antes de que esta sección se haya inicializado.
window.recalcularClasificaciones = recalcularClasificaciones;
recalcularClasificaciones();

// ---------------------------------------------------------------------------
// 11. Consulta anterior y "Limpiar" por sección (regla de Marcelo, 2027-01-01)
// ---------------------------------------------------------------------------
// Tres puntos de partida: paciente nuevo (valores por defecto), consulta anterior
// (precargarConsultaAnterior) o perfil clínico (Sección 1). Sobre cualquiera, un PDF
// nuevo reemplaza lo precargado de su sección y lo último que edita el profesional vale.
function ponerValor(id, valor) {
  const campo = document.getElementById(id);
  const texto = valor == null ? '' : String(valor);
  // Una opción vieja, que ya no está en la lista, se agrega para no perderla.
  if (campo.tagName === 'SELECT' && !Array.from(campo.options).some((o) => o.value === texto)) {
    campo.append(new Option(texto, texto));
  }
  campo.value = texto;
}

const CAMPOS_CONSULTA = ['consulta-motivo', 'consulta-motivo-otro', 'consulta-anamnesis'];
const CAMPOS_CONSTANTES = ['clinica-fc', 'clinica-fr', 'clinica-fr-tipo', 'clinica-mucosas'];
const CAMPOS_EXAMEN = Object.fromEntries([
  'sensorio', 'pulso_femoral', 'reflejo_tusigeno', 'hidratacion', 'tllc', 'sucusion',
  'auscultacion_pulmonar_patron', 'auscultacion_pulmonar_amplitud', 'auscultacion_pulmonar_sltb',
].map((clave) => [clave, CAMPOS_PERFIL_EXAMEN[clave]]));
const CAMPOS_INTERPRETACION = [
  'interp-acvim-manual', 'interp-morfo-aortica', 'interp-morfo-pulmonar', 'interp-diagnostico', 'consulta-diagnostico',
];

const hayValor = (ids) => ids.some((id) => document.getElementById(id).value.trim() !== '');
const vaciar = (ids) => ids.forEach((id) => { document.getElementById(id).value = ''; });
const ocultarLog = (id) => { document.getElementById(id).hidden = true; };
const checksMorfologia = () => Array.from(morfologiaOpciones.querySelectorAll('input'));
const controlesHP = () => Array.from(bloqueCorazonDerecho.querySelectorAll('select[data-sitio], input[data-item]'));

function limpiarPresion() {
  presionPdf = null;
  escribirCamposPresion({});
  ocultarLog('presion-pdf-log');
  actualizarAvisosPresion();
}
const hayPresion = () => !presionLeyendo && (hayPresionPdf() || hayValor(Object.values(CAMPOS_PRESION)));

// Cada sección: si tiene algo cargado (muestra el botón) y cómo se vacía.
const SECCIONES_LIMPIAR = {
  medicacion: {
    hay: () => listaMedicacion.children.length > 0,
    limpiar: () => LISTAS_MEDICACION.forEach((lista) => lista.replaceChildren()),
  },
  consulta: {
    hay: () => hayValor(CAMPOS_CONSULTA),
    limpiar: () => { vaciar(CAMPOS_CONSULTA); grupoMotivoOtro.hidden = true; },
  },
  // La presión sale en el informe dentro de las constantes.
  constantes: {
    hay: () => !presionLeyendo && (hayValor(CAMPOS_CONSTANTES) || hayPresion()),
    limpiar: () => { vaciar(CAMPOS_CONSTANTES); limpiarPresion(); },
  },
  presion: { hay: hayPresion, limpiar: limpiarPresion },
  examen: {
    hay: () => hayValor(Object.values(CAMPOS_EXAMEN)) || listaSoplos.children.length > 0
      || checksAuscCardiaca().some((check) => check.checked),
    limpiar: () => {
      vaciar(Object.values(CAMPOS_EXAMEN));
      listaSoplos.replaceChildren();
      auscCardiacaTocadaAMano = true; // si no, volvería sola a "Normal"
      marcarAuscCardiaca([]);
      actualizarSoplos();
    },
  },
  eco: {
    hay: () => !ecoLeyendo && (ecoPdf !== null || camposEco().some(campoEcoTieneValor)),
    limpiar: () => {
      vaciarCamposEco(camposEco());
      ecoLviddnPdf = null;
      ecoPdf = null;
      ocultarLog('eco-pdf-log');
      armarMiniaturasEco();
      actualizarImagenesEco();
      actualizarVisibilidadTodosEco();
    },
  },
  morfologia: {
    hay: () => leerDescripcionMorfologica() !== null,
    limpiar: () => {
      checksMorfologia().forEach((check) => { check.checked = false; });
      vaciar(['morfologia-texto']);
    },
  },
  ekg: {
    hay: () => ekgLeyendo === 0 && estudiosEKG.length > 0,
    limpiar: () => { quitarEstudiosEKG([...estudiosEKG]); ocultarLog('ekg-pdf-log'); },
  },
  eco_pulmonar: {
    hay: () => selectEcoPulmonar.selectedOptions.length > 0,
    limpiar: () => {
      Array.from(selectEcoPulmonar.options).forEach((opcion) => { opcion.selected = false; });
      ecoPulmonarActivada = false;
      bloqueEcoPulmonar.open = false; // al abrirlo se vuelve a activar
    },
  },
  interpretacion: {
    hay: () => hayValor(CAMPOS_INTERPRETACION) || selectHpSeccion.value !== 'auto'
      || Object.keys(leerSignosHP()).length > 0,
    limpiar: () => {
      vaciar(CAMPOS_INTERPRETACION);
      selectHpSeccion.value = 'auto';
      controlesHP().forEach((control) => { if (control.type === 'checkbox') control.checked = false; else control.value = ''; });
      decisionConservada = null;
    },
  },
  indicaciones: {
    hay: () => hayValor(['consulta-indicaciones']),
    limpiar: () => vaciar(['consulta-indicaciones']),
  },
};

// Se asigna a window recién acá: recalcularClasificaciones corre antes, durante la carga.
window.actualizarBotonesLimpiar = () => {
  document.querySelectorAll('[data-limpiar]').forEach((boton) => {
    boton.hidden = !SECCIONES_LIMPIAR[boton.dataset.limpiar].hay();
  });
};

document.querySelectorAll('[data-limpiar]').forEach((boton) => {
  boton.addEventListener('click', () => {
    // abort y no stop: lo último dictado no vuelve a escribirse en lo que se vacía.
    if (dictadoActivo) dictadoActivo.recognition.abort();
    SECCIONES_LIMPIAR[boton.dataset.limpiar].limpiar();
    actualizarAutocompletadoEKG();
    recalcularClasificaciones();
  });
});
// Después de los demás listeners del mismo evento.
['input', 'change', 'click'].forEach((tipo) => {
  document.addEventListener(tipo, () => setTimeout(window.actualizarBotonesLimpiar, 0));
});

// Carga los datos de la consulta anterior del paciente. `anterior` tiene la forma del
// payload (Sección 5); cada bloque es opcional. No trae imágenes, trazados ni gráficos.
// PENDIENTE: todavía nadie la llama. Falta el webhook de n8n que devuelva esos datos.
function precargarConsultaAnterior(anterior) {
  const { filiacion = {}, examen_clinico: examen, datos_presion: presion } = anterior;

  // Filiación: solo completa lo vacío. Lo que llegó de MyVete hoy es más nuevo.
  const faltan = (datos, prefijo) => Object.fromEntries(Object.entries(datos || {})
    .filter(([clave]) => !document.getElementById(`${prefijo}-${clave}`)?.value));
  const mascota = faltan(filiacion.mascota, 'paciente');
  mascota.especie = especieConfirmada ? especieActual() : filiacion.mascota?.especie || especieActual();
  aplicarFiliacion({ tutor: faltan(filiacion.tutor, 'tutor'), mascota }, 'consulta anterior');

  if (examen) {
    const motivoDeLista = !examen.motivo || CATALOGO_EXAMEN.motivo.opciones.includes(examen.motivo);
    ponerValor('consulta-motivo', motivoDeLista ? examen.motivo : MOTIVO_OTRO);
    ponerValor('consulta-motivo-otro', motivoDeLista ? '' : examen.motivo);
    ponerValor('consulta-anamnesis', examen.anamnesis);
    ponerValor('clinica-fc', examen.fc_numero);
    ponerValor('clinica-fr', examen.fr_numero);
    ponerValor('clinica-fr-tipo', examen.fr_tipo);
    ponerValor('clinica-mucosas', examen.mucosas);
    Object.entries(CAMPOS_EXAMEN).forEach(([clave, id]) => ponerValor(id, examen[clave]));
    ponerValor('consulta-indicaciones', examen.indicaciones);

    // El diagnóstico viaja en una sola clave: el de lista en el primer renglón.
    const renglones = (examen.diagnostico || '').split('\n');
    const deLista = DIAGNOSTICOS_INTERPRETACION.some(([, opciones]) => opciones.includes(renglones[0]));
    ponerValor('interp-diagnostico', deLista ? renglones.shift() : '');
    ponerValor('consulta-diagnostico', renglones.join('\n'));
    ponerValor('interp-acvim-manual', examen.acvim_origen === 'manual' ? examen.acvim_estadio : '');
    ponerValor('interp-morfo-aortica', examen.morfo_aortica);
    ponerValor('interp-morfo-pulmonar', examen.morfo_pulmonar);

    const signos = examen.hp_signos || {};
    cargarSignosHP(signos);
    controlesHP().filter((control) => control.type === 'checkbox').forEach((check) => {
      check.checked = (signos.deshabilitados || []).includes(check.dataset.item);
    });
    const hallazgos = examen.eco_pulmonar_hallazgos || [];
    Array.from(selectEcoPulmonar.options).forEach((opcion) => { opcion.selected = hallazgos.includes(opcion.value); });
    ecoPulmonarActivada = hallazgos.length > 0;

    const soplos = examen.soplos || [];
    const auscultacion = examen.auscultacion_cardiaca || [];
    const automatica = soplos.length ? '' : AUSC_CARDIACA_NORMAL;
    grupoMotivoOtro.hidden = selectMotivo.value !== MOTIVO_OTRO;
    cargarSoplosYAuscultacion(soplos, auscultacion.join() === automatica ? null : auscultacion);
    // CRITERIOS §0.3: la última consulta completa lo que falte para clasificar.
    window.historialUltimaConsulta = examen;
  }

  if (anterior.medicacion) {
    LISTAS_MEDICACION.forEach((lista) => lista.replaceChildren(...anterior.medicacion
      .map(({ medicamento, dosis, frecuencia }) => crearFilaMedicamento({
        medicamento: medicamento || '', dosis: dosis || '', frecuencia: frecuencia || '', estado: 'continua',
      }))));
  }

  if (anterior.descripciones) cargarMorfologia(anterior.descripciones);

  if (anterior.datos_ecocardiografia) {
    const eco = filtrarIndicesPorEspecie(anterior.datos_ecocardiografia, especieActual());
    ecoLviddnPdf = eco.dvid_indexado ?? null;
    autollenarCamposEco(eco);
    recalcularIndicesEcoDesdeFormulario();
    camposEco().filter(campoEcoTieneValor).forEach((campo) => { campo.dataset.precargado = 'si'; });
    // Si AT:ET salía de AT y ET, sigue recalculándose con ellos.
    const atEt = document.getElementById('eco-at_et_pulmonar');
    if (atEt.value && num2(atEt.value) === r2(num2(eco.at_pulmonar) / num2(eco.et_pulmonar))) atEt.dataset.auto = '1';
  }

  // Solo las medias: los desvíos y textos del PDF viejo no se ven en el panel.
  if (presion) escribirCamposPresion({ pas: presion.pas_media, pam: presion.pam_media, pad: presion.pad_media });

  (anterior.datos_ekg || []).forEach(({ id, atencion_id, profesional_id, created_at, principal, ...datos }) => {
    agregarEstudioEKG(datos, { precargado: true });
    if (principal) estudiosEKG[estudiosEKG.length - 1].tarjeta.querySelector('.ekg-principal').checked = true;
  });

  recalcularClasificaciones();
}
window.precargarConsultaAnterior = precargarConsultaAnterior;
window.actualizarBotonesLimpiar();
