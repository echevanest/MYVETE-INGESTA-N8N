# 🗺️ ESTADO DEL PROYECTO: INTERFAZ LOCAL & n8n

> Los datos de pacientes, tutores y profesionales y los mails de este archivo son inventados (el repo es público). Los destinatarios reales de las alertas están en n8n: no copiar los `@example.com` al workflow.

*   **Última actualización:** 2026-10-04 — ver Sección S (Sub-fase 8.7k: constantes primero, anamnesis sin diagnóstico, FR "Eupneico", clasificación sin leyenda). Texto anterior de esta línea: 2026-10-02 — ver Sección Q (Sub-fase 8.7h: rebote a 2 minutos + validación del e-mail), Sección P (Sub-fase 8.7g: alerta de fallo de mail + loop de rebote) y Sección O (Sub-fase 8.7f: correcciones posteriores al E2E). Texto anterior de esta línea: 2026-10-01 — ver Sección N (Sub-fase 8.7d: correcciones previas al E2E). Texto anterior a ese: 2026-09-23 — ver Sección L (Sprint 8.0: examen clínico en Supabase + SPA + n8n + informe) y Sección K (Sprint 7: Identificación de Profesional, cerrado). **Nota sobre A-E:** esas secciones son históricas (julio-agosto 2026) y no se re-auditaron. La B ("Consulta de Hoy") quedó reemplazada por el bloque "Consulta y examen clínico" (Sección L), y la C/D describen el workflow CORE, hoy backup inactivo (ver `n8n/README.md` → "Estado actual"). Texto anterior de esta línea: 2026-09-12 — ver Sección J.3 (corrección de topología de workflows + Fix 1: migración de credencial Drive ARES→infoacivet en 7 nodos, **completo y verificado contra la API viva de n8n**). Sección J.2 (2026-09-10): Sprint 6 v2 (persistencia del PDF en Drive + índice en Sheets + alerta de fallo). Sección J (2026-09-09): primera versión del Sprint 6 (PDF + mail), también en STAGING. 2026-09-08: Sección I (integración de datos ecocardiográficos SPA → n8n → Supabase). Secciones F-G del 2026-09-03. El resto del documento (Secciones A-E, pendientes) no se tocó desde 2026-08-25 y quedó desactualizado respecto a commits posteriores sobre el bookmarklet — no auditados.
*   **Versión de la Arquitectura:** V5.0 — COMPLETADA Y VALIDADA E2E (Streaming de Dictado Interino + Conexión End-to-End n8n Cloud Validada + Nodo IA en producción + Fix de renderizado de `borrador_medico` + Bookmarklet de Filiación: extracción de mascota **y** de tutor validadas E2E contra MyVete real — cobertura de filiación 100%)
*   **Control de versión:** Repositorio Git local inicializado (branch `master`). Commit `8634294` (V4.9 consolidado); extracción de tutor (V5.0), validada E2E, en curso de commit.
*   **Nota sobre "ARCHIVO MAESTRO v5.2":** referenciado en conversación externa (Gemini/Arquitectura) como fuente de un DDL de Supabase — no se encontró ningún archivo con ese nombre en este repo ni en el Google Drive conectado al momento de escribir la Sección F. Si existe, no está compartido con esta sesión.

---

## 🟢 1. COMPONENTES COMPLETADOS (100% Funcionales y Validados)

### A. Sección: Filiación (Tutor y Mascota)
*   **Estructura y Seguridad:** Edición directa de los campos, sin botón "Editar" (8.7e, 2026-10-01; antes: bloqueada en modo lectura con botón de edición manual). `filiacion.editado` pasa a `true` cuando se cambia de verdad algún campo. Normalización de especie y sanitización de formato decimal (ES/AR) operativas.
*   **Comportamiento Standalone:** Validado. Si opera en modo independiente (sin inyección del Bookmarklet de MyVete), los *placeholders* visuales se respetan y no se envían como datos reales, registrando cadenas vacías (`""`) y valores `null` en el JSON sin romper el contrato de datos.

### B. Sección: Consulta de Hoy & Dictado por Voz Interino (29/07/2026)
*   **Buffer Dual de Transcripción (Sección 7 de `app.js`):** Implementada la captura de resultados interinos (`interimResults: true`). 
    *   Los fragmentos confirmados (`isFinal`) se consolidan de forma permanente en `textoBase`.
    *   Los fragmentos interinos se sobrescriben dinámicamente en vivo al final del `<textarea>`, permitiendo al profesional ver la transcripción palabra por palabra mientras habla.
    *   Al detener el reconocimiento (`end`), cualquier residuo no confirmado se descarta limpiamente, garantizando que no se arrastre texto duplicado ni incompleturas.
*   **Feedback Visual Dynamic (`styles.css`):** Incorporadas las clases `.campo-dictado-activo` (borde rojo tenue mientras el micrófono escucha) y `.campo-dictado-interino` (borde pulsante durante la captura de frases sin confirmar).

### C. Consolidación de Payload y Conectividad HTTP End-to-End (29/07/2026)
*   **Tubería Integrada:** Se realizó la prueba de transmisión completa desde la SPA local (`http://localhost:8080/interface/index.html`) hacia n8n Cloud.
*   **Validación de Ejecución (#2346):**
    *   **Estado:** `Succeeded in 60ms` en modo de producción (`executionMode: "production"`).
    *   **URL Objetivo:** `https://echevanest.app.n8n.cloud/webhook/ingesta-filiacion-v4`
    *   **Integridad de Datos:** Anamnesis y diagnóstico dictados por voz fueron compilados por `consolidarPayloadFinal()` y entregados con 100% de fidelidad, sin interferencia de datos interinos ni ruidos de transmisión.
    *   **Respuesta del Servidor:** HTTP 200 OK en 11 ms devuelto por el nodo `Respond to Webhook`.

---

### D. Integración de IA / LLM en Workflow n8n (31/07/2026)
*   **Nodo `IA - Estructurar Anamnesis`** (`@n8n/n8n-nodes-langchain.openAi`, modelo `gpt-4.1-mini`) intercalado entre `Webhook` y `Respond to Webhook` en producción. Retry on Fail activo (3 intentos, 5 s de espera). Extrae de la anamnesis dictada un borrador estructurado (`fc`, `fr`, `pas`, `pam`, `pad`, `mucosas`, `sintomas_detectados`, `cumplimiento_tratamiento`, `diagnostico_sugerido`, `indicaciones_sugeridas`, `resumen_anamnesis`) sin inventar datos. Detalle completo en `n8n/README.md`.
*   **Respuesta del Webhook:** ahora incluye la clave `borrador_medico` (objeto JSON con el schema de arriba, no un string), además de `status`, `message` y `timestamp`. Confirmado con sanity check por backend el 24/08/2026 (POST sintético directo al webhook vía curl, HTTP 200 en ~8.6 s, extracción correcta de métricas y sin datos inventados en campos no mencionados).
*   **SPA (`app.js` / `index.html`):** el handler de envío ahora lee `data.borrador_medico` de la respuesta y lo muestra editable en la sección `#bloque-resumen` (antes oculta y sin usar, con un `<textarea id="resumen-clinico-texto">` nuevo). Se corrigió un bug en `mostrarBorradorMedico()`: el código original esperaba `borrador_medico` como string JSON y hacía `JSON.parse()`, pero el sanity check reveló que n8n lo entrega como objeto — sin el fix se habría renderizado el literal `[object Object]`.
*   **Nota de alcance:** lo validado end-to-end hasta ahora es la ruta backend (curl → n8n → respuesta). La prueba manual de dictado por voz en el navegador (`http://localhost:8080/interface/index.html`, confirmar apertura visual de `#bloque-resumen` y contenido de `#resumen-clinico-texto`) quedó en manos del usuario y su resultado no llegó a reportarse en esta sesión — pendiente de confirmar en la próxima.

---

### E. Bookmarklet de Filiación (`bookmarklet/launcher.js`) — Mascota Y Tutor validados E2E (V5.0, 25/08/2026)
*   **Estado mascota:** Extracción de mascota (`nombre`/`especie`/`raza`) **validada visualmente contra el DOM real de MyVete**, con handshake y `postMessage` hacia la SPA local 100% funcionando.
*   **Bug encontrado y corregido (paciente "Mascota Prueba"):** el `.find()` original sobre `querySelectorAll('div')` tomaba el primer `div` con una coma en su `innerText`, recorriendo en orden de documento. Un `div` contenedor ubicado antes del bloque de perfil (que también envuelve los datos de contacto del tutor) concatena todo su texto interno y ganaba la búsqueda por tener una coma "de casualidad" — resultado observado: `raza` = `"Tutora Prueba0000000000tutora.prueba@example.comMascota Prueba17 años y 8 mes"`.
*   **Fix aplicado (doble blindaje):** (1) se descartan los `div` que tengan `div` anidados, quedándose solo con nodos hoja; (2) se exige que el primer segmento tras el `split(',')` coincida con una especie conocida (`canino`, `felino`, `equino`, `ave`, `aviar`, `exotico`). Confirmado sin contaminación en "Mascota Prueba" (post-fix) y en "Mascota Prueba 2" (Canino/Caniche).
*   **Selectores confirmados — mascota:** vía `.patient-info h1`; especie/raza vía el `div` hoja interno cuyo texto combina "Especie, Raza, Color" separado por comas (el color se descarta, no forma parte del contrato de datos).
*   **Estado tutor:** implementadas `encontrarSeccionDatosCliente()`, `extraerValorPorEtiqueta()` y `rasparTutor()` en `launcher.js`, con el mismo blindaje anti-contaminación que mascota (nodos hoja únicamente + búsqueda acotada a la sección "Datos del Cliente", nunca a `document` completo, para no confundir el "Nombre:" del tutor con el de la mascota). **Validado E2E en consola contra la ficha de un paciente** (acá con datos inventados: "Apellido Prueba, Paciente"): `nombre: "APELLIDO PRUEBA, PACIENTE"`, `telefono: "000-000-0000"` (regex OK), `email: "paciente.prueba@example.com"` (regex OK).
*   **Bug encontrado y corregido en la primera corrida E2E de tutor:** la primera versión de `encontrarSeccionDatosCliente()` restringía la búsqueda del encabezado a etiquetas de título estándar (`h1..h5`, `legend`, `.panel-heading`, etc.), pero en el DOM real de MyVete el texto "Datos del Cliente" vive en un `SPAN` sin clase de título — resultado: `Sección 'Datos del Cliente' encontrada: false`. Fix: se desacopló la búsqueda del tipo de etiqueta HTML, escaneando todos los elementos del `body` por `innerText` normalizado exacto y, ante varios candidatos, priorizando el más específico (menos elementos descendientes) — mismo criterio anti-contaminación ya usado para mascota.
*   **Selectores confirmados — tutor:** encabezado = cualquier elemento (no atado a tag de título) cuyo `innerText` normalizado sea exacto `"datos del cliente"`; contenedor = se sube desde ese encabezado hasta el primer ancestro cuyo `innerText` incluya tanto "Teléfono celular" como "Email personal"; `nombre`/`telefono`/`email` vía el `DIV.col-sm-8.col-xs-12` hoja posterior (en orden de documento) al `DIV` hoja con el texto de etiqueta ("Nombre:", "Teléfono celular:", "Email personal:"). Validación de forma antes de aceptar el valor: teléfono con `/^[+\d][\d\s\-()]{5,}$/`, email con `/\S+@\S+\.\S+/`; si la sección no se detecta o el valor no matchea el regex, el campo cae a `null` (fallback de seguridad, nunca rompe el flujo).
*   **Contrato `postMessage` oficial (bookmarklet → SPA), calzado con el listener ya existente en `interface/app.js` Sección 2:**
    ```json
    {
      "type": "MYVETE_FILIACION",
      "payload": {
        "tutor": { "nombre": "string|null", "telefono": "string|null", "email": "string|null" },
        "mascota": { "nombre": "string|null", "especie": "string|null", "raza": "string|null", "pesoActual": "number|null" }
      }
    }
    ```
    Nota: esta forma (payload con `tutor`/`mascota` a nivel raíz) es la que efectivamente consume `app.js` hoy — distinta de la envoltura `meta`/`tutor`/`mascota` propuesta originalmente en `CONTRATO-DE-DATOS-V2.7.md` Sección 1.2, que queda como diseño no implementado.
*   **`window.open()` síncrono:** se dispara en el mismo hilo del clic (sin pasos async antes), respetando la mitigación de bloqueo de pop-ups de la Sección 4.1 del informe de arquitectura.
*   **Reintentos en vez de handshake:** como `app.js` todavía no emite señal de "ventana lista" (handshake de la Sección 0.1 del Contrato de Datos V2.7, ver pendiente #5 abajo), el mensaje se reenvía cada 400ms durante 5 intentos (~2s) en lugar de un único `postMessage` a ciegas. Es seguro porque `app.js` solo asigna valores a campos (idempotente).

---

### F. Supabase — verificación de schema y reactivación del proyecto (2026-09-03)

*   **Proyecto:** `myvete-cardiologia` (`tuedigqvvkvgongpcnjx`, región `sa-east-1`) — estaba `INACTIVE` (pausado por inactividad, plan free); reactivado con `restore_project` en esta sesión.
*   **Corrección de un diagnóstico previo en esta misma sesión:** inmediatamente después del restore, una consulta a `information_schema.tables` devolvió el schema `public` vacío — esto era una lectura obsoleta contra una réplica que todavía no había terminado de sincronizar tras el restore, no el estado real. Un intento posterior de `CREATE TABLE tutores` falló con `"relation tutores already exists"`, lo cual reveló el error. **No se perdió ni se sobrescribió nada** — la migración fallida no llegó a ejecutar ninguna sentencia después de la primera.
*   **Estado real del schema (confirmado por introspección de `information_schema`, `pg_constraint`, `pg_indexes`, `pg_policies`):** las tablas `tutores`, `mascotas` y `atenciones_cardiologia` **ya existían**, creadas por 6 migraciones nativas de Supabase entre el 25/08 y el 01/09/2026 (`list_migrations`), no documentadas hasta ahora en ningún archivo de este repo. Detalle completo, columna por columna, en `supabase/schema.sql` (nuevo).
*   **`id_myvete` en `tutores`: SÍ existe y SÍ tiene índice UNIQUE** (migración `add_id_myvete_to_tutores`, 2026-09-01) — contrario a lo que se asumió al abrir esta conversación. El nodo `Upsert Tutor` de n8n todavía no lo usa (sigue en `on_conflict=email` y no incluye `id_myvete` en el body enviado).
*   **Hallazgo crítico — RLS sin políticas:** las 3 tablas tienen Row Level Security habilitado (migración `activar_rls`, 25/08) pero **cero políticas** (`pg_policies` vacío). Con RLS ON y sin políticas, Postgres deniega todo acceso por defecto, incluido el rol `anon` que usan los nodos de n8n vía la apikey publicable de Supabase. Consistente con que las 3 tablas tengan **0 filas** hoy. Sin resolver una política (o decidir otro mecanismo de acceso), ningún Upsert/Insert del workflow puede funcionar aunque el resto esté bien.
*   **Hallazgo — discrepancia de versión en el dump de n8n:** `workflow_backup_updated.json` (local, gitignoreado) trae dos definiciones distintas del mismo workflow: el bloque top-level `nodes`/`connections` incluye los 3 nodos Supabase, pero el bloque `activeVersion` embebido (que representaría la versión publicada) **no los tiene** — solo `Webhook → IA → Respond to Webhook`. No se pudo confirmar cuál de los dos corre hoy en producción sin acceso a la API de n8n o a un log de ejecución reciente. Ver `n8n/README.md` sección "Nodos Supabase".
*   **Archivos nuevos en el repo:** `supabase/schema.sql` (schema real introspectado), `n8n/workflow_v5_supabase.sanitized.json` (copia sanitizada — apikey redactada — del dump con los 3 nodos Supabase, antes solo local).
*   **No se crearon tablas ni se agregaron políticas RLS en esta sesión** más allá de lo documentado — la política de acceso es una decisión de seguridad pendiente de confirmar con el equipo.

### G. Ejecución de los pendientes de la Sección F (2026-09-03, misma sesión)

Con `.secrets/n8n_api_key.txt` y `.secrets/supabase service role key.txt` (compartidas explícitamente por el usuario en esta conversación) se pudo llamar directo a la API REST de n8n (`echevanest.app.n8n.cloud/api/v1`), algo que no estaba disponible al escribir la Sección F.

*   **Corrección sobre la Sección F:** al releer el workflow por API (no el dump local desactualizado), el bloque `activeVersion` y el top-level `nodes` **coinciden** — ambos ya tenían los 3 nodos Supabase (`versionCounter: 9` al momento de leer, actualizado 2026-09-01T14:46). La "discrepancia" reportada antes era del dump local viejo, no del estado real. Confirmado también que el pipeline ya recibía y descartaba tráfico real (no una falla silenciosa de "nunca se activó").
*   **RLS resuelto — no con una política abierta a `anon`, sino con `service_role`:** se creó una credencial `httpHeaderAuth` nueva en n8n (`Supabase myvete-cardiologia (service_role, apikey header)`, id `EPCExaKpytpqeH99`) con la apikey secreta en el header `apikey`, y se repuntaron los 3 nodos HTTP Request (`Upsert Tutor`, `Upsert Mascota`, `Insert Atención Cardiología`) a esa credencial vía `PUT /api/v1/workflows/5gGWXOjY2BBOAfuw`. RLS sigue habilitado en las 3 tablas **sin ninguna política para `anon`** — que es el estado correcto: la apikey publicable (no secreta por diseño) sigue sin poder leer/escribir nada. La credencial vieja (`oE2InT94nrwQQmcX`, apikey publicable) quedó sin usar, no se borró.
*   **`Upsert Tutor` corregido:** `on_conflict` ahora es condicional por expresión n8n (`id_myvete` si el payload lo trae, si no `email`), y el `jsonBody` ya incluye `id_myvete`.
*   **`Insert Atención Cardiología` corregido:** `jsonBody` ahora incluye `anamnesis_raw`, `diagnostico_raw`, `indicaciones_raw` desde `body.consulta.*` (columnas agregadas a `atenciones_cardiologia` por migración `add_raw_dictation_columns_atenciones_cardiologia`).
*   **Prueba E2E — POST sintético al webhook de producción** (no bookmarklet real, ver pendiente abajo): `200 OK`, `borrador_medico` correcto. Verificado en Supabase: 1 fila en `tutores` (conciliada por `id_myvete`), 1 fila en `mascotas` (FK a tutor correcto), 1 fila en `atenciones_cardiologia` con `metricas`/`informe_borrador`/`anamnesis_raw`/`diagnostico_raw`/`indicaciones_raw` todos poblados. Datos de prueba (`id_myvete: TEST-QA-CODE-0001`) borrados después de verificar.
*   **Corrección adicional sobre la Sección F:** el conteo "0 filas" reportado ahí también era una lectura obsoleta post-restore. Al consultar las tablas después de esta prueba, apareció una fila preexistente del 26/08 (tutor "Test Diagnostico 3" / mascota "Firulais Test 3", no creada en esta sesión) — se dejó intacta, no es de esta sesión limpiarla.
*   **No se hizo:** prueba con el bookmarklet real contra MyVete (sin acceso a una sesión logueada en `app.myvete.com` desde esta sesión) — sigue pendiente que alguien la corra en navegador.

### H. `src/app.js` movido a `experiments/widget-inyectado/` (2026-09-04)

Apareció sin comitear en el repo (visto por primera vez en la Sección F). Era un prototipo de estrategia de distribución alternativa — widget standalone inyectado directo en la página de MyVete (bucket público de Supabase Storage + `<script>` tag), en vez del bookmarklet+popup actual — creado el 27/08 y nunca actualizado desde entonces. Quedó desactualizado frente a la interfaz oficial: sin `id_myvete` en el payload, sin `consulta.diagnostico`/`consulta.indicaciones`, con scraping genérico nunca validado contra el DOM real de MyVete. No se descartó — se movió a `experiments/widget-inyectado/app.js` con un `README.md` que documenta propósito, estado y por qué no se adoptó, por si se retoma como decisión de arquitectura más adelante. `src/` queda eliminado del repo.

### I. Datos Ecocardiográficos — SPA → n8n → Supabase (2026-09-08)

Arquitectura elegida: **Combined Payload** (el bloque eco viaja dentro del payload principal; n8n resuelve `atencion_id` internamente). Se descartó el webhook aparte porque el SPA no tiene forma de conocer el `atencion_id` — el webhook actual responde en rama paralela y nunca devuelve el id de la atención.

*   **Tabla `datos_ecocardiografia`:** ya existía (creada fuera de las migraciones nativas, sin registro en `supabase_migrations`). ~72 columnas de datos, PK = `atencion_id` (sin columna `id` propia), FK a `atenciones_cardiologia(id)` ON DELETE CASCADE, RLS ON / 0 políticas (service_role bypassa, igual que las otras 3). Documentada ahora en `supabase/schema.sql`.
*   **SPA (`interface/index.html` + `app.js` + `assets/styles.css`):** el "MÓDULO DE PRUEBA" sin comitear se reemplazó por la Sección 8 de `app.js` + el bloque `<details id="bloque-ecocardiografia">`. Flujo: cargar PDF → "Extraer datos del PDF" (PDF.js + heurística de regex) autollena los campos `#eco-<columna>` → campos quedan `disabled` → "Editar campos" los habilita (8.7e: el botón "Editar campos" se quitó; quedó "Mostrar campos vacíos") → "Enviar" arma `payload.datos_ecocardiografia` con las 72 columnas (null las vacías / sin UI, o `null` el bloque entero si no se cargó nada).
*   **Unificación del bloque de estudios (2026-09-08, mismo día):** se **eliminó** el `<details id="bloque-metrico">` ("Apéndice Métrico") y todo se movió a `#bloque-ecocardiografia`, ahora titulado "Estudios complementarios (Ecocardiograma / Electro)". `MAPEO_METRICAS` / `leerBloqueMetrico` borrados de `app.js` (Sección 4 quedó libre); `payload.bloque_metrico` ya no se emite (n8n nunca lo consumió — `metricas` se arma con la salida de la IA). Campos eco que faltaban se agregaron a `#bloque-ecocardiografia`: `eco-ai_ao_area`, `eco-dvid_indexado` (LVIDDn), `eco-volumen_ai_indexado` (LAVI) — el resto (dvid, dvs, sivd, ppvid, FS, FE Teichholz/Simpson, vel E, AI/Ao) ya estaba. Los 4 campos de electrocardiograma (`eco-ekg_fc`/`ekg_ritmo`/`ekg_eje`/`ekg_p_ms`) viven en el mismo bloque visual pero **no** tienen columna en `datos_ecocardiografia`: `leerBloqueEKG()` los manda en `payload.bloque_ekg`, que n8n ignora por ahora (igual que hacía con `bloque_metrico`). **Sin cambios en n8n en esta pasada.**
*   **n8n (`5gGWXOjY2BBOAfuw`, versionCounter 10 → 11, sigue `active`):** 2 nodos nuevos al final de la cadena Supabase — `IF - ¿Trae Ecocardiografía?` (chequea `Boolean(body.datos_ecocardiografia)`) → rama true → `Insert Datos Ecocardiografía` (`POST .../datos_ecocardiografia?on_conflict=atencion_id`, upsert, `onError: continueRegularOutput`, credencial service_role `EPCExaKpytpqeH99`). `atencion_id` sale de `$('Insert Atención Cardiología').item.json.id`. Respaldo en `n8n/workflow_v5_supabase.sanitized.json`.
*   **Prueba E2E sintética (2026-09-08):** POST al webhook de producción con `datos_ecocardiografia` poblado (`id_myvete: TEST-QA-ECO-0908`) → `200 OK` → fila en `datos_ecocardiografia` con `atencion_id` correcto y valores correctos. UPSERT verificado aparte. Datos de prueba borrados (delete del tutor → cascada; base vuelta a su estado previo: 1 atención preexistente, 0 filas eco).
*   **Índices calculados + regex ECG (2026-09-08, mismo día):** `calcularIndicesEco(datos, peso)` en `app.js` deriva 3 columnas desde `#paciente-peso`:
    *   `dvid_indexado = dvid / peso^0.294` (Cornell, LVIDDn; `dvid` en cm);
    *   `volumen_ai_indexado = volumen_ai_simp_simpson / peso` (LAVI en mL/kg — se confirmó mL/kg, NO /BSA, para respetar la etiqueta histórica del campo);
    *   `masa_vi_indexada = masa_vi / BSA` (g/m²), `BSA = 0.1017·peso^0.6667` (Meeh-Rubner).
    Se recalculan tras `autollenarCamposEco()` y en el evento `input` de `#paciente-peso`. Si falta el crudo, ese índice no se toca (no pisa carga manual); si el peso es ≤0 o no numérico, no se calcula ninguno. Campo nuevo en la UI: `#eco-masa_vi_indexada`. Los 3 índices siguen teniendo también su regex de PDF como respaldo cuando no hay peso.
    `MAPEO_EXTRACCION_PDF` ajustado para el formato real del PDF de ECG: `ekg_fc` ("FC promedio : 138bpm" — exige `bpm` pegado para no confundir con la FC de constantes), `ekg_eje` ("Eje QRS : 63°" — exige `°`), `ekg_ritmo` (texto, "Ritmo: …", corta en el salto de columna), `ekg_p_ms` ("Duración de P : 42 ms"). Nuevo soporte de campos de texto en `ecoExtraerPorRegex` (`tipo: 'texto'`).
*   **Pendiente:** corrida real desde el SPA en navegador (subir un PDF real de ecocardiografía, revisar el autollenado y los índices, enviar) — los regex de `MAPEO_EXTRACCION_PDF` se probaron con harness node contra strings sintéticos (incluido el formato de ECG informado), no contra el texto real de un PDF. La convención de unidades (lineales cm / fracciones % / velocidades m/s) es una decisión de esta sesión, no un dato del schema.

---

### J. Sprint 6 — Informe PDF + envío por mail al tutor (2026-09-09) — EN STAGING, SIN VALIDAR

Objetivo del sprint: al enviar el formulario, n8n genera un informe PDF de la consulta y lo manda por mail al tutor. **Nada de esto está en producción todavía** — se armó y quedó en un workflow COPIA para revisión de DeepSy antes de tocar `5gGWXOjY2BBOAfuw`.

**Estado del proyecto confirmado al abrir el sprint (verificado 2026-09-09 contra la API de n8n, no contra dumps):**

*   **Workflow de producción `5gGWXOjY2BBOAfuw`:** `active`, `versionCounter 13`, `updatedAt 2026-09-08T17:46`. Los 8 nodos (incluidos `IF - ¿Trae Ecocardiografía?` + `Insert Datos Ecocardiografía`) **ya están en prod**. El respaldo del repo `n8n/workflow_v5_supabase.sanitized.json` está en vC 11 — 2 saves atrás pero estructuralmente idéntico en los nodos revisados (Respond to Webhook, IF eco, Insert Atención, Insert Datos Eco). **[Corrección 2026-09-12, ver Sección J.3: verificado contra la API viva que este workflow está `active: false` hoy y es CORE/rollback, no producción. No se sabe en qué momento entre el 09-09 y el 09-12 pasó a inactivo — no reconstruible desde este documento.]**
*   **`Respond to Webhook` cuelga en rama paralela desde `IA`** y NO espera a la cadena Supabase → el SPA **nunca recibe `atencion_id`**. Cualquier generación de PDF que necesite datos ya conciliados tiene que ocurrir DENTRO de la cadena Supabase, no en la ruta de respuesta.
*   **SPA:** `consolidarPayloadFinal()` (`interface/app.js:633`) ya emite `datos_ecocardiografia`, `bloque_ekg`, `filiacion.tutor.email` (nullable), `consulta.*`. Sin cambios de SPA necesarios para el Sprint 6. (Ojo: `interface/app.js` / `index.html` / `supabase/schema.sql` tienen cambios SIN COMMITEAR previos a esta sesión — trabajo de visibilidad de campos eco + índices ampliados de la Sección I, no auditado acá.)
*   **NO hay credencial SMTP en n8n.** El envío se hace con el **nodo Gmail (OAuth2)**. Credenciales Gmail disponibles: `Gmail account INFOACIVET` (`eMVAugCGSCpQrcEj`), `Gmail - titular@example.com` (`rz2DSV3KtfiLr5fV`), `Gmail account 3` (`aYooILceNBCd7ZJF`). **Elegida: `Gmail account INFOACIVET`** (casilla institucional ACIVET).
*   **NO hay PDFMake ni renderer de PDF en la instancia.** El único precedente es `ARES_04_GEN_PDF` (`UZDXleh1j4g6aaPA`): crea un Google Doc vía API → `batchUpdate` insertText → URL `/export?format=pdf`. **Método elegido para el Sprint 6: Google Doc → export PDF** (patrón ARES_04). Credencial Drive: `Google Drive Docs Slides` (`k2oarx2fLAT9LgPw`), la misma que usa ARES_04 (su OAuth cubre el scope de Docs).
*   **E2E real todavía pendiente** (heredado, no del Sprint 6): corrida del bookmarklet real contra MyVete en navegador; corrida real subiendo un PDF de eco desde el SPA. Lo validado es POST sintético al webhook.

**Lo que se construyó (workflow COPIA, NO producción):**

*   **Workflow STAGING:** `lkOwTFmVTZu7EMoU` — "MYVETE - Ingesta (COPIA Sprint 6 - PDF+Mail) [STAGING]". `active: false`. Webhook path `ingesta-filiacion-v6-test` (distinto de prod para no colisionar). Respaldo en `n8n/workflow_v6_pdf_mail.STAGING.json`.
*   **7 nodos nuevos** colgados de la salida de `Insert Atención Cardiología` (segunda conexión, EN PARALELO a la rama del IF de eco — no aguas abajo de ella; el PDF usa `payload.datos_ecocardiografia` del webhook, no la fila de la DB):
    1.  **`Preparar Datos para PDF`** (`n8n-nodes-base.code` v2) — lee EXPLÍCITO de `$('Webhook').item.json.body` y `$('IA - Estructurar Anamnesis')` (en esa posición `$input` sería la fila de Supabase, no el payload). Combina payload + salida IA, filtra campos NULL/vacíos (regla "solo campos medidos"), separa `valoresMedidos` / `valoresIndexados` / `scores`, arma el string `doc_content` con secciones que se omiten si están vacías. Bloque ECG **comentado** (preparado para la próxima iteración). Fallback `mascota.peso ?? mascota.pesoActual`.
    2.  **`Crear Google Doc`** — `POST https://docs.googleapis.com/v1/documents`, título `Informe cardiologico - <paciente> - <fecha>`.
    3.  **`Insertar contenido en Doc`** — `POST .../documents/{documentId}:batchUpdate`, `insertText` en index 1 con `doc_content`.
    4.  **`Exportar PDF (autenticado)`** — `GET https://www.googleapis.com/drive/v3/files/{documentId}/export?mimeType=application/pdf`, `responseFormat: file` → binario en propiedad `data`. **NO se hace público el Doc** (a diferencia de ARES_04) porque el informe tiene datos personales del tutor.
    5.  **`IF - ¿Tutor con email?`** — condición: email existe Y ≠ `N/D`.
    6.  **`Enviar informe al tutor`** (`n8n-nodes-base.gmail` v2.1) — cred `Gmail account INFOACIVET`, `sendTo` = email del tutor, PDF adjunto desde la propiedad binaria `data`.
    7.  **`Archivar Google Doc`** — `PATCH .../files/{documentId}` con `{ trashed: true }` (borra la copia con PII del Drive después del envío; también corre por la rama false del IF).
*   **Los 5 nodos HTTP/Gmail nuevos con `onError: continueRegularOutput`** — un fallo de PDF/mail no rompe los inserts previos ni la respuesta HTTP (ya emitida en paralelo). Blast radius máximo: "no se envió el mail".

**PENDIENTE para retomar (en orden):**

1.  **Revisión de DeepSy** del diseño de los 7 nodos (`n8n/workflow_v6_pdf_mail.STAGING.json` + esta sección). Decisiones a confirmar/vetar: (a) rama colgada de `Insert Atención Cardiología` en paralelo al IF de eco; (b) Doc privado + export autenticado + papelera, en vez de Doc público; (c) PDF como texto plano en Google Doc (NO la maqueta visual de `MODELOS DE INFORMES/informe PACIENTE PRUEBA.pdf` — para ese aspecto haría falta un Doc-plantilla con `{{placeholders}}` que alguien arme y comparta); (d) remitente `INFOACIVET`.
2.  **Prueba E2E sintética en STAGING:** activar `lkOwTFmVTZu7EMoU`, `POST` a `https://echevanest.app.n8n.cloud/webhook/ingesta-filiacion-v6-test` con payload de prueba (incluir `filiacion.tutor.email` = una casilla propia, p. ej. `titular@example.com`, **no** un email inventado), verificar: Doc creado → PDF exportado → mail recibido con adjunto → Doc en papelera. Desactivar la copia al terminar. **OJO: esto envía un mail real por la casilla INFOACIVET y crea/descarta un Doc en esa cuenta de Google.**
3.  **Ajuste de la plantilla** (`doc_content` en el nodo `Preparar Datos para PDF`) según feedback del PDF de prueba y, si se decide, migración a Doc-plantilla con placeholders para el diseño de `informe PACIENTE PRUEBA.pdf`.
4.  **Portar a producción `5gGWXOjY2BBOAfuw`:** antes de tocar, `GET` del workflow de prod → guardar como `n8n/workflow_v6_pdf.prod.pre.json` y commitear (rollback). Agregar los 7 nodos + la segunda conexión desde `Insert Atención Cardiología`. Publicar. Actualizar `n8n/workflow_v5_supabase.sanitized.json` → `v6`.
5.  **Iteración ECG:** descomentar el bloque `ekg` en `Preparar Datos para PDF` y agregar la sección "ELECTROCARDIOGRAMA" al `doc_content` (los 4 campos ya llegan en `payload.bloque_ekg`, que n8n hoy ignora).
6.  **Auditoría (opcional):** columnas `informe_enviado_at` / `informe_email_to` / `informe_pdf_url` en `atenciones_cardiologia` + un `PATCH` final al registro. El `informe_borrador` jsonb ya persiste el objeto IA, así que el PDF es reproducible desde la DB aunque falle el envío.

**Archivos nuevos/tocados en esta sesión:** `n8n/workflow_v6_pdf_mail.STAGING.json` (nuevo, respaldo de la copia), `STATUS.md` (esta sección), `n8n/README.md` (sección "Workflow STAGING Sprint 6"). **No se tocó producción, ni el SPA, ni Supabase.**

---

### J.2 — Sprint 6 v2: persistencia del PDF en Drive + índice en Sheets + alerta de fallo (2026-09-10) — EN STAGING, SIN VALIDAR

Segunda iteración sobre la COPIA `lkOwTFmVTZu7EMoU` tras revisión de DeepSy. **Producción sigue sin tocar.** El workflow pasó de 15 a **24 nodos** (`active: false`). Respaldo actualizado en `n8n/workflow_v6_pdf_mail.STAGING.json`.

**Decisiones de DeepSy aplicadas:**
*   **B1 (credencial Sheets):** no se pudo leer el scope de `Google Drive Docs Slides` (`k2oarx2fLAT9LgPw`) — la API de n8n devuelve `403` en `GET /credentials/{id}`. Pero **ya existe una credencial dedicada `googleSheetsOAuth2Api`: `Google Sheets account` (`8UcIjrUyUocK69km`)**, en uso productivo por el workflow `ZLCcZ0H7iPgms3EU` ("REGISTRO DATOS PROFESIONALES") con un nodo nativo Google Sheets haciendo *append*. Se usa esa, con el nodo nativo Google Sheets. No hizo falta crear credencial nueva ni apostar al scope de la de Drive.
*   **B2 (granularidad del check):** el `IF - ¿Persistió en Supabase?` verifica **solo el keystone** — que `Insert Atención Cardiología` haya devuelto `id`. Si lo devolvió, `Upsert Tutor`/`Upsert Mascota` necesariamente funcionaron (dependencia FK).
*   **B3 (carpeta + Sheet):** Opción A — Marcelo los crea a mano y pasa los IDs. En el workflow quedan como **placeholders literales**: la cadena `{{FOLDER_ID}}` (2 usos: `Nombrar y mover PDF` addParents, `Buscar colisiones PDF` query `q`) y `{{SHEET_ID}}` (1 uso: `Registrar en Índice` documentId). Cuando lleguen los IDs → *find-and-replace* en el JSON del repo + `PUT` a n8n.
*   **B4 (alerta):** dispara **SIEMPRE que falle la persistencia** (no condicionada a "informe enviado"). El `IF - ¿Persistió?` cuelga de **ambas** ramas del `IF - ¿Tutor con email?`. Mensaje armado por el Code node `Preparar alerta` con estado paso a paso (tutor / mascota / atención / eco / Doc / PDF Drive / mail) + el error crudo de PostgREST.

**Cambios estructurales v1 → v2:**
1.  `Upsert Tutor`, `Upsert Mascota`, `Insert Atención Cardiología` → **`onError: continueRegularOutput`** (el informe se emite aunque falle la persistencia; y el `IF - ¿Persistió?` puede leer el resultado desde otra rama sin romper).
2.  `Archivar Google Doc` → renombrado a **`Eliminar Google Doc`**, `PATCH {trashed:true}` → **`DELETE files/{documentId}`**. Ya no cuelga del final: es una rama *fire-and-forget* de `Exportar PDF`.
3.  **`Exportar PDF (autenticado)` hace fan-out a 3 ramas** (n8n copia el item con binario a cada conexión), **en este orden**: `Guardar PDF en Drive (subir)` → `Eliminar Google Doc` → `IF - ¿Tutor con email?`. El orden importa: con `executionOrder: v1` la rama Drive se completa entera (incluido `Registrar en Índice`) antes de la rama de alerta, así que `Preparar alerta` ya tiene el `webViewLink` del PDF y lo incluye en el mail de alerta.
4.  **Rama Drive nueva:** `Guardar PDF en Drive (subir)` (`POST upload/drive/v3/files?uploadType=media`, `Content-Type: application/pdf`, binario `data`) → `Nombrar y mover PDF` (`PATCH files/{id}?addParents={{FOLDER_ID}}&removeParents=root`, body `{name: nombrePdfBase}`) → `Buscar colisiones PDF` (`GET files?q=name='<base>' and '{{FOLDER_ID}}' in parents`) → `IF - ¿Colisión de nombre?` (`files.length > 1`) → **true** `Renombrar PDF (colisión)` (`name: nombrePdfDesambiguado`) → `Registrar en Índice`; **false** → `Registrar en Índice`.
5.  **`Registrar en Índice`** (`n8n-nodes-base.googleSheets` v4.7, cred `8UcIjrUyUocK69km`, `append`, `documentId = {{SHEET_ID}}`, `sheetName = "Hoja 1"`). Columnas: `Nombre Paciente | Nombre Tutor | Apellido Tutor | ID MyVete | ID Supabase | Link PDF | Fecha`. `Link PDF` = `webViewLink` de `Nombrar y mover PDF` (estable ante el rename). `ID Supabase` = `id` de la atención (vacío si falló).
6.  **Rama alerta nueva:** `IF - ¿Tutor con email?` (true→`Enviar informe al tutor`→ , false→ ) `IF - ¿Persistió en Supabase?` → **true** nada · **false** `Preparar alerta` (Code — estado paso a paso + `webViewLink` del PDF) → `Alertar fallo persistencia` (`n8n-nodes-base.gmail`, cred `Gmail - titular@example.com` `rz2DSV3KtfiLr5fV`, `To: titular@example.com, clinica@example.com`, texto plano).
7.  **`Preparar Datos para PDF`:** + parseo `apellidoTutor` / `nombreTutor` desde `"APELLIDO, NOMBRE"` (sin coma → todo a `nombreTutor`); + `mesAnio` (`AGOSTO 2026`); + `nombrePdfBase` (`<PACIENTE><APELLIDO> <MES> <AÑO>`, cada parte normalizada: sin acentos, solo `[A-Z0-9]`); + `nombrePdfDesambiguado` (`<PACIENTE><APELLIDO> (<NOMBRE>) <MES> <AÑO>`).
8.  **SPA:** `interface/app.js` — `"Reporte generado"` → `"Informe enviado"` (única ocurrencia, línea del handler de envío). Solo surte efecto al portar a prod (el SPA apunta al webhook de producción).
9.  Todos los nodos HTTP/Gmail/Sheets nuevos con `onError: continueRegularOutput`.

**PENDIENTE de IDs (bloquea la prueba E2E):**
*   Marcelo crea la carpeta `Informes MYVETE` y el Sheet `Índice de Informes MYVETE` (con la fila de encabezados, en la **misma cuenta de Google** que las credenciales `Google Drive Docs Slides` y `Google Sheets account` de n8n — hay que confirmar en la UI de n8n qué cuenta es cada una) y pasa: `FOLDER_ID` (de `drive.google.com/drive/folders/<ID>`) y `SHEET_ID` (de `docs.google.com/spreadsheets/d/<ID>`).
*   Luego: *find-and-replace* de `{{FOLDER_ID}}` y `{{SHEET_ID}}` en `n8n/workflow_v6_pdf_mail.STAGING.json` → `PUT` a `lkOwTFmVTZu7EMoU`.

**Resuelto por DeepSy (2026-09-10):**
*   **Remitente del mail al tutor:** CONFIRMADO `Gmail account INFOACIVET` (`eMVAugCGSCpQrcEj`) — casilla institucional. El "(Gmail account 3)" del prompt era un error. Sin cambios (el nodo ya lo usaba).
*   **Orden del fan-out de `Exportar PDF`:** se reordenó a Drive-primero (ver punto 3) para que el mail de alerta incluya el `webViewLink` del PDF. `Preparar alerta` ahora emite una línea `PDF del informe: <link>`.

**PENDIENTE de validar en la E2E:**
*   **Params de nodos Google contra la API real:** los nodos HTTP a Drive (`uploadType=media`, `addParents/removeParents`, `q` de búsqueda) y el nodo nativo Sheets se escribieron sin poder ejecutarlos (faltan los IDs). Sanity-check en la UI de n8n al cargar los IDs, antes de la E2E.
*   **Cuenta de `Google Sheets account` vs `Google Drive Docs Slides`:** si son cuentas de Google distintas, el índice y los PDF quedan en Drives separados (funciona, pero el "Link PDF" apunta a otro Drive y el Sheet no se puede anidar en la carpeta).

**NO se corrió la prueba E2E** (esperando IDs). Sigue pendiente todo lo de J: E2E sintética en staging, ajuste de plantilla `doc_content`, iteración ECG, portar a producción.

**Archivos tocados en esta iteración:** `n8n/workflow_v6_pdf_mail.STAGING.json` (regenerado, 24 nodos, con placeholders), `interface/app.js` (texto del botón), `STATUS.md` (esta subsección). Workflow `lkOwTFmVTZu7EMoU` actualizado vía `PUT` a la API de n8n (`active: false`). **Producción, Supabase y el resto del SPA sin tocar.**

---

### J.3 — Corrección de topología + Fix 1: migración de credencial Drive (2026-09-12)

**Corrección de topología (reemplaza el marco de J/J.2 sobre "producción"):** hubo un malentendido — no hay UN workflow con una copia de staging encima, hay DOS workflows con roles distintos, ninguno publicado hoy:

*   **Workflow A — CORE (`5gGWXOjY2BBOAfuw`, "MYVETE - Ingesta Filiación & Orquestador Core"):** congelado, punto de rollback. Verificado contra la API viva 2026-09-12: `active: false`, 8 nodos, `updatedAt 2026-09-08T17:46` (sin cambios desde entonces). **No es producción** pese a lo escrito en la Sección J — ver nota agregada ahí.
*   **Workflow B — candidato a producción (`lkOwTFmVTZu7EMoU`, "MYVETE - Ingesta (COPIA Sprint 6 - PDF+Mail) [STAGING]"):** tiene todo el Sprint 6 (24 nodos). Verificado 2026-09-12: `active: false`.
*   **No hay producción activa hoy.** Plan de consolidación (decisión del dueño del proyecto): aplicar fixes pendientes a B → Prueba A → Prueba B → publicar B → validar en producción real 3-7 días → recién entonces borrar A → confirmar que solo queda B en n8n.

**Hallazgo B (placeholders `{{FOLDER_ID}}`/`{{SHEET_ID}}`) — resuelto como falso positivo del lado del repo, no de n8n:** el workflow B vivo en n8n **ya tenía los IDs reales** (`FOLDER_ID = 1_lcbkiJK5ql_1sCNB3kkhDOES7Xgv7Vn`, `SHEET_ID = 1Zxn38DFlpGBlIKSsh_94ZfdnWHC5D3j9y9eiOTGwCxU`, verificado con `GET /workflows/lkOwTFmVTZu7EMoU`); era el archivo `n8n/workflow_v6_pdf_mail.STAGING.json` del repo el que había quedado desactualizado desde J.2 (nunca se re-exportó después del find-and-replace hecho directo en n8n). El punto 2 de "PENDIENTE de IDs" en J.2 está entonces completo, solo faltaba sincronizar el repo — ya resuelto (ver más abajo).

**Fix 1 — COMPLETO (2026-09-12):** migración de credencial Google Drive de `k2oarx2fLAT9LgPw` ("Google Drive Docs Slides", cuenta ARES) a `4ugwVBPjLZ0Me9JS` ("Google Drive - infoacivet (MYVETE)") en 7 nodos del workflow B:
Crear Google Doc, Insertar contenido en Doc, Exportar PDF (autenticado), Eliminar Google Doc, Guardar PDF en Drive (subir), Buscar colisiones PDF, Renombrar PDF (colisión). El nodo "Nombrar y mover PDF" ya tenía `4ugwVBPjLZ0Me9JS` de antes y no se tocó. Aplicado vía `PUT /workflows/lkOwTFmVTZu7EMoU` a la API de n8n; verificado con `GET` antes/después: exactamente esos 7 nodos cambiaron (diff nodo-por-nodo confirmado), `connections` idénticas, `active: false` conservado. Commit local `2236389` (sin push a `origin`).

**Regla de sincronización adoptada:** n8n es la fuente de verdad operativa; el repo (`n8n/workflow_v6_pdf_mail.STAGING.json`) es un espejo — cada `PUT` a n8n va seguido, en el mismo turno, de un `GET` que sobreescribe el archivo del repo y se commitea junto con el cambio. Evita la desincronización que causó el falso positivo del Hallazgo B.

**Fixes pendientes sobre el workflow B (en orden, esperando confirmación/ejecución):**
*   **Fix 2:** actualizar el mapeo de "Registrar en Índice" al esquema nuevo: `fecha | paciente | tutor | veterinario_derivante | nombre_pdf | link_pdf | estado_persistencia | observaciones` (`veterinario_derivante` y `observaciones` mapean a `''` por ahora, Fase 1 los implementa). Reemplaza el esquema de columnas descrito en J.2 punto 5.
*   **Fix 3:** reconectar la credencial Gmail `Gmail account INFOACIVET` (`eMVAugCGSCpQrcEj`, usada en "Enviar informe al tutor") — está desconectada. La otra credencial Gmail en uso, `Gmail - titular@example.com` (`rz2DSV3KtfiLr5fV`, en "Alertar fallo persistencia"), está OK. Acción de Marcelo, no de CODE.
*   **Fix 4:** limpieza de residuos de la Prueba A (3 filas en Supabase + 1 PDF huérfano en Drive).

Después de los 4 fixes: Prueba A → Prueba B → publicar B → validar en real → borrar A (Workflow CORE).

**Pendientes menores de esta sesión:** commit `2236389` sigue sin pushear a `origin` (esperando autorización explícita); 4 archivos con cambios preexistentes sin commitear detectados por `git status` pero no auditados ni tocados en esta sesión: `STATUS.md` (este mismo archivo, cambios de sesiones previas + esta actualización), `interface/app.js`, `interface/index.html`, `supabase/schema.sql`.

**Archivos tocados en esta sesión:** `n8n/workflow_v6_pdf_mail.STAGING.json` (re-exportado del workflow vivo tras Fix 1, reemplaza el archivo hand-mantenido — ahora es un export completo de la API de n8n con `_nota` actualizada), `STATUS.md` (esta subsección). **No se tocó Supabase, el SPA, ni se publicó ningún workflow.**

---

### J.4 — Fixes 2/5/6/7, Pruebas E2E A/B1/B2 (todas OK) + limpieza de residuos (2026-09-13)

**Fixes aplicados sobre el workflow B (`lkOwTFmVTZu7EMoU`) desde J.3, en orden:**
*   **Fix 2:** esquema de `Registrar en Índice` migrado al esquema real de la planilla: `fecha | paciente | tutor | veterinario_derivante | nombre_pdf | link_pdf | estado_persistencia | observaciones` (`veterinario_derivante`/`observaciones` vacíos por ahora, Fase 1 los completa).
*   **Fix 5:** normalización de nombre de archivo PDF corregida para preservar la Ñ (el NFD + strip de diacríticos anterior la borraba también).
*   **Fix 6 (insuficiente, reemplazado por Fix 7):** intento de resolver la excepción `"Node Renombrar PDF (colisión) hasn't been executed"` cambiando la expresión de `nombre_pdf` a `$items(...)[0]?.json?.name ?? ...`. No alcanzó: n8n lanza la excepción al parsear la referencia al nodo no ejecutado, antes de evaluar `$items()`/`??`.
*   **Fix 7 (solución de raíz):** 2 nodos Set nuevos (`Set - Nombre con colisión`, `Set - Nombre sin colisión`) unifican `nombre_pdf_final`/`link_pdf_final` antes de `Registrar en Índice`, que ahora lee esas 2 variables sin ninguna expresión condicional sobre nodos no garantizados. Workflow pasó de 24 a 26 nodos. Commits locales `2007964`, `d5abeac`, `d1a707e` (sin push).
*   **Fix 3 (reconectar Gmail INFOACIVET) y Fix 4 (limpieza residuos Prueba A):** no verificables/ejecutables por API — Fix 3 es acción de Marcelo en la UI de n8n (no se pudo confirmar por API si sigue desconectada); Fix 4 quedó absorbido por la limpieza final de esta misma sesión (ver más abajo), que cubre Prueba A + B1 + B2 juntas.

**Pruebas E2E en STAGING — las 3 exitosas:**
*   **Prueba A** (flujo limpio, sin colisión de nombre): OK.
*   **Prueba B1** (upsert-update de un tutor ya existente + colisión de nombre de PDF, dispara la rama `Renombrar PDF (colisión)`): OK.
*   **Prueba B2** (fallo forzado de persistencia en Supabase → dispara `Alertar fallo persistencia` a `titular@example.com` + `clinica@example.com`): OK.

**Limpieza de residuos de las 3 pruebas (2026-09-13):**

*Supabase (proyecto `myvete-cardiologia`, `tuedigqvvkvgongpcnjx`) — inventario confirmado por `SELECT` antes de borrar, coincidió exactamente con lo esperado, sin residuos adicionales (`information_schema` sobre `tutores`/`mascotas` no mostró ningún otro registro `ZZ_TEST%`):*
| Tabla | Fila | Estado |
|---|---|---|
| `tutores` | `a7ef1ef0-c2ec-4816-9baa-16d80886b117` (MUÑOZ, PEDRO / `id_myvete=ZZ_TEST_E2E_SPRINT6_PRUEBA_A`) | Borrada |
| `mascotas` | `40b8ca97-474f-4992-aa1d-85258a6bb8c2` (ZZ_TEST_LOLA) | Borrada |
| `atenciones_cardiologia` | `a259e8e5-544d-4215-934b-b55a603941d3` (Prueba A), `0217b3b5-4aeb-4cea-964f-e540b3bd0c5d` (Prueba B1) | Borradas |
| `datos_ecocardiografia` | atadas a las 2 atenciones de arriba | Borradas por cascada FK |

Verificación post-borrado: 0 filas `ZZ_TEST%` en `tutores`/`mascotas`, 0 filas residuales en `atenciones_cardiologia`/`datos_ecocardiografia`. La fila preexistente "Test Diagnostico 3" / "Firulais Test 3" (documentada en Sección G, no es `ZZ_TEST` ni de esta sesión) se dejó intacta a propósito, fuera de alcance de esta limpieza.

*Drive y Sheets — BLOQUEADO, pendiente de Marcelo:* la cuenta de Google conectada a esta sesión de Claude no tiene acceso a la carpeta `1_lcbkiJK5ql_1sCNB3kkhDOES7Xgv7Vn` ni a los archivos `1vpxJneXsqdpwfnE-P5XTrtQhvaI5HdRK` / `1rVgqAylBn2hFEaoXpe2_bS7ufP8OceDY` (metadata devuelve "not found"), ni a la planilla `1Zxn38DFlpGBlIKSsh_94ZfdnWHC5D3j9y9eiOTGwCxU`. No se pudo listar ni borrar nada del lado de Drive/Sheets. **Queda pendiente que Marcelo, a mano, en la cuenta de Google real de `infoacivet`/`Google Sheets account`:**
1.  Borre (papelera) en la carpeta `Informes MYVETE` los 2 PDF: `ZZTESTLOLAMUÑOZ SEPTIEMBRE 2026.pdf` y `ZZTESTLOLAMUÑOZ (PEDRO) SEPTIEMBRE 2026.pdf`, y cualquier otro archivo `ZZTEST*` que aparezca (buscar `name contains 'ZZTEST'` en esa carpeta — la Prueba B2 pudo haber generado uno más).
2.  Borre en la planilla "Índice de Informes MYVETE" (`Hoja 1`) todas las filas cuyo paciente sea `ZZ_TEST_LOLA` (2 conocidas de antes; verificar si la Prueba B2 agregó una fila con `estado_persistencia=FALLO` — probablemente sí, dado que esa prueba fuerza el fallo después de ya haber pasado por la rama de PDF/Sheets... revisar).
3.  Gmail: no hace falta borrar nada (mails de prueba quedan en las casillas).

**Re-exportación de `n8n/workflow_v6_pdf_mail.STAGING.json`:** re-exportado directo de la API de n8n después de correr las 3 pruebas (`versionCounter` 16 → 22). Diff estructural confirmó que nodos/parámetros/conexiones son idénticos salvo que n8n dejó de serializar 2 claves con valor por defecto (`mode:manual`, `duplicateItem:false`) en los 2 nodos Set del Fix 7 — normalización propia de n8n entre saves, no un cambio funcional. `_nota` del archivo actualizada con el detalle de Fixes 5/6/7 y de las 3 pruebas.

**Discrepancia encontrada vs. lo esperado al abrir esta sesión:** la orden asumía "8+ commits adelante de `origin/master`"; al verificar, eran 6 (`2236389`, `6ee32e9`, `2007964`, `d5abeac`, `d1a707e`, + el commit de esta sesión). No bloquea nada, se deja registrado por transparencia.

**Archivos con cambios preexistentes sin commitear, revisados en esta sesión:** `interface/app.js` / `interface/index.html` (251+70 líneas — trabajo de UI de la Sección I, visibilidad de campos eco/EKG e índices ampliados, coherente con el resto del repo) y `supabase/schema.sql` (solo un comentario ampliado documentando las fórmulas de las columnas `*_indexado`/`*_indexada`, sin cambios de DDL). No se commitearon en esta sesión — Marcelo decide si van en un commit aparte o junto con Sprint 6.

**PENDIENTES de Fase 2 (sin cambios de alcance, reordenados):**
1.  Fix 8 — validación de campos obligatorios (aún no diseñado).
2.  Sección ECG en el PDF (bloque ya preparado y comentado en `Preparar Datos para PDF`, falta descomentar + agregar sección al `doc_content`).
3.  SPA de búsqueda (no iniciado, sin definir en ninguna sesión previa).
4.  Warning en la respuesta del webhook cuando falla la persistencia (hoy el SPA no distingue "informe enviado OK" de "informe enviado pero no se guardó en Supabase" — la alerta solo llega por mail interno).
5.  Botón "Abrir en pestaña" para el PDF/Doc generado (no iniciado).
6.  Persistencia de medicación + EKG (los 4 campos de `bloque_ekg` siguen sin columna en `datos_ecocardiografia` y sin sección en el PDF — ver punto 2).
7.  Reconfirmar Fix 3 (credencial Gmail INFOACIVET) en la UI de n8n — no verificable por API.
8.  Publicar workflow B como producción, validar 3-7 días en real, recién entonces borrar workflow CORE (`5gGWXOjY2BBOAfuw`).

**Lecciones de esta sesión:** (1) la causa raíz del bug de Fix 6/7 — n8n evalúa la referencia a un nodo (`$('Nodo')`) y lanza si no ejecutó, *antes* de aplicar cualquier operador que la rodee (`??`, `?.`, incluso dentro de `$items()`) — vale como patrón general para cualquier expresión n8n que dependa de una rama condicional aguas arriba: la única solución robusta es un nodo Set/Edit Fields que unifique el valor en cada rama antes del nodo que lo consume, no una expresión más "defensiva". (2) Verificar acceso real (Drive/Sheets) al principio de una tarea de limpieza, no al final — hubiera evitado planificar pasos que terminaron bloqueados.

**Archivos tocados en esta sesión:** `n8n/workflow_v6_pdf_mail.STAGING.json` (re-exportado), `STATUS.md` (esta subsección), `TRASPASO-2026-09-13.md` (nuevo, resumen de traspaso). **No se tocó producción, no se publicó ni activó ningún workflow, no se pusheó a `origin`.**

---

### J.5 — Transición a producción: marco histórico de versiones (2026-09-13)

**Publicado.** El pendiente 8 de J.4 (y el punto 8 de la lista de Fase 2 más abajo) está resuelto: el workflow B quedó publicado como producción en esta sesión.

*   **Workflow A — CORE (`5gGWXOjY2BBOAfuw`):** original, primera versión del pipeline (Webhook → IA → Supabase). Path histórico `ingesta-filiacion-v4`, intacto — no se tocó. Pasa a **backup**: `active: false` (ya lo estaba), renombrado a `"MYVETE - Ingesta (CORE) [BACKUP - NO TOCAR]"` vía `PUT /workflows/5gGWXOjY2BBOAfuw` (solo el campo `name`, verificado por diff nodo-por-nodo: 0 cambios en nodes/connections). Export local: `n8n/workflow_v5_core.BACKUP.json`. **No se borra** hasta que producción esté validada 3-7 días con tráfico real (roadmap 2.4) — recién ahí es candidato a borrado.
*   **Workflow B — STAGING → producción (`lkOwTFmVTZu7EMoU`):** copia de CORE armada para el Sprint 6 (informe PDF, mail, persistencia Drive/Sheets, alerta) sin arriesgar el original. Republicado como producción en esta sesión: webhook path `ingesta-filiacion-v6-test` → `ingesta-filiacion`, `active: false` → `true`. Es el workflow que ahora recibe el tráfico real del SPA. Export local: `n8n/workflow_v6_pdf_mail.STAGING.json` (re-exportado post-publicación; el salto de tamaño del archivo se debe a que `activeVersion` — el snapshot que n8n genera al publicar — antes era `null` al estar inactivo).
*   **Versiones históricas del path del webhook:**
    | Path | Workflow / etapa |
    |---|---|
    | `ingesta-filiacion-v4` | CORE (original, ahora backup) |
    | `ingesta-filiacion-v6-test` | STAGING durante el desarrollo del Sprint 6 |
    | `ingesta-filiacion` | **Producción actual** (workflow B, publicado 2026-09-13) |
*   **Regla de sincronización (ya vigente desde J.3, reconfirmada):** n8n es la fuente de verdad operativa; el repo es espejo. Cada `PUT`/activación a n8n va seguido, en el mismo turno, de un `GET` que sobreescribe el JSON del repo y se commitea junto con el cambio.
*   **Regla de backup:** CORE no se toca ni se borra hasta validar producción en real. Ver pendiente 8 más abajo (ahora reformulado: "validar 3-7 días → borrar CORE").
*   **Hallazgo técnico — `active` es read-only en `PUT /workflows/{id}`:** intentar mandar el JSON completo del GET (incluyendo `active`, `id`, `createdAt`, etc.) a `PUT` devuelve `HTTP 400 "request/body must NOT have additional properties"`. El endpoint solo acepta `name`, `nodes`, `connections`, `settings`, `staticData`. Para cambiar `active` hay que usar los endpoints dedicados `POST /workflows/{id}/activate` y `POST /workflows/{id}/deactivate`. Aplica a cualquier automatización futura contra esta API — no volver a intentar `active` dentro del body de un `PUT`.
*   **SPA (`interface/app.js` línea 683):** `WEBHOOK_URL_N8N` actualizado de `.../webhook/ingesta-filiacion-v4` a `.../webhook/ingesta-filiacion`, en el mismo turno que la publicación (sin ventana donde el SPA apuntara a un webhook inactivo). Commit aparte, sin tocar el resto del archivo (que tiene cambios preexistentes sin commitear de la Sección I, fuera de este alcance).
*   **No se disparó tráfico real** en esta sesión — la validación en producción (roadmap 2.2) queda pendiente, con Marcelo, con autorización explícita.
*   **Commits locales de esta sesión** (sin push a `origin`): publicación de STAGING como producción, marcado de CORE como backup, actualización del webhook del SPA, esta documentación.

---

### J.6 — Persistencia epr/tiempo_eyectivo + alerta de fallo del eco (gap H7) + limpieza de índice redundante (2026-09-13)

**Persistencia de `epr` y `tiempo_eyectivo`:** ambos índices se calculaban y mostraban en la UI del bloque eco pero no tenían columna en Supabase ni viajaban en el payload — quedaban huérfanos. Cerrado en esta sesión:
*   Migración `add_epr_tiempo_eyectivo_to_datos_ecocardiografia`: `ALTER TABLE datos_ecocardiografia ADD COLUMN epr numeric, ADD COLUMN tiempo_eyectivo numeric;`.
*   `interface/app.js`: `'epr'` y `'tiempo_eyectivo'` agregados a `COLUMNAS_DATOS_ECO`. No hizo falta tocar `leerBloqueEcocardiografia()` ni `calcularIndicesEco()` — ya calculaban/leían ambos valores, solo faltaba que la whitelist los reenviara.
*   De paso, se sacó el `console.log` de debug que logueaba el payload completo (con PII de tutor/paciente) a la consola del navegador — tenía un `TODO` explícito para removerlo antes de producción.
*   El resto de la Sección I (8 índices Cornell con exponente propio, masa VI/Devereux automática, ocultamiento de campos vacíos) ya estaba auditado en sesiones previas — se commiteó junto, no es trabajo nuevo de esta sub-sección.

**Gap H7 cerrado — alerta de fallo del eco:** el nodo `Insert Datos Ecocardiografía` tiene `onError: continueRegularOutput`; el `IF - ¿Persistió en Supabase?` existente solo evalúa el insert de la Atención (comentado en el propio n8n como "KEYSTONE") — un fallo aislado del insert de eco no generaba ninguna alerta. Se agregaron 3 nodos nuevos, colgados como rama terminal de `Insert Datos Ecocardiografía` (que antes no tenía salida):
*   `IF - ¿Persistió Eco?` — boolean: ausencia de `.error` + presencia de `atencion_id` (mismo patrón defensivo `item.json` / `item.json[0]` que ya usa el IF de la Atención, adaptado porque la tabla eco no tiene columna `id`, solo `atencion_id`).
*   `Preparar alerta eco` (Code) — arma asunto/cuerpo con datos del paciente + error crudo del insert.
*   `Alertar fallo eco` (Gmail, credencial `rz2DSV3KtfiLr5fV`, misma que la alerta existente) — a `titular@example.com` + `clinica@example.com`.

No se tocó ningún nodo preexistente ni la lógica del `IF - ¿Persistió en Supabase?` (sigue evaluando solo la Atención).

**Pruebas E2E (POST sintético directo al webhook de producción `ingesta-filiacion`):**
*   **Limpia** (`id_myvete: TEST-EPR-20260913`): `epr=0.4`, `tiempo_eyectivo=0.2` y los 13 índices previos persistidos con valor real en `datos_ecocardiografia`. Sin alerta (no correspondía). OK.
*   **Forzada, primer intento (`id_myvete: TEST-EPR-FAIL-20260913`) — CONTAMINADA:** reutilicé el mismo email de tutor (`titular@example.com`) que la prueba limpia. El `UNIQUE` de `tutores.email` (ver más abajo) rechazó el `Upsert Tutor` con `id_myvete` distinto → cascada de fallo en Mascota y Atención también, no solo en el eco. Sirvió igual para confirmar que `Alertar fallo eco` dispara correctamente, pero no aisló el caso pedido (contaminada también con la alerta vieja `Alertar fallo persistencia`, que sí correspondía disparar en ese escenario real de fallo del keystone).
*   **Forzada, segundo intento (`id_myvete: TEST-EPR-FAIL2-20260913`, email `prueba2@example.com`) — AISLADA, la que pedía el instructivo:** `sivd` con string inválido → `Insert Datos Ecocardiografía` falla (`22P02 invalid input syntax for type numeric`), Tutor/Mascota/Atención se persisten bien. Verificado en la ejecución de n8n (API, solo lectura): **`Alertar fallo eco` se disparó** (mail real enviado), **`Preparar alerta`/`Alertar fallo persistencia` NO se ejecutaron**. Gap H7 confirmado cerrado y aislado correctamente.

**`tutores.email` — analizado, NO es vestigio:** se evaluó eliminar el `UNIQUE` de `tutores.email` (motivado por el choque de la prueba contaminada) bajo la hipótesis de que `id_myvete` siempre está presente (todo tutor en MyVete lo tiene). Verificado por código que la hipótesis es falsa a nivel de este pipeline: `extraerIdTutor()` (`bookmarklet/launcher.js`) puede devolver `null` si ninguna de sus 3 estrategias de extracción matchea, y el propio bookmarklet tiene una rama de UX ya diseñada para ese caso ("tutor ausente y sin idTutor recuperable; no se puede auto-completar. Cargá el tutor a mano"). El nodo `Upsert Tutor` usa `on_conflict` condicional (`id_myvete` si viene, si no `email`) — el `UNIQUE` de `email` es lo que sostiene ese fallback. **Decisión de Marcelo: se mantiene `tutores_email_unique` sin rediseño — cada tutor tiene email único por invariante del dominio de negocio** (no es vestigio de una etapa anterior del Upsert; la pregunta abierta sobre tutores compartiendo email queda resuelta como "no aplica").

**Limpieza — índice redundante:** se detectaron 2 estructuras UNIQUE sobre `tutores.email`: la constraint plana `tutores_email_unique` (la que usa el `on_conflict` de n8n) y el índice parcial `tutores_email_unq` (`WHERE email IS NOT NULL AND email <> ''`), ya marcado en `schema.sql` como "limpieza pendiente, no bloqueante" desde antes de esta sesión. Verificado sin dependencias (`pg_depend`) y eliminado: `DROP INDEX tutores_email_unq` (migración `drop_redundant_tutores_email_unq_index`). `tutores_email_unique` no se tocó.

**Limpieza de residuos de las 3 pruebas E2E:**
*   Supabase: `DELETE FROM tutores WHERE id IN (...)` para `TEST-EPR-20260913` y `TEST-EPR-FAIL2-20260913` (cascada `ON DELETE CASCADE` se llevó mascota/atención/eco). `TEST-EPR-FAIL-20260913` nunca dejó fila (todo el insert de esa prueba falló). Verificado post-borrado: 0 filas `ZZ_TEST_EPR%` en ninguna tabla.
*   **Drive/Sheets — BLOQUEADO, mismo motivo que en la sesión de limpieza previa (J.4):** la cuenta de Google conectada a esta sesión de Claude no tiene acceso a la carpeta `Informes MYVETE` ni a la planilla "Índice de Informes MYVETE" (`get_file_metadata`/`search_files` no encuentran nada). **Queda pendiente que Marcelo, a mano, en la cuenta real de `infoacivet`:**
    1.  Borre (papelera) en la carpeta `Informes MYVETE` los 3 PDF: `ZZTESTEPRLOLA SEPTIEMBRE 2026.pdf`, `ZZTESTEPRFALLOLOLA SEPTIEMBRE 2026.pdf`, `ZZTESTEPRFALLO2LOLA SEPTIEMBRE 2026.pdf`.
    2.  Borre en la planilla "Índice de Informes MYVETE" (`Hoja 1`) las filas con paciente `ZZ_TEST_EPR_LOLA`, `ZZ_TEST_EPR_FALLO_LOLA`, `ZZ_TEST_EPR_FALLO2_LOLA`.
    3.  Mails: no hace falta borrar nada (quedan en las casillas, incluidos los 2 mails de alerta reales y los 2 informes de prueba enviados a `titular@example.com`/`prueba2@example.com`).

**Reglas del contrato API de n8n (reconfirmadas, ya documentadas en J.5):** `PUT /workflows/{id}` solo acepta `name`, `nodes`, `connections`, `settings`, `staticData` — `active` es read-only ahí, se cambia con `POST /workflows/{id}/activate` / `.../deactivate`.

**Commits locales de esta sesión** (sin push a `origin`): persistencia epr/tiempo_eyectivo + remoción de debug log, alerta de fallo del eco en n8n, eliminación del índice redundante, esta documentación.

---

### K. Sprint 7 — Identificación de Profesional (2026-09-17 a 2026-09-22) — CERRADO

*   **Supabase** (commit `e9aa6c1`):
    *   Tabla `profesionales` con matrícula normalizada en tipo (MN/MP) + número, más una matrícula 2 opcional. La clave natural es UNIQUE `(matricula_tipo, matricula_numero)` desde el Prompt 3-bis (2026-09-21); antes era el email.
    *   `firma_url` es NOT NULL.
    *   Bucket público `firmas` (PNG/JPG, máx. 5 MB) con policies para `anon`.
    *   `atenciones_cardiologia.profesional_id` es NOT NULL con ON DELETE RESTRICT.
    *   Detalle en `supabase/schema.sql`.
*   **Alta de profesionales** (commit `803c785`):
    *   Formulario standalone `interface/profesional.html`: sube la firma al bucket y hace POST al workflow `MYVETE - Alta Profesional` (`MlEGaxt7k6H9SAfP`, activo), que hace el upsert con service_role.
    *   Deduplicación por apellido.
*   **SPA + n8n** (commit `8d2ebdd`):
    *   El SPA lee `myvete_profesional` de localStorage. Si falta, abre un modal bloqueante con el formulario.
    *   Inyecta `profesional_id` y `profesional` en el payload.
    *   `MYVETE - Ingesta` persiste `profesional_id` y el informe suma "PROFESIONAL ACTUANTE" y "FIRMA DEL PROFESIONAL" (firma como imagen).
    *   Respaldos: `n8n/workflow_B.*` y `workflow_alta_profesional.*`.
*   **Prueba E (2026-09-22): E2E real exitosa.** Alta, reconocimiento en el SPA, atención con `profesional_id`, PDF con firma y mail al tutor, seguida de limpieza completa.

### L. Sprint 8.0 — Examen clínico en Supabase + SPA + n8n + informe (2026-09-23) — IMPLEMENTADO, SIN E2E

Resumen completo, decisiones y pendientes en `SPRINT-08-ESTADO.md`.

*   **Motivo:** hallazgo H2. Las constantes que carga el vet no se persistían (`metricas` se armaba con la salida de la IA), y en el PDF la IA tenía prioridad sobre el SPA.
*   **Supabase:**
    *   Migraciones `sprint8_examen_clinico_atenciones` y `sprint8_pa_columns_drop_metricas_updated_at`.
    *   18 columnas nuevas del examen en `atenciones_cardiologia`, con `soplos` y `auscultacion_cardiaca` en jsonb y `fc_numero`/`fr_numero`/`pas`/`pam`/`pad` en integer.
    *   Se eliminaron `metricas`, `updated_at` y su trigger. La tabla tenía 0 filas.
*   **SPA (2b):**
    *   Bloque único "Consulta y examen clínico" (21 ítems, 3 reservados).
    *   Catálogo único de opciones y defaults (`app.js` Sección 9).
    *   Soplos N por consulta, auscultación cardíaca multiselección con reglas.
    *   Payload `examen_clinico` en lugar de `consulta`.
    *   Verificado en DOM simulado (jsdom), no en navegador real.
*   **n8n (2c):**
    *   `MYVETE - Ingesta` quedó compatible con el payload nuevo (3 nodos) y el informe suma MOTIVO DE LA CONSULTA y EXAMEN CLÍNICO.
    *   Aplicado por `PUT`, **sin activar** (`active: false`).
    *   Backups `n8n/workflow_v7_pre-2c.json` y `workflow_v7_post-2c.json`.
*   **Falta:** prueba E2E real con el workflow publicado.

### M. Sub-fase 8.7b — Interpretación diagnóstica en el SPA (2026-09-29)

*   **Fuente de umbrales:** `CRITERIOS DE CLASIFICACION.md` v1.4 (única).
*   **`app.js` Sección 10:**
    *   10a, funciones puras entre `// >>> CLASIFICACION-PURA` y `// <<<`:
        `calcularACVIM`, `calcularMINE2`, `calcularHP`, `calcularClasificaciones`.
        Cada una devuelve `null` (no aplica) o `{ valor, origen, datos_usados,
        faltantes, advertencias }`, con `origen` ∈ calculado / ultima_consulta /
        estimado / manual.
    *   10b, UI: resultados de solo lectura, disclaimer con una casilla por dato
        faltante (el valor va a su campo `eco-*` y se recalcula), selector ACVIM,
        morfologías aórtica y pulmonar, sección "Corazón derecho" (vacía por
        defecto, se abre por alerta numérica, deshabilitable entera o por ítem).
    *   `ctx.historial` = `window.historialUltimaConsulta` (hoy siempre `null`;
        lo va a cargar un webhook n8n futuro).
*   **`index.html`:** sin "Clasificación / scores" en el bloque eco; inputs
    nuevos de corazón derecho (TRV, GP tricuspídeo, Ao/AP, VP/AP, RPAD, DVCCd,
    vel. RP, AT, ET, AT:ET) y VD en mm (DVDd, DVDs, PLVDd, PLVDs), más
    `eco-efusion_pleural` (la regla de edema la usa). Bloques nuevos "Ecografía
    pulmonar" (multiselección, cerrado y desactivado por defecto) e
    "Interpretación diagnóstica".
*   **Unidades:** todas las velocidades en cm/s. El extractor convierte m/s →
    cm/s y reconoce `E Vel VM` (Mindray).
*   **Payload:** `datos_ecocardiografia` sin las 5 columnas deprecadas y con las
    8 de 8.7a-bis. `examen_clinico` suma `acvim_estadio`, `acvim_origen`,
    `mine2_puntaje`, `mine2_clasificacion`, `hp_clasificacion`, `hp_sospecha`,
    `hp_signos`, `hp_n_sitios`, `clasificacion_advertencias`, `morfo_aortica`,
    `morfo_pulmonar`, `eco_pulmonar_hallazgos`.
*   **Tests:** `node --test tests/clasificacion.test.mjs` (31 casos, corre también
    en el CI `verificar.yml`). Prueba de humo del panel en jsdom sin errores. **No
    probado en navegador real.**
*   **n8n / Supabase:** sin cambios en 8.7b (el mapeo va en 8.7c).

### N. Sub-fase 8.7d — Correcciones previas al E2E (2026-10-01) — SIN E2E

Origen: el E2E del 2026-09-30 falló porque el `profesional_id` guardado en el
SPA ya no existía en Supabase (ejecución 2992 de n8n).

*   **Unidades (SPA + n8n):** todas las medidas lineales se muestran y se
    guardan en **mm** (antes las de Modo M iban en cm, por decisión del
    2026-09-28). El parser convierte cm → mm; `calcularIndicesEco` pasa a cm
    solo para calcular (Cornell, Devereux), así que los índices no cambian.
    `DVD/DVI = dvdd / dvid`. `datos_ecocardiografia` tenía 0 filas: no hubo
    datos que convertir. `CRITERIOS DE CLASIFICACION.md` pasa a v1.5.
*   **Validación del profesional (`app.js` §0.bis):** al arrancar se consulta
    `profesionales` con la clave publicable. Si el id no existe (o está
    inactivo) se descarta lo guardado y se abre el alta; si existe, se refresca
    lo guardado con los datos de la base (el informe usa `payload.profesional`);
    si la consulta falla, no se bloquea.
*   **Firma reemplazada (n8n, `MYVETE - Alta Profesional`):** al guardar un
    alta con una firma nueva, el workflow borra la anterior con `service_role`,
    solo si ningún profesional la sigue usando. `profesional.html` no cambia.
    Publicado y probado en producción con profesionales de prueba (ver
    `n8n/README.md`).
*   **Policies del bucket `firmas`:** eliminadas `firmas_delete_anon` y
    `firmas_update_anon`. Con la clave publicable solo se puede subir y leer.
*   **n8n (`lkOwTFmVTZu7EMoU`, sin activar):** ver `n8n/README.md`, 8.7d.
*   **Datos:** los 7 profesionales quedaron con la especialidad "Especialista
    en cardiología clínica UBA" (decisión de Marcelo); 4 firmas huérfanas
    borradas del bucket (copia local en
    `.secrets/backup-firmas-huerfanas-2026-10-01/`, fuera de Git).
*   **Tests:** `node --test tests/clasificacion.test.mjs` (35 casos: se suman el
    parser en mm y los índices). Prueba de humo en jsdom de `index.html` y
    `profesional.html`. **No probado en navegador real.**
*   **Pendiente:** E2E de ingesta (lo corre Marcelo, con el SPA de 8.7d ya
    desplegado).

---

### O. Sub-fase 8.7f — Correcciones posteriores al E2E (2026-10-02) — SIN E2E

E2E del 2026-10-02 (ejecución 3050): atención y eco guardadas en Supabase, mail enviado, pero el PDF **no** quedó en Drive (403 por cuota de Google) y nada lo avisó. Detalle del workflow en `n8n/README.md` (Sub-fase 8.7f).

*   **n8n (`lkOwTFmVTZu7EMoU`, despublicado, versionCounter 43, 37 nodos):** reintentos en los 4 nodos de Drive; verificación del mail (id de Gmail + rebote inmediato); nodo `Verificación final`; el Google Doc solo se borra si se envió el mail y se guardó el PDF; alerta por mail si el PDF no quedó en Drive; la planilla marca `FALLO` y explica el motivo en `observaciones`.
*   **SPA:** el intervalo del tratamiento crónico es un desplegable de 15 opciones sin default (`OPCIONES_INTERVALO` en `app.js`); el PDF del eco se extrae solo al elegir el archivo (se quitó el botón "Extraer datos del PDF"); la ecografía pulmonar se activa al abrir el bloque (se quitó la casilla "Activar"). De 8.7e: botón "Eliminar" / "Rehacer" por fila de medicación.
*   **Sin validar:** los cambios de n8n no corrieron nunca (el E2E lo hace Marcelo). Los del SPA se probaron en Chrome contra un servidor local.

### P. Sub-fase 8.7g — Alerta de fallo de mail + rebote hasta 10 minutos (2026-10-02) — SIN E2E

Solo n8n (`lkOwTFmVTZu7EMoU`, despublicado, versionCounter 44, 42 nodos). Detalle en `n8n/README.md` (Sub-fase 8.7g).

*   **Alerta de fallo de mail:** si Gmail no aceptó el envío o el mail rebotó, sale un mail a `titular@example.com` e `clinica@example.com` ("El informe NO se pudo enviar al tutor"). Tutor sin email no dispara la alerta.
*   **Rebote:** la búsqueda del rebote se repite cada 20 s hasta 10 minutos desde el envío (antes, una sola vez a los 20 s). Con rebote corta en el acto y marca `FALLO`; sin rebote en 10 minutos, el mail se da por entregado.
*   **Efecto:** con tutor con email y sin rebote, la ejecución dura unos 10 minutos y la fila de la planilla aparece recién al final. La respuesta al SPA no cambia (sale antes).
*   **Sin validar:** el loop y la alerta no corrieron nunca en n8n; la lógica de los nodos Code se probó localmente con los datos de la ejecución 3050.
*   **Cuenta de Google (auditoría del 2026-10-02):** ver `n8n/README.md`, Sub-fase 8.7g.
*   **Reemplazado en 8.7h:** la ventana de 10 minutos pasó a 2 (Sección Q).

### Q. Sub-fase 8.7h — Rebote a 2 minutos + validación del e-mail (2026-10-02) — SIN E2E

Decisiones de Marcelo sobre el análisis del loop: ventana de 2 minutos y validar el e-mail antes de enviar, en el SPA y en n8n. Detalle en `n8n/README.md` (Sub-fase 8.7h).

*   **n8n (`lkOwTFmVTZu7EMoU`, despublicado, versionCounter 45, 43 nodos):** la ventana del rebote baja de 10 a 2 minutos (unas 6 vueltas); si Gmail no aceptó el mail, el loop se saltea; la búsqueda del rebote corta en la primera vuelta con un error que no se resuelve reintentando (400, 401, 403 sin cuota) y a los 3 fallos seguidos con uno pasajero (cuota, 5xx), y la planilla anota "no se pudo verificar el rebote". Un e-mail mal formado no se envía y dispara la alerta de fallo de mail.
*   **SPA:** al enviar, un e-mail del tutor mal formado (regla `algo@algo.algo`, `EMAIL_VALIDO` en `app.js`) muestra un aviso y no envía. Vacío se sigue permitiendo (tutor sin e-mail).
*   **Efecto:** con tutor con e-mail y sin rebote, la ejecución dura unos 2 minutos.
*   **Sin validar:** los cambios de n8n no corrieron nunca en n8n (lógica probada localmente, 13 casos). El del SPA se probó en Chrome contra un servidor local, sin profesional identificado: se verificó que el e-mail mal formado frena el envío y que el válido pasa al control siguiente; no se llegó al POST.

### R. Sub-fase 8.7i — Desplegables, medicación en Indicaciones y diagnóstico de lista (2026-10-03) — SIN E2E

SPA (`interface/`) y dos tablas nuevas en Supabase. No se tocó n8n: las claves del payload son las mismas.

*   **Intervalo:** `OPCIONES_INTERVALO` pasa a 14 opciones, sin default. Salen "Lun, Mierc y Vier cada 12 hs", "Lun, Mierc y Vier cada 24 hs" y "Lunes y Jueves"; entran "Lun, Mie y Vie solo dosis nocturna" y "Lun y Jue solo dosis nocturna". Un intervalo viejo que venga precargado se sigue mostrando como opción propia.
*   **Motivo de la consulta:** desplegable de 16 opciones más "Otro" (`CATALOGO_EXAMEN.motivo`), default "Soplo detectado en consulta". Antes era texto libre. Con "Otro" aparece un campo de texto y viaja lo que se escriba ahí (si queda vacío, viaja "Otro"). Sigue viajando en `examen_clinico.motivo`. Se corrigieron "Ascitis" y "Disritmia".
*   **Medicación en Indicaciones:** la lista de "Tratamiento crónico" se muestra otra vez debajo del texto de indicaciones, con agregar, editar y eliminar / rehacer. Es una sola lista: `espejarMedicacion()` copia cada cambio a la otra. Al payload va una sola vez (`payload.medicacion`).
*   **MINE 2:** solo en B1/B2 (ya era así desde 8.7b). Se agregó la razón a `CRITERIOS DE CLASIFICACION.md` (v1.6), el texto en pantalla para C/D y un test.
*   **Diagnóstico de lista:** desplegable de 42 opciones en 9 grupos (`DIAGNOSTICOS_INTERPRETACION`), dentro de "Interpretación diagnóstica", selección única, vacío por defecto. En el payload va en `examen_clinico.diagnostico`, en el primer renglón, antes del dictado (decisión de Marcelo: se queda en esa clave, sin tocar n8n ni Supabase). Para enviar alcanza con uno de los dos. El dictado ("Diagnóstico (dictado)") se movió adentro de la sección, pegado al desplegable.
*   **Supabase:** tablas nuevas `descripciones` y `patrones` para el sistema de aprendizaje futuro (`supabase/migrations/20261003_descripciones_patrones.sql`, ejecutada por la API de administración). RLS habilitado sin políticas. Hoy nada las escribe.
*   **Tests:** `node --test tests/clasificacion.test.mjs` (36 casos).
*   **Sin validar:** probado en Chrome contra un servidor local, sin profesional identificado (no se llegó al POST). El E2E lo hace Marcelo. No se revisó cómo queda en el informe el diagnóstico de dos renglones.

### S. Sub-fase 8.7k — Constantes primero, anamnesis sin diagnóstico, FR "Eupneico" y clasificación sin leyenda (2026-10-04) — SIN E2E

SPA (`interface/`) y n8n (`lkOwTFmVTZu7EMoU`). No se tocó Supabase: las claves del payload son las mismas.

*   **Constantes primero:** FC, FR + tipo, PAS, PAM, PAD y Mucosas quedan juntas bajo el subtítulo "Constantes fisiológicas", arriba de "Examen clínico" (soplos, sensorio, pulso femoral, etc.). Antes la presión arterial estaba al final, después de "Interpretación diagnóstica", y Mucosas entre los desplegables del examen. Solo cambia el orden en pantalla.
*   **Anamnesis sin diagnóstico:** aviso fijo bajo el campo ("No incluir el diagnóstico: se carga más abajo, en \"Interpretación diagnóstica\""). No bloquea el envío. En n8n, el system prompt de `IA - Estructurar Anamnesis` pide `diagnostico_sugerido` siempre en null y que el diagnóstico no entre en `resumen_anamnesis`.
*   **FR:** el tipo de respiración arranca en "Eupneico" (antes "Polipnea"), para todos los pacientes. El número sigue en 20.
*   **Clasificación sin leyenda:** `Preparar Datos para PDF` ya no agrega "(indicado por el profesional)" al estadio ACVIM cuando `acvim_origen = 'manual'`. Sale solo el valor.
*   **n8n:** PUT con el workflow despublicado (`active: false` antes y después). Backups `n8n/workflow_B.pre-8.7k.json` y `n8n/workflow_B.post-8.7k.json`.
*   **Tests:** `node --test tests/clasificacion.test.mjs` (36 casos).
*   **8.7l (mismo día):** `Esperar rebote` vuelve a decir `unit: seconds` y `Buscar rebote inmediato`, `method: GET`. Son los valores por defecto que el editor de n8n no escribe; no cambia el comportamiento. Backups `n8n/workflow_B.pre-8.7l.json` y `post-8.7l.json`.
*   **8.7m (mismo día):** `patrones` con `UNIQUE NULLS NOT DISTINCT (patologia, grupo, subgrupo, opcion)` y patologías en minúsculas (`supabase/migrations/20261004_patrones_unique_minusculas.sql`; la tabla estaba vacía, así que no cambió ninguna fila). Duplicado probado con y sin `subgrupo`, dentro de transacciones con rollback: falla con 23505. En n8n, `method: GET` explícito en `Exportar PDF (autenticado)` y `Buscar colisiones PDF` (backups `pre-8.7m` / `post-8.7m`). Sin CHECK en `patrones` y sin nadie que escriba las tablas todavía (decisión de Marcelo: queda para 8.1 / 8.2).
*   **8.7n (mismo día):** las patologías de `patrones` van en MAYÚSCULAS (`MMVD`, `CMD`, …), no en minúsculas como dejó 8.7m; los grupos siguen en minúsculas. Solo documentación (`supabase/schema.sql`): la tabla está vacía y no se tocó Supabase. El código que escriba `patrones` (8.1 / 8.2) tiene que normalizar `patologia` a mayúsculas; sin CHECK, la base no lo fuerza.
*   **Sin validar:** el SPA se probó en Chrome contra un servidor local, sin profesional identificado (no se llegó al POST). Los cambios de n8n no corrieron: el E2E lo hace Marcelo.
*   **8.7o (2026-10-05):** advertencia en el encabezado de la migración de 8.7m (re-ejecutarla con `patrones` cargada pasaría las patologías a minúsculas). E2E sintético con el payload `TEST-E2E-87O`, sin email: ejecución 3090 `success`, atención y eco guardados, PDF en Drive, fila `OK` en el índice. Workflow despublicado al terminar y filas de prueba borradas de Supabase. No cubrió el loop de rebote, la alerta de mail ni nada del SPA. Detalle en `n8n/E2E-8.7o.md`.
*   **8.7p (2026-10-05) — SIN E2E:**
    *   **Corrección del dominio del e-mail del tutor.** Si el dominio está a una sola letra de exactamente uno de los 13 corregibles (`gmail.com`, `hotmail.com`, `outlook.com`, `yahoo.com`, `live.com`, `icloud.com` y variantes `.com.ar` / `.es`), se corrige solo: `juan@gemail.com` → `juan@gmail.com`. Si no se puede deducir y el dominio no está en la lista de conocidos, queda como llegó. En el SPA (`revisarEmail` / `revisarEmailTutor` en `app.js`, Sección 1.bis) corre al precargar la filiación, al salir del campo y al enviar; muestra bajo el campo "E-mail corregido: …" o "Verificá el email del tutor: … no es un dominio conocido", y no frena el envío. Si el profesional vuelve a escribir el e-mail que se le corrigió, se respeta. En n8n, la misma función va copiada en `Preparar Datos para PDF`: el mail, el informe y la búsqueda de rebote usan el corregido. `Upsert Tutor` guarda el e-mail como llega, y n8n no avisa por un dominio desconocido.
    *   **Medicación, Fase 1** (`docs/AUTOFILL-TRATAMIENTO.md`): columna `atenciones_cardiologia.medicacion` (`jsonb`, `supabase/migrations/20261005_medicacion.sql`); `Insert Atención Cardiología` guarda `payload.medicacion` sin las filas sin nombre de fármaco (`[]` si no hay); el informe suma la sección TRATAMIENTO después de INDICACIONES, una línea por fármaco: `- Pimobendan - 5 mg - Cada 12 hs (Nueva)`.
    *   **Rebote:** sin cambios. Se releyó el workflow vivo: busca `Delivery Status Notification (Failure)` cada 20 s durante 2 minutos y no mira los `(Delay)`.
    *   **n8n:** PUT con el workflow despublicado (`active: false` antes y después, versionCounter 75 → 76); cambian solo esos 2 nodos. Backups `n8n/workflow_B.pre-8.7p.json` y `post-8.7p.json`; copia del nodo en `n8n/preparar_datos_pdf.8.7p.js`.
    *   **Tests:** `node --test tests/clasificacion.test.mjs tests/email.test.mjs` (93 casos; los de e-mail corren contra el SPA y contra la copia de n8n, y comprueban que sean iguales).
    *   **Verificado:** los 2 nodos, localmente con los datos de la ejecución 3090 (sin medicación ni e-mail, el informe sale idéntico al de antes); el insert con `medicacion`, en Supabase dentro de una transacción con rollback; el SPA, en Chrome contra un servidor local, sin profesional identificado. **Sin verificar:** nada de esto corrió en n8n; el E2E lo hace Marcelo (e-mail inexistente → alerta; e-mail válido → loop de 2 minutos).
*   **8.7q (2026-10-07) — SIN E2E** (respuestas P1-P6 de 8.7p):
    *   **Dominios propios (P1):** un dominio que no se parece a ninguno conocido (`clinica.vet`) ya no da aviso. El aviso "Verificá el email del tutor: … se parece a un dominio conocido, pero no es ninguno" queda para los que se parecen y no son deducibles (`gmeil.con`, `gmail.com.ar`, `hotmail.net`): estado nuevo `sospechoso` en `revisarEmail`; `desconocido` pasa a ser el dominio propio. "Se parece" = misma primera etiqueta que un proveedor corregible con otra terminación, etiqueta a una letra de la de un proveedor, o dominio entero a dos letras de un corregible; las dos últimas no corren para `live` (menos de 5 letras). La regla de corrección no cambió. En n8n va la misma función, sin efecto visible: ningún nodo avisa por un sospechoso.
    *   **E-mail en `tutores` (P2):** `Upsert Tutor` guarda el e-mail corregido. Lleva su propia copia de la función dentro del `jsonBody`, porque corre antes que `Preparar Datos para PDF`. `datos_filiacion` de la atención sigue guardando el e-mail como llegó.
    *   **Observación en el índice (P3):** `Registrar en Índice` agrega `Email corregido: X → Y` al final de `observaciones`.
    *   **TRATAMIENTO (P4):** el informe rotula solo `(Nueva)` y `(Modificada)`; los fármacos que continúan salen sin rótulo. En Supabase se sigue guardando `estado: 'continua'`.
    *   **`medicacion` (P5):** `not null default '[]'` (`supabase/migrations/20261007_medicacion_notnull.sql`). Las 4 atenciones que había estaban en NULL y quedaron en `[]`.
    *   **n8n:** PUT con el workflow despublicado (`active: false` antes y después, versionCounter 76 → 77); cambian solo esos 3 nodos. Backups `n8n/workflow_B.pre-8.7q.json` y `post-8.7q.json`; copias en `n8n/preparar_datos_pdf.8.7q.js` y `n8n/upsert_tutor.8.7q.js`.
    *   **Tests:** `node --test tests/clasificacion.test.mjs tests/email.test.mjs` (151 casos; los de e-mail corren contra el SPA y contra las dos copias de n8n, y comprueban que las tres sean iguales).
    *   **Verificado:** las dos expresiones, localmente con el motor de expresiones de n8n; el nodo Code, con el payload de `E2E-8.7o`; la migración, con un `select` (0 NULL, `is_nullable = NO`); el SPA, en Chrome contra un servidor local (`@clinica.vet` sin aviso, `@gmial.com` corregido con aviso, `@gmeil.con` con aviso). **Sin verificar:** nada de n8n corrió en la nube; el E2E lo hace Marcelo (un fármaco + un e-mail con typo).
*   **8.7r (2026-10-07) — SIN E2E** (respuestas P1-P6 de 8.7q):
    *   **Dominio sospechoso en el índice:** `Registrar en Índice` agrega `Verificar email: dominio parecido a uno conocido` a `observaciones`.
    *   **`datos_filiacion`:** `Insert Atención Cardiología` guarda en `datos_filiacion.tutor.email` el e-mail que devolvió `Upsert Tutor` (el corregido). Sin e-mail en el payload, queda como llegó.
    *   **Proveedores reales:** 11 dominios más en `DOMINIOS_EMAIL_VALIDOS` (`yahoo.com.co`, `yahoo.com.pe`, `yahoo.com.ve`, `yahoo.cl`, `outlook.cl`, `outlook.com.br`, `outlook.pt`, `hotmail.cl`, `hotmail.com.br`, `live.com.mx`, `live.com.pt`), en el SPA y en las dos copias de n8n. La lista sale de memoria, no de una fuente consultada.
    *   **Decidido sin cambios:** n8n corrige siempre (no hay marca de "no corregir"); `live.com` sigue entre los corregibles; el `UNIQUE` de `tutores.email` queda como está.
    *   **n8n:** PUT con el workflow despublicado (`active: false` antes y después, versionCounter 77 → 78); cambian 4 nodos. Backups `n8n/workflow_B.pre-8.7r.json` y `post-8.7r.json`; copias en `n8n/preparar_datos_pdf.8.7r.js` y `n8n/upsert_tutor.8.7r.js`.
    *   **Tests:** 163 casos, todos pasan.
    *   **Verificado:** las expresiones, localmente con el motor de expresiones de n8n; el SPA, en Chrome contra un servidor local (`@yahoo.com.co`, `@outlook.cl` y `@live.com.mx` sin aviso). **Sin verificar:** Sheets y Supabase, que dependen del E2E de Marcelo.
*   **8.7s (2026-10-07) — SIN E2E:**
    *   **`live.com.uy`** en `DOMINIOS_EMAIL_VALIDOS`, en el SPA y en las dos copias de n8n (PUT con el workflow despublicado, versionCounter 78 → 79; backups `pre-8.7s` / `post-8.7s`). Tests: 166 casos.
    *   **`descripciones` y `patrones` (solo documentación, sin tocar Supabase):** `patologia` en MAYÚSCULAS, `grupo` y `subgrupo` en minúsculas; sin CHECK (texto libre); normaliza el código que escribe; `patologia` y `grupo` son entidades distintas y no se unifican. Las va a escribir n8n en 8.1 / 8.2 (`docs/APRENDIZAJE-DESCRIPCIONES-PATRONES.md`). Nada implementado.
*   **8.7t (2026-10-07) — solo documentación:** decisiones de 8.1 / 8.2 en `docs/APRENDIZAJE-DESCRIPCIONES-PATRONES.md`: `payload.descripciones` como arreglo de `{ grupo, subgrupo, opcion, orden }` (una fila por elemento); normalización completa (mayúsculas/minúsculas, espacios al borde, acentos, espacios internos) y `opcion` en minúsculas; patrones, `frecuencia` y `confianza` en dos fases (a mano o desde perfiles, después aprendizaje); corrección ortográfica con disclaimer. El doc separa lo decidido de lo propuesto por CODE y de lo que falta definir. **Hallazgo:** los perfiles y los botones rápidos no están en Supabase (`PERFILES_BASE` + localStorage) y no traen patología ni opciones, así que hoy no hay de dónde sacar los patrones de la Fase 1. Sin cambios en el SPA, n8n ni Supabase.
*   **8.7u (2026-10-07) — documentación + una columna:**
    *   **Supabase:** columna `patrones.origen` (`text`, default `'manual'`, admite NULL, sin CHECK; valores `manual` / `aprendido`), `supabase/migrations/20261007_patrones_origen.sql`, ejecutada por la API de administración. La tabla estaba vacía. Verificado con un `select` a `information_schema`: 9 columnas.
    *   **Decisiones documentadas** en `docs/APRENDIZAJE-DESCRIPCIONES-PATRONES.md`: un fallo al guardar las descripciones sigue de largo y alerta, como el eco; los patrones de la Fase 1 se cargan a mano, sin esperar a 8.2; la patología se autocompleta si hay datos y si no queda vacía; `opcion` se corrige automáticamente y va solo en minúsculas; en los textos largos solo se avisa; `orden` es la posición dentro del grupo; insert único; `confianza` de 0 a 1 (atenciones con la opción / atenciones de la patología). El aprendizaje activo va en 8.2.
    *   **Reparto 8.1 / 8.2:** tabla en la sección 0 del doc. Solo el aprendizaje activo en 8.2 es decisión de Marcelo; el resto del reparto es propuesta de CODE.
    *   **Sin implementar:** nada en el SPA ni en n8n. Falta, entre otras cosas, la columna para la patología en `atenciones_cardiologia` y definir de dónde se autocompleta.
*   **8.7v (2026-10-08) — solo documentación:** se registran en `docs/APRENDIZAJE-DESCRIPCIONES-PATRONES.md` las respuestas de Marcelo a las 9 preguntas de 8.7u, que estaban en el chat y no en el repo. Tabla resumen al principio del doc.
    *   **CONFIRMADA:** P4 (los patrones iniciales se cargan a mano y la lista la pasa Marcelo; la lista todavía no llegó).
    *   **Respondidas, falta el OK final de Marcelo (CONFIRMAR):** P1 columna `patologia` en `atenciones_cardiologia`; P2 la patología se autocompleta si hay datos (falta la fuente); P3 `opcion` sale de un desplegable; P5 `opcion` se normaliza entera; P6 en textos largos solo se avisa (falta la lista de comparación); P7 `orden` dentro del grupo; P8 `origen` NOT NULL + CHECK; P9 sirve la tabla de reparto 8.1 / 8.2.
    *   **Migraciones NO ejecutadas:** `atenciones_cardiologia.patologia` y el CHECK / NOT NULL de `patrones.origen` esperan el OK. Sin archivos en `supabase/migrations/`. Sin cambios en Supabase, el SPA ni n8n.
    *   **Para resolver con el OK:** P5 choca con la decisión de 8.7u (`opcion` solo en minúsculas, conservando acentos y espacios); con el desplegable de P3 la corrección automática de `opcion` puede quedar sin objeto; el SQL de P8 trae el CHECK pero no el NOT NULL.
*   **8.7w (2026-10-08) — dos cambios de estructura + documentación. SIN E2E:**
    *   **Supabase** (`supabase/migrations/20261008_patologia_origen.sql`, por la API de administración, en una transacción): columna `atenciones_cardiologia.patologia` (`text`, admite NULL; P1) y `patrones.origen` NOT NULL + CHECK `patrones_origen_check` (`manual` / `aprendido`; P8). Verificado con un `select`: `patologia` existe y está en NULL en las 4 atenciones (42 columnas); `origen` es `NOT NULL` con default `'manual'` y el CHECK está; `patrones` sigue vacía. Nada escribe todavía `patologia`.
    *   **Respuestas P1-P9 confirmadas** en `docs/APRENDIZAJE-DESCRIPCIONES-PATRONES.md`. Cambian respecto de 8.7v: P3 (`opcion` mixta: desplegable + texto libre), P4 (los patrones iniciales se forman con los datos de los profesionales) y P5 (`opcion` es el texto que se muestra: minúsculas, con acentos, sin guiones bajos). P2: ACVIM B → `MMVD`, HTP → `HP`, más de una → todas, si no → vacío. P6: la IA detecta los errores por semántica. P7: `orden` reinicia por grupo. P9: OK al reparto 8.1 / 8.2.
    *   **Queda sin definir** (detalle en el doc): cómo se guardan varias patologías en una columna `text`; `HP` no está entre las 19 previstas (figura `HIPERTENSION_PULMONAR`); ACVIM C y D; qué significa P4 para la carga de la Fase 1; los espacios de más en `opcion`; de dónde salen las opciones "de los perfiles" (hoy no las traen); qué IA revisa los textos largos y en qué momento.
    *   **Sin cambios** en el SPA ni en n8n. Workflow sin republicar.
*   **8.7x (2026-10-08) — un cambio de estructura + documentación. SIN E2E:**
    *   **Supabase** (`supabase/migrations/20261008_patologia_array.sql`, por la API de administración): `atenciones_cardiologia.patologia` pasa de `text` a `text[]`. Verificado con un `select`: tipo `ARRAY` (`_text`), admite NULL, las 4 atenciones siguen en NULL, 42 columnas. Nada la escribe todavía.
    *   **Respuestas a las 7 preguntas de 8.7w** en `docs/APRENDIZAJE-DESCRIPCIONES-PATRONES.md`: varias patologías en un arreglo; la de HTP es `HIPERTENSION_PULMONAR` (no `HP`) y sale de los valores del criterio de clasificación de HP; no hay carga inicial de patrones; a `opcion` se le quitan los espacios al borde y se colapsan los repetidos; los perfiles los van guardando los profesionales a medida que se usa el sistema; la IA que revisa los textos largos es la de n8n (OpenAI).
    *   **Queda sin definir** (detalle en el doc): con qué valor de `hp_clasificacion` (`baja` / `intermedia` / `alta`) se anota `HIPERTENSION_PULMONAR`; si ACVIM C y D dan `MMVD`; qué campos suma un perfil para prellenar opciones (hoy no trae `grupo`, `subgrupo` ni `opcion`); dónde ve el profesional el aviso de los textos largos, dado que la IA de n8n corre después del envío.
    *   **Sin cambios** en el SPA ni en n8n. Workflow sin republicar.

## 🟡 2. TRABAJO EN PROGRESO (Evolución Actual)

**Actualización 2026-09-23:**

- `lkOwTFmVTZu7EMoU` está hoy `active: false`: se despublica entre pruebas y se publica para validar.
- El trabajo en curso es la validación E2E del Sprint 8.0 (Sección L).
- El párrafo siguiente es el estado al 2026-09-13.

**Sprint 6 — publicado como producción (2026-09-13, ver Secciones J.5 y J.6).** El workflow `lkOwTFmVTZu7EMoU` (29 nodos) quedó `active: true` en el path `ingesta-filiacion`, recibiendo el tráfico del SPA. Fixes 1, 2, 5, 6→7 completos; Pruebas E2E A, B1, B2 (Sprint 6) y limpia/forzada (epr + gap H7) **todas exitosas**; residuos de Supabase limpiados (Drive/Sheets pendiente de Marcelo, ver J.4 y J.6). `epr`/`tiempo_eyectivo` se persisten; fallo de insert del eco ahora genera alerta propia. Workflow CORE (`5gGWXOjY2BBOAfuw`) queda como backup, sin tocar, hasta validar 3-7 días de tráfico real. Falta: Fix 3 (confirmar Gmail INFOACIVET), Fix 8 (validación de obligatorios), sección ECG, validación en real con tráfico real (con Marcelo) y recién entonces borrar CORE.

---

## 🔴 3. PENDIENTES PRÓXIMOS

0. **Prueba E2E real con el bookmarklet contra MyVete** (con un paciente real, en navegador) — lo único de la cadena Supabase que falta validar. La prueba sintética (Sección G) ya confirmó que el pipeline backend completo funciona.
0.1. **Housekeeping menor:** borrar o renombrar la credencial n8n vieja (`oE2InT94nrwQQmcX`, apikey publicable, ya sin uso); limpiar los índices UNIQUE duplicados en `tutores.email` y `mascotas(tutor_id,nombre)` (ver `supabase/schema.sql`).

1. **Confirmar visualmente el renderizado de `borrador_medico`:** repetir la prueba manual de dictado en `http://localhost:8080/interface/index.html` y verificar que `#bloque-resumen` se muestre y `#resumen-clinico-texto` traiga el objeto formateado (el fix de `mostrarBorradorMedico()` quedó aplicado pero sin confirmación visual en esta sesión).
2. **Bookmarklet de Filiación — cobertura de casos borde del tutor:** la extracción ya está validada E2E (ver Sección 1.E) contra un paciente con los 3 campos completos. Falta probar al menos un caso con datos de contacto incompletos (p. ej. paciente sin email cargado) para confirmar que el fallback a `null` por campo individual funciona sin romper la extracción de los otros dos campos.
3. **Persistencia del borrador de IA:** el workflow de n8n todavía no reenvía `borrador_medico` ni el payload original a un destino final (Sheets/Supabase/orquestador real) — solo lo devuelve en la respuesta HTTP.
4. **Botón "Confirmar y enviar a MyVete"** en `#bloque-resumen`: falta el `postMessage` que confirme el borrador editado de vuelta al bookmarklet.
5. **Implementación de la Sección C en SPA (Estudios Complementarios):** Maquetado de métricas de Ecocardiograma, Electrocardiograma y Observaciones de Estudios en `index.html` y `app.js`.
6. **Sincronización de Handshake (`PostMessage`):** Protocolo de confirmación de carga de la ventana flotante con el Bookmarklet de MyVete (Sección 5 de `INFORME-ARQUITECTURA-MYVETE-V2.7.md`).
7. **Control de Versiones (Git):** resuelto — archivo de conflicto de sincronización eliminado, cambios de V4.9 consolidados en el commit `762454b`. Falta confirmar remoto (todavía no configurado/pusheado).
8. **Presión arterial — textos del PDF (2026-12-30):** `comentarios` y `conclusions` se guardan en `datos_presion` y no se muestran. Unificarlos en una sección de interpretación diagnóstica (o similar) del informe.
9. **Presión arterial — sugerencias (2026-12-30):** definir PAS/PAM/PAD para especies distintas de canino y felino, o cuando falta la especie. Hoy quedan sin sugerencia.
10. **Presión arterial — columnas viejas (2026-12-30):** eliminar `pas`/`pam`/`pad` de `atenciones_cardiologia` después de verificar la v87, con respaldo y autorización. Las 8 atenciones con valores ahí son de prueba: no se copian y se limpian al final del proyecto (decisión de Marcelo, 2026-12-30).
11. **Manual de instrucciones para profesionales (2026-12-30):** explicar, entre otras cosas, cómo cambiar la selección de imágenes de eco antes de enviar, y que elijan solo las que van al informe.
12. **Imágenes de eco — parecido entre capturas (2026-12-30):** confirmar el límite `ECO_UMBRAL_PARECIDO` con más PDFs de Mindray; los únicos pares con y sin medidas vistos son de un solo estudio. Se inspeccionó otro Mindray (Vetus E7): 9 capturas distintas, parecido máximo 6,5 %, sin repetidas; el 30 % se mantiene, pero falta otro estudio con repetidas.
13. **Lectura del PDF de eco (2026-12-30):** el panel tiene campo pero no lee FE Simpson (`FE(A4C)`), volúmenes y gasto cardíaco Teichholz, ni VP/AP. Antes, confirmar con Marcelo que el VP/AP del equipo es el mismo que el del panel.
14. **Limpieza al cierre del proyecto:** datos de prueba (Supabase, Drive, planilla), archivos temporales viejos y PDFs de prueba. Requiere autorización.
15. **Latido de Supabase:** falló el 2026-12-28 por el Host de la credencial, que Marcelo ya corrigió. Verificar la corrida del 2026-12-31 a las 9:00.
16. **Anexos livianos (v89, 2026-12-30, commit 7a9fa31):** monitorear más EKG con 16 colores. De 132 PDF reales, 3 hojas de VFC traían otros colores: pasan solas a 256 y el panel avisa. Falta una prueba real de punta a punta con la v89.
17. **Firma de 1024 px — hecho (2026-12-31):** las 8 firmas del bucket se reemplazaron por su versión de 1024 px, con el mismo nombre. Originales en `RESPALDOS/MYVETE_firmas_pre_compresion_20261231`. Falta verlo en un envío real.
18. **Limpieza al cierre:** sumar la carpeta `Downloads/comparacion_optimizacion` (tiene nombres de pacientes).
19. **Firmas con fondo limpio — hecho (2026-12-31):** a "Profesional Prueba A" se le quitó el papel marrón y a "Profesional Prueba B" el borde negro. Mismo nombre, tamaño en píxeles y URL. Versiones previas en `RESPALDOS/MYVETE_firmas_pre_edicion_20261231`. Falta verlas en un envío real.
20. **Limpieza al cierre — perfil duplicado (2026-12-31):** queda vigente `d81595e9…` (M.N. 7356 / M.P. 10087, activo). `bafc31ba…` está inactivo y sin atenciones, EKG ni presión: borrarlo al cierre, con su firma `783fe9a0….png`, previa autorización.
21. **Banco de frases por etiquetas (pedido por Marcelo, 2026-12-31) — sin implementar:**
    *   **Qué es:** un banco común para todos los profesionales, guardado en Supabase, con frases base del sistema y frases que agregan los profesionales.
    *   **Por sección:** cada frase pertenece a un solo campo (diagnóstico, cada válvula, anamnesis, examen clínico, observaciones, indicaciones/tratamiento, etc.) y solo se ofrece ahí.
    *   **Guardar:** cada campo con dictado o redacción lleva un botón "Guardar en banco de frases", que pide una etiqueta que empieza con ":" (ej. `:vm`, `:cmv`, `:cmv1`). Si la etiqueta ya existe en esa sección, avisa.
    *   **Usar:** al escribir ":" en el campo se despliegan las etiquetas de esa sección, filtradas a medida que se escribe. Al elegir una se completa la frase, que después se puede editar.
    *   **Dictado:** tiene que ser compatible con el dictado por voz.
    *   **Objetivo:** convertir lo usado en una consulta en una plantilla reutilizable (base para la formación de perfiles, 8.2).

### Prueba real v89 con gato (2027-01-01) — informe OK, guardado en Supabase sin validar

**Verificación de solo lectura (ejecución 4219 de n8n):**

*   **Guardado: falló.** `Upsert Tutor` dio 409: el mail de prueba ya era de otro tutor (`tutores_email_unique`). En cascada no se guardaron mascota, atención, eco, EKG ni presión. Es lo esperable al reutilizar un mail de prueba, no un bug. El tutor anterior no fue pisado; sin tablas ni buckets nuevos.
*   **Aviso del fallo: funcionó.** `FALLO` en la planilla y mail de alerta. n8n igual marca la ejecución como `success`.
*   **Informe: OK.** PDF en Drive `APELLIDO PRUEBA ENERO 2027`, 570 KB (Marcelo quitó 3 imágenes de eco), con la firma nueva. Anexos en orden: presión, EKG, eco (1 / 1 / 7 hojas). Mail enviado, sin rebote en unos 2 minutos.
*   **Lo que esta prueba no valida:** la corrección de la aorta (aorta, AI y AI/Ao llegaron vacías), ni el EKG felino ni la indexación en gato: el eco y el EKG eran de un perro.
*   **InCardioDuo / InPulse (aclaración de Marcelo):** InPulse es la marca del equipo. InCardioDuo era el software anterior (reporte como foto) y ahora se usa InPulse ONE. Por eso la hoja dice "InPulse - Animal Health" aunque el panel detecte el formato InCardioDuo: es consistente. El archivo se cargó a propósito, y el panel lo reconoció y adjuntó el trazado.

**Pendientes nuevos y ampliados (sin implementar):**

22. **Repetir la prueba con gato:** usar un mail propio no cargado (ej. `prueba.gato@example.com`) para validar el guardado completo en Supabase.
23. **Corrección de aorta y AI/Ao:** falta validarla en un envío real, con un PDF que traiga esos datos.
24. **Tutores con mail compartido:** un caso real (pareja, familia) hoy falla por `tutores_email_unique` y no se guarda la consulta. En septiembre se decidió mantener el mail único (Sección J.6): revisar la decisión y definir si se reutiliza, se actualiza o se avisa.
25. **n8n "success" con fallo interno:** evaluar si la ejecución debe marcar error cuando falla un insert, o si alcanza con la alerta actual (planilla + mail).
26. **Presión arterial en gato:** los valores sugeridos ya existen en el panel (150/135/95). Investigar por qué no aparecieron en la prueba. Pista: los valores enviados tenían desvíos, o sea que venían de un PDF de presión.
27. **Soplo en gato — hecho:** valores por defecto Sistólico / Basal izquierdo / 3/6. Al cambiar la especie, los campos con valor por defecto según la especie (soplo, presión escrita a mano, posición y ritmo del EKG manual) toman el de la nueva, aunque estuvieran editados (regla de Marcelo, 2027-01-01). La presión de un PDF se conserva.
    *   **Varios soplos (2027-01-01):** el foco no se repite. Cada soplo nuevo arranca en Sistólico 3/6 con el foco emparejado (Mitral/Tricuspídeo, izquierdo/derecho) o, si no hay pareja libre, sin foco. Al cambiar la especie se conserva la cantidad de renglones.
    *   **Perfiles clínicos (2027-01-01):** guardan la especie, las casillas del examen, todos los soplos, la anamnesis, FC y FR, la conclusión (ACVIM manual y diagnóstico), la descripción morfológica, los signos visuales de corazón derecho y la morfología de los flujos. No guardan datos del paciente ni del tutor, EKG, eco, presión, indicaciones ni medicación. Un perfil puede ser mínimo (dos datos) o salir de un paciente típico completo.
    *   **Para la etapa del manual de usuarios (ver 32):** incluir el criterio de armado de perfiles; está escrito en `docs/AUTOCOMPLETADO.md`, "Cómo se arma un perfil".
28. **Indexación en gato:** no aplicar la canina (LVIDDN, Ao indexado, Cornell, etc.). En la prueba se enviaron índices con paciente felino. Evaluar la alométrica felina (Häggström/Karsten) solo como referencia, no como cálculo automático.
    *   **Implementado en el panel (2027-01-01):** en gato no se muestran, cargan ni calculan los índices alométricos, ni la masa VI en g/m². Quedan masa VI (g, sin sumar 0,6 g), masa VI / peso (g/kg), EPR, AI/Ao, MVCF y LAVI (mL/kg), sin clasificación automática.
    *   **Vol. AI ESV:** el panel deja de usarlo en las dos especies. La columna `volumen_ai_esv_simpson` queda en la base, sin uso.
    *   **Masa VI / peso:** se guarda en `datos_ecocardiografia.masa_vi_peso` y sale en el informe (n8n v91, 2027-01-01). Falta validarla en un envío real.
29. **ACVIM felino (2020):** evaluar B1/B2/C/D, fenotipos y criterios propios de gato. No reutilizar los de MMVD canino.
30. **Especie distinta entre paciente y PDF** (ej. paciente gato, eco de perro): definir aviso o bloqueo con confirmación explícita.
31. **Medidas de eco faltantes (amplía el 13):** FE Simpson, volúmenes (VFD/VFS, volumen AI), gasto cardíaco y VP/AP.
    *   **VP/AP:** leerlo si viene en el PDF. Si no, permitir cargar las dos medidas en mm y calcular la relación, o cargarla a mano: a menudo el equipo no la calcula y lo hace el profesional.
    *   **Nota importante — posible solución:** un apartado del manual con indicaciones de manejo y reglas de normalización/estandarización en consulta, para favorecer el funcionamiento del SPA.
32. **Manual para profesionales (amplía el 11):**
    *   Faltan 6 definiciones: imágenes obligatorias/prohibidas, mínimo y máximo, si se usa InCardioDuo, quién cambia la firma, a quién avisar, y formato/capturas.
    *   Actualizar en el borrador 2 puntos ya resueltos en el código: InCardioDuo ahora adjunta el trazado, y la aorta está corregida (falta validarla, ver 23).
    *   Agregar el apartado de normalización/estandarización (ver 31).
33. **Limpieza al cierre (amplía 14, 18 y 20) — no borrar nada ahora:**
    *   Revisar 4 tutores del 9 al 14/9 con ID MyVete y sin atenciones: podrían ser reales.
    *   Confirmar si se borra la subcarpeta "Registro de informes".
    *   Siguen anotados: temporales, `comparacion_optimizacion`, `PRUEBA_TRAZADO_EKG`, el perfil inactivo `bafc31ba…` y los respaldos.
34. **Descripción morfológica (2027-01-01) — depurar y refinar, vinculado al ítem 21 (banco de frases por etiquetas):** distribución por válvula, opción mixta y textos.
    *   **n8n listo (v90, publicada el 2027-01-01):** imprime la sección en el informe y la guarda en la tabla `descripciones`. Panel publicado. Falta validarla en un envío real.
35. **Consulta anterior: falta la fuente de datos (2027-01-01).** El panel ya sabe precargarla (`precargarConsultaAnterior`, `app.js` Sección 11), pero nadie la llama: falta un webhook de n8n que devuelva la última atención del paciente con la forma del payload.
    *   **Definir antes:** cómo se identifica al paciente (ID MyVete, nombre y tutor) y cómo se protege ese acceso, porque devolvería datos clínicos y los webhooks actuales no piden autenticación.
36. **Valores por defecto por especie (2027-01-01):** falta la lista de Marcelo. Van en `DEFECTOS_EXAMEN_ESPECIE` (`app.js` Sección 9), hoy vacía.
