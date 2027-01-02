// Tests del módulo de presión arterial del panel (app.js Sección 8.ter).
// Corre con: node --test tests/presion.test.mjs
// Los datos son inventados; imitan la disposición de los PDF reales de InPulse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const app = leer('../interface/app.js');
const html = leer('../interface/index.html');
const entre = (desde, hasta) => {
  const i = app.indexOf(desde);
  const f = app.indexOf(hasta, i);
  assert.ok(i !== -1 && f > i, `${desde} en app.js`);
  return app.slice(i, f);
};
const funcion = (nombre) => entre(`function ${nombre}(`, '\n}\n') + '\n}\n';

// Panel mínimo: el código real de la sección con un DOM simulado.
const COLUMNAS = ['pas_media', 'pam_media', 'pad_media', 'pas_desvio', 'pam_desvio', 'pad_desvio', 'comentarios', 'conclusions'];
function panel({ especie = 'canino', nombre = 'ZULMITA', tutor = 'Ana Prueba' } = {}) {
  const nodos = new Map();
  const nodo = (id) => {
    if (!nodos.has(id)) {
      const eventos = {};
      nodos.set(id, {
        id, value: '', hidden: false, dataset: {}, placeholder: '', textContent: '', hijo: null,
        classList: { toggle() {} },
        addEventListener: (tipo, f, o) => {
          const una = async (e) => { eventos[tipo].splice(eventos[tipo].indexOf(una), 1); await f(e); };
          (eventos[tipo] ||= []).push(o?.once ? una : f);
        },
        appendChild() {},
        removeAttribute(a) { delete this[a]; },
        showModal() { this.abierto = true; },
        cerrar(valor) { this.abierto = false; if (valor !== undefined) this.returnValue = valor; return this.disparar('close'); },
        querySelector() { this.hijo ||= nodo(`${id} input`); return this.hijo; },
        disparar: async (tipo) => { for (const f of [...(eventos[tipo] || [])]) await f({ target: nodo(id) }); },
      });
    }
    return nodos.get(id);
  };
  nodo('paciente-especie').value = especie;
  nodo('paciente-nombre').value = nombre;
  nodo('tutor-nombre').value = tutor;
  const guardado = {};
  const localStorage = { getItem: (k) => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = v; } };
  const c = vm.createContext({ document: { getElementById: nodo, createElement: () => nodo(`creado-${nodos.size}`) }, localStorage, confirm: () => true, pdfjsLib: {}, console });
  c.window = c;
  vm.runInContext([
    entre('// >>> ESPECIE-PURO', '// <<< ESPECIE-PURO'),
    entre('// >>> PARSER-EKG-PURO', '// <<< PARSER-EKG-PURO'),
    funcion('normalizarTexto'), funcion('leerEntero'), funcion('compararPacientePdf'),
    "const SIN_NOMBRE_FILIACION = 'sin nombre'; const TRAZADO_MAX_MB = 12; const megasTrazado = (t) => t.reduce((n, x) => n + x.jpeg.length, 0) / 1048576; function leerTrazadosEKG() { return null; }",
    entre('const imagenAnexo =', '\n\n'),
    entre('const PERFILES_BASE', 'renderizarPerfiles(); // estado inicial'),
    entre('// >>> PRESION-PURO', '// ---------------------------------------------------------------------------\n// 9. Examen'),
    // Examen y conclusión del perfil: se prueban en el panel real.
    'function leerExamenPerfil() { return { examen: true }; } function aplicarExamenPerfil() {}',
    // Lo que depende de pdf.js se reemplaza: se prueba en Chrome con los PDF reales.
    'leerPaginasPdf = async (a) => a.paginas; dibujarBloquePresion = async (a) => { if (a.falla) throw new Error("x"); return { jpeg: a.jpeg || "SU1BR0VO", curva: true }; };',
  ].join('\n'), c);
  const campos = () => ['pas', 'pam', 'pad'].map((k) => nodo(`clinica-${k}`).value).join('/');
  return {
    c, nodo, campos,
    escribir: (pas, pam, pad) => Object.entries({ pas, pam, pad }).forEach(([k, v]) => { nodo(`clinica-${k}`).value = String(v); }),
    cargar: async (paginas, extra = {}) => { nodo('presion-pdf-input').files = [{ name: 'p.pdf', paginas, ...extra }]; await nodo('presion-pdf-input').disparar('change'); },
    fila: () => { const f = c.leerDatosPresion(); return f && { ...f }; },
  };
}

// Cada renglón: [y, x1, texto1, x2, texto2, ...] -> items de PDF.js.
const pagina = (...renglones) => renglones.flatMap(([y, ...celdas]) => {
  const items = [];
  for (let i = 0; i < celdas.length; i += 2) items.push({ str: celdas[i + 1], width: celdas[i + 1].length * 5, transform: [1, 0, 0, 1, celdas[i], y] });
  return items;
});
const viejo = ({ medias = ['214 ± 20 mmHg', '183 ± 33 mmHg', '167 ± 40 mmHg'], paciente = 'ZULMITA, F, Perro, Boxer', tutor = 'Ana Prueba', extra = [] } = {}) => [pagina(
  [747, 205, 'Informe de presión arterial'],
  [731, 175, 'Método de medida: Oscilometría de alta definición'],
  [704, 40, 'Identificación', 355, 'Ref: 2020_01_02__10_00', 490, '(2020-01-02)'],
  [688, 50, 'Paciente:', 96, paciente],
  [674, 50, 'Dueño:', 85, tutor],
  [661, 50, 'Medicamentos en uso:', 160, 'Pimobendan'],
  [631, 40, 'RESULTADOS'],
  [617, 78, 'Medición', 194, 'Presión sistólica', 330, 'Presión media', 453, 'Presión diastólica'],
  [604, 88, '12:17', 207, '197 mmHg', 338, '157 mmHg', 469, '137 mmHg'],
  [591, 88, '12:21', 207, '231 mmHg', 338, '209 mmHg', 469, '197 mmHg'],
  [565, 86, 'Media', 195, medias[0], 326, medias[1], 457, medias[2]],
  [373, 40, 'Comentarios'],
  [342, 40, 'Conclusiones'],
  [292, 195, 'Ana Firmante'],
  [30, 55, 'InPulse Animal Health', 459, 'Generado el 2/1/20'],
  ...extra,
)];
const nuevo = (curva) => [pagina(
  [780, 215, 'Informe de presión arterial'],
  [738, 43, 'Código de referencia:', 132, '2020_02_03__11_00', 299, 'Fecha: 3/2/20'],
  [727, 43, 'Paciente:', 83, 'PEPINOTE, Gato, 3 años y 2 meses, 3.7 kg'],
  [716, 43, 'Dueño:', 75, 'Ana Prueba'],
  [695, 43, 'Resultados'],
  [676, 87, 'Medición', 200, 'Presión sistólica', 331, 'Presión media', 452, 'Presión diastólica'],
  [665, 97, '17:20', 212, '105 mmHg', 342, '81 mmHg', 469, '69 mmHg'],
  [630, 93, 'Media', 204, '102 ± 4 mmHg', 334, '75 ± 5 mmHg', 462, '62 ± 6 mmHg'],
  ...(curva ? [[513, 48, 'Curva Oscilométrica'], [482, 65, '150', 100, '140'], [468, 249, 'Presión Arterial (mmHg)']] : []),
  [31, 254, 'Generado el 3/2/20 a las 11:10', 530, '1 / 1'],
)];
const { extraerDatosPresion, presionCaja, extraerDatosEKG } = panel().c;
const plano = (x) => JSON.parse(JSON.stringify(x));

test('lee medias, desvíos y paciente en el diseño viejo y en el nuevo, con y sin curva', () => {
  assert.deepEqual(plano(extraerDatosPresion(viejo())), {
    ok: true,
    datos: { pas_media: 214, pam_media: 183, pad_media: 167, pas_desvio: 20, pam_desvio: 33, pad_desvio: 40, comentarios: null, conclusions: null },
    paciente: { pdf_nombre: 'ZULMITA', pdf_especie: 'canino', pdf_tutor: 'Ana Prueba' },
  });
  for (const curva of [true, false]) {
    const r = plano(extraerDatosPresion(nuevo(curva)));
    assert.deepEqual(Object.values(r.datos), [102, 75, 62, 4, 5, 6, null, null]);
    assert.deepEqual(r.paciente, { pdf_nombre: 'PEPINOTE', pdf_especie: 'felino', pdf_tutor: 'Ana Prueba' });
  }
});

test('informe en portugués y una sola medición (sin ±)', () => {
  const pt = viejo({ medias: ['148 mmHg', '140 mmHg', '136 mmHg'] }).map((items) => items.map((i) => ({
    ...i,
    str: ({ 'Informe de presión arterial': 'Relatório de Pressão Arterial', Medición: 'Aferição', 'Presión sistólica': 'Pressão Sistólica', 'Presión media': 'Pressão Média', 'Presión diastólica': 'Pressão Diastólica', Media: 'Média', Comentarios: 'Comentários', Conclusiones: 'Conclusões', 'Dueño:': 'Tutor:' })[i.str] || i.str,
  })));
  const r = plano(extraerDatosPresion(pt));
  assert.deepEqual(Object.values(r.datos), [148, 140, 136, null, null, null, null, null]);
  assert.equal(r.paciente.pdf_tutor, 'Ana Prueba');
});

test('comentarios y conclusiones: al lado del título y abajo, sin la firma ni el pie', () => {
  const { datos } = extraerDatosPresion(viejo({ extra: [[373, 116, 'IRC'], [360, 116, 'en control'], [328, 40, 'Hipertensión']] }));
  assert.equal(datos.comentarios, 'IRC\nen control');
  assert.equal(datos.conclusions, 'Hipertensión');
});

test('no se leen fecha, Ref, método, medicamentos, generado el ni mediciones individuales', () => {
  const r = extraerDatosPresion(viejo());
  assert.deepEqual(Object.keys(r.datos), COLUMNAS);
  assert.doesNotMatch(JSON.stringify(r), /2025|13\/11|Oscilometr|Pimobendan|12:17|197|231/);
});

test('rechaza otros PDF, y un PDF de presión no entra como EKG', () => {
  assert.match(extraerDatosPresion([[]]).motivo, /imagen/);
  assert.match(extraerDatosPresion([pagina([743, 199, 'Informe de Electrocardiograma'])]).motivo, /No parece/);
  assert.match(extraerDatosPresion(viejo({ medias: ['214 ± 20 mmHg', '--', '167 mmHg'] })).motivo, /tres medias/);
  assert.equal(extraerDatosEKG(viejo()).ok, false);
  assert.equal(extraerDatosEKG(nuevo(true)).ok, false);
});

test('recorte del anexo: tabla y media; con curva llega hasta su pie', () => {
  const base = { x: 30, ancho: 535 };
  const imagen = [40, 401, 515, 145];
  const logo = [40, 762, 40, 40];
  assert.deepEqual(plano(presionCaja(viejo()[0], [logo], 595)), { ...base, y: 558, alto: 69, curva: false });
  assert.deepEqual(plano(presionCaja(viejo()[0], [logo, imagen], 595)), { ...base, y: 394, alto: 233, curva: true });
  assert.deepEqual(plano(presionCaja(nuevo(false)[0], [], 595)), { ...base, y: 623, alto: 63, curva: false });
  assert.deepEqual(plano(presionCaja(nuevo(true)[0], [], 595)), { ...base, y: 461, alto: 225, curva: true });
  assert.equal(presionCaja(pagina([700, 40, 'Otra cosa']), [], 595), null);
});

test('sugerencias por especie: se muestran, pero sin editar no se guarda nada', () => {
  const p = panel();
  const sugeridos = () => ['pas', 'pam', 'pad'].map((k) => p.nodo(`clinica-${k}`)).map((n) => `${n.placeholder}|${n.dataset.referencia}`);
  assert.deepEqual(sugeridos(), ['Ej: 145|145', 'Ej: 115|115', 'Ej: 95|95']);
  assert.equal(p.fila(), null);
  p.nodo('paciente-especie').value = 'felino';
  p.c.actualizarPresionFiliacion();
  assert.deepEqual(sugeridos(), ['Ej: 150|150', 'Ej: 135|135', 'Ej: 95|95']);
  p.nodo('paciente-especie').value = '';
  p.c.actualizarPresionFiliacion();
  assert.deepEqual(sugeridos(), ['|', '|', '|']);
  assert.equal(p.fila(), null);
});

test('carga manual: solo las medias, sin desvíos ni anexo', () => {
  const p = panel();
  p.escribir(150, '', 0);
  assert.deepEqual(p.fila(), { pas_media: 150, pam_media: null, pad_media: 0, pas_desvio: null, pam_desvio: null, pad_desvio: null, comentarios: null, conclusions: null });
  assert.equal(p.c.leerBloquesPresion(), null);
  assert.equal(p.c.pendientePresion(), null);
});

test('edición manual > PDF: se guarda lo editado, con el desvío y el anexo originales', async () => {
  const p = panel();
  await p.cargar(viejo());
  assert.equal(p.campos(), '214/183/167');
  const anexo = plano(p.c.leerBloquesPresion());
  assert.deepEqual(anexo, [{ tipo: 'presion', jpeg: 'SU1BR0VO' }]);
  p.escribir(200, 183, 167);
  assert.deepEqual(Object.values(p.fila()), [200, 183, 167, 20, 33, 40, null, null]);
  assert.deepEqual(plano(p.c.leerBloquesPresion()), anexo);
});

test('✕: quita todo lo del PDF, aun editado, y devuelve lo manual previo', async () => {
  const p = panel();
  p.escribir(140, '', '');
  await p.cargar(viejo());
  p.escribir(200, 190, 180);
  await p.nodo('presion-quitar').disparar('click');
  assert.equal(p.campos(), '140//');
  assert.deepEqual(Object.values(p.fila()), [140, null, null, null, null, null, null, null]);
  assert.equal(p.c.leerBloquesPresion(), null);
  assert.equal(p.nodo('presion-quitar').hidden, true);
  assert.equal(html.match(/id="presion-quitar"/g).length, 1);
});

test('un segundo PDF reemplaza al primero: una sola fila y un solo anexo', async () => {
  const p = panel();
  p.escribir(140, 100, 80);
  await p.cargar(viejo());
  p.escribir(1, 2, 3);
  await p.cargar(viejo({ medias: ['120 ± 1 mmHg', '100 ± 2 mmHg', '90 ± 3 mmHg'] }), { jpeg: 'Tw==' });
  assert.deepEqual(Object.values(p.fila()), [120, 100, 90, 1, 2, 3, null, null]);
  assert.deepEqual(plano(p.c.leerBloquesPresion()), [{ tipo: 'presion', jpeg: 'Tw==' }]);
  await p.nodo('presion-quitar').disparar('click');
  assert.equal(p.campos(), '140/100/80');
});

test('un PDF que no sirve no cambia nada; si falla el anexo, las medias quedan', async () => {
  const p = panel();
  p.escribir(140, 100, 80);
  await p.cargar([pagina([700, 40, 'Factura'])]);
  assert.equal(p.campos(), '140/100/80');
  assert.equal(p.c.hayPresionPdf(), false);
  await p.cargar(viejo(), { falla: true });
  assert.equal(p.fila().pas_media, 214);
  assert.equal(p.c.leerBloquesPresion(), null);
  assert.match(p.nodo('presion-anexo-estado').textContent, /sin el anexo/);
});

const CASOS = [[{ nombre: 'FIRULETE' }, /No coincide el nombre/], [{ especie: 'felino' }, /No coincide la especie/], [{ tutor: 'Otra Persona' }, /No coincide el tutor/], [{ nombre: '' }, /Falta el nombre/]];

test('no coincidencia: el aviso siempre se ve, no bloquea y el anexo sigue incluido', async () => {
  for (const [filiacion, texto] of CASOS) {
    const p = panel(filiacion);
    await p.cargar(viejo());
    assert.match(p.nodo('presion-aviso-paciente').textContent, texto);
    assert.equal(p.nodo('presion-aviso-paciente').hidden, false);
    assert.equal(p.c.pendientePresion(), null);
    assert.equal(p.c.leerBloquesPresion().length, 1);
  }
  const bien = panel();
  await bien.cargar(viejo());
  assert.equal(bien.nodo('presion-aviso-paciente').hidden, true);
  // El aviso aparece si la filiación cambia después de cargar el PDF.
  bien.nodo('paciente-nombre').value = 'TOMATITO';
  await bien.nodo('paciente-nombre').disparar('change');
  assert.equal(bien.nodo('presion-aviso-paciente').hidden, false);
});

// El botón "Enviar" real, con el resto del formulario simulado.
function conEnvio(p) {
  const envios = [];
  Object.assign(p.c, { envios, fetch: async (_, { body }) => { envios.push(JSON.parse(body)); return { ok: true, json: async () => ({}) }; } });
  vm.runInContext(`(() => {
    const btnSubmitFormulario = document.getElementById('btn'); const avisoFormulario = document.getElementById('aviso-formulario');
    const leerDiagnostico = () => 'x', pendienteEKG = () => null, pendienteEco = () => null, confirmarConservada = async () => true, confirmarEco = async () => true, revisarEmailTutor = () => {}, EMAIL_VALIDO = /@/;
    const mostrarAviso = (m) => { avisoFormulario.textContent = m; }, mostrarBorradorMedico = () => {}, destinoBookmarklet = () => null;
    const WEBHOOK_URL_N8N = 'x'; window.profesionalActual = { profesional_id: 'p' };
    const consolidarPayloadFinal = () => ({ datos_presion: leerDatosPresion(), bloques_presion: leerBloquesPresion() });
    ${entre('if (btnSubmitFormulario) {', '\n}\n')}\n}
  })()`, p.c);
  const esperar = () => new Promise((r) => { setTimeout(r, 0); });
  return { envios, tocar: async () => { p.nodo('btn').disparar('click'); await esperar(); }, responder: async (v) => { p.nodo('presion-dialogo').cerrar(v); await esperar(); } };
}

test('enviar con no coincidencia: pregunta "¿Estás seguro?"; cancelar no envía, confirmar envía todo', async () => {
  for (const [filiacion, texto] of CASOS) {
    const p = panel(filiacion);
    const { envios, tocar, responder } = conEnvio(p);
    await p.cargar(viejo());
    p.escribir(200, 183, 167);
    // Cancelar con el botón y con Escape (que no cambia returnValue).
    for (const respuesta of ['cancelar', undefined]) {
      await tocar();
      assert.equal(p.nodo('presion-dialogo').abierto, true);
      assert.match(p.nodo('presion-dialogo-texto').textContent, texto);
      assert.equal(envios.length, 0);
      await responder(respuesta);
      assert.equal(envios.length, 0);
      assert.equal(p.campos(), '200/183/167');
      assert.equal(p.c.hayPresionPdf(), true);
      assert.ok(!p.nodo('btn').disabled);
    }
    await tocar();
    await responder('enviar');
    assert.equal(envios.length, 1);
    assert.equal(envios[0].bloques_presion.length, 1);
    // El aviso no viaja: n8n no tiene de dónde ponerlo en el informe.
    assert.deepEqual(Object.keys(envios[0].datos_presion), COLUMNAS);
    assert.doesNotMatch(JSON.stringify(envios), /coincide|ZULMITA|Ana Prueba/);
  }
  assert.match(html, /<dialog id="presion-dialogo"[\s\S]*¿Estás seguro\?[\s\S]*value="cancelar"[\s\S]*value="enviar"/);
});

test('enviar sin no coincidencia, o sin PDF: no pregunta', async () => {
  for (const conPdf of [true, false]) {
    const p = panel(conPdf ? {} : { nombre: '' });
    const { envios, tocar } = conEnvio(p);
    if (conPdf) await p.cargar(viejo());
    await tocar();
    assert.ok(!p.nodo('presion-dialogo').abierto);
    assert.equal(envios.length, 1);
  }
});

test('camino único: examen_clinico ya no lleva PAS/PAM/PAD', () => {
  assert.doesNotMatch(funcion('leerExamenClinico'), /\bpa[smd]\b/);
  assert.match(funcion('consolidarPayloadFinal'), /datos_presion: leerDatosPresion\(\)[\s\S]*bloques_presion: leerBloquesPresion\(\)/);
});

const sugeridas = (p) => ['pas', 'pam', 'pad'].map((k) => p.nodo(`clinica-${k}`).placeholder.replace('Ej: ', '')).join('/');

test('perfil clínico: su presión es sugerencia; sin editarla no se guarda', async () => {
  const p = panel();
  p.c.seleccionarPerfil('can_sano');
  assert.equal(p.campos(), '//');
  assert.equal(sugeridas(p), '120/115/95');
  assert.equal(p.nodo('clinica-pas').dataset.referencia, 120);
  assert.equal(p.fila(), null);
  assert.equal(String(p.nodo('clinica-fc').value), '100'); // FC y FR no cambian
  // Editada pasa a ser un valor real, y otro perfil no la pisa.
  p.nodo('clinica-pas').value = '133';
  p.c.seleccionarPerfil('can_b2');
  assert.equal(p.fila().pas_media, 133);
  assert.equal(p.fila().pam_media, null);
  // Sin perfil, o al cambiar la especie, vuelve la sugerencia de la especie.
  p.nodo('select-perfiles-completos').value = '';
  await p.nodo('select-perfiles-completos').disparar('change');
  assert.equal(sugeridas(p), '145/115/95');
  p.c.seleccionarPerfil('can_sano');
  p.nodo('paciente-especie').value = 'felino';
  await p.nodo('paciente-especie').disparar('change');
  assert.equal(sugeridas(p), '150/135/95');
});

test('cambio de especie: borra la presión manual; la de un PDF queda, sin lo escrito antes', async () => {
  const p = panel();
  p.escribir(133, 110, 90);
  p.c.reiniciarPresionManual();
  assert.equal(p.campos(), '//');
  assert.equal(p.fila(), null);
  p.escribir(133, 110, 90);
  await p.cargar(viejo());
  p.nodo('clinica-pas').value = '200';
  p.c.reiniciarPresionManual();
  assert.equal(p.campos(), '200/183/167');
  p.c.quitarPresionPdf();
  assert.equal(p.campos(), '//');
});

test('guardar perfil: la presión del paciente no entra; queda la sugerencia que tenía', async () => {
  const p = panel();
  p.c.seleccionarPerfil('can_sano');
  p.nodo('clinica-pam').value = '99';
  await p.nodo('btn-guardar-perfil').disparar('click');
  // Atención nueva: sigue la PAS sugerida (120) y la PAM escrita no se guardó.
  p.nodo('clinica-pam').value = '';
  p.c.seleccionarPerfil('can_sano');
  assert.equal(sugeridas(p), '120/115/95');
  assert.equal(p.fila(), null);
});

test('perfil con PDF cargado: no cambia lo medido; la ✕ deja la sugerencia del perfil', async () => {
  const p = panel();
  await p.cargar(viejo());
  p.c.seleccionarPerfil('can_sano');
  assert.equal(p.campos(), '214/183/167');
  await p.nodo('presion-quitar').disparar('click');
  assert.equal(p.campos(), '//');
  assert.equal(sugeridas(p), '120/115/95');
  assert.equal(p.fila(), null);
});
