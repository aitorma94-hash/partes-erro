// Partes ERRO: rellenar los partes de trabajo en el móvil, pregunta a pregunta, dictando con el
// micrófono del teclado. Los datos se guardan solo en este móvil (localStorage); nada se envía.
"use strict";
(function () {
  const I = window.Interpretar, P = window.Partes;
  const CLAVE = "erro-partes-v1";
  const $app = document.getElementById("app"), $titulo = document.getElementById("titulo");

  // ------------------------------------------------------------------ datos (solo en el móvil)
  const vacio = () => ({ ajustes: {}, semanas: {}, diarios: [] });
  function valido(d) {
    return d && typeof d === "object" && typeof (d.ajustes || {}) === "object" &&
      typeof (d.semanas || {}) === "object" && Array.isArray(d.diarios || []);
  }
  function cargar() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE) || "null");
      return valido(d) ? Object.assign(vacio(), d) : vacio();
    } catch (e) { return vacio(); }
  }
  let datos = cargar();
  const guardar = () => localStorage.setItem(CLAVE, JSON.stringify(datos));
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

  const semanaDe = (clave) => (datos.semanas[clave] = datos.semanas[clave] || { dias: {} });

  // ------------------------------------------------------------------ utilidades de pantalla
  function el(etiqueta, atributos, ...hijos) {
    const e = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(atributos || {})) {
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : v);
    }
    for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) e.append(h instanceof Node ? h : String(h));
    return e;
  }
  const boton = (texto, alPulsar, clase = "") => el("button", { type: "button", class: "boton " + clase, onclick: alPulsar }, texto);
  function pintar(titulo, ...contenido) {
    $titulo.textContent = titulo;
    $app.replaceChildren(...contenido.flat().filter(Boolean));
    window.scrollTo(0, 0);
  }
  function aviso(texto) {
    const a = el("div", { class: "aviso", role: "status" }, texto);
    document.body.append(a);
    setTimeout(() => a.remove(), 3500);
  }

  // Navegación: el botón «atrás» del móvil vuelve a la pantalla anterior
  const pila = [];
  function ir(pantalla) { pila.push(pantalla); history.pushState({ n: pila.length }, ""); pantalla(); }
  function volver() { if (pila.length > 1) history.back(); else inicio(); }
  window.addEventListener("popstate", () => { if (pila.length > 1) pila.pop(); (pila[pila.length - 1] || inicio)(); });
  document.getElementById("atras").addEventListener("click", volver);

  // ------------------------------------------------------------------ preguntas de una en una
  // pasos(): lista de preguntas calculada con los datos de ahora (si dices que hay otra obra,
  // aparecen sus preguntas). Cada respuesta se guarda al pulsar Siguiente: nada se pierde.
  function asistente({ titulo, pasos, alTerminar, empezarEn }) {
    let i = 0;
    if (empezarEn) i = Math.max(0, pasos().findIndex((p) => p.id === empezarEn));
    const pintarPaso = () => {
      const lista = pasos();
      if (i >= lista.length) { guardar(); return alTerminar(); }
      const p = lista[i];
      const avanzar = () => { guardar(); i++; pintarPaso(); };
      const pie = el("div", { class: "pie" },
        boton("Atrás", () => { if (i > 0) { i--; pintarPaso(); } else volver(); }, "secundario"),
        boton("Ver resumen", () => { guardar(); alTerminar(); }, "secundario"));
      const cabecera = [el("p", { class: "progreso" }, `Pregunta ${i + 1} de ${lista.length}`),
        el("h2", { class: "pregunta", id: "pregunta" }, p.pregunta),
        p.ayuda ? el("p", { class: "ayuda" }, p.ayuda) : null];

      if (p.tipo === "sino" || p.tipo === "opciones") {
        const opciones = p.opciones || [["Sí", p.si], ["No", p.no]];
        return pintar(titulo, cabecera, el("div", { class: "opciones" },
          opciones.map(([texto, accion]) => boton(texto, () => {
            // «Sí, hay otra»: sus preguntas aparecen justo aquí, así que no se avanza
            if (accion && accion() === REPETIR) { guardar(); pintarPaso(); } else avanzar();
          }, "grande"))), pie);
      }
      const multilinea = p.tipo === "largo";
      const campo = el(multilinea ? "textarea" : "input", {
        id: "respuesta", class: "respuesta", "aria-labelledby": "pregunta", inputmode: "text",
        enterkeyhint: "next", autocomplete: "off", autocapitalize: "sentences", rows: multilinea ? 5 : null,
      });
      campo.value = p.leer() || "";
      const lectura = el("p", { class: "lectura", "aria-live": "polite" });
      const error = el("p", { class: "error", role: "alert" });
      const entender = () => {
        const t = campo.value.trim();
        if (!t || !p.entender) return { ok: true, valor: t };
        return p.entender(t);
      };
      const mostrar = () => { const r = entender(); lectura.textContent = r.ok && r.texto ? "Entendido: " + r.texto : ""; error.textContent = ""; };
      campo.addEventListener("input", mostrar);
      const siguiente = () => {
        const r = entender();
        if (!r.ok) { error.textContent = r.error; campo.focus(); return; }
        p.escribir(r.valor);
        avanzar();
      };
      if (!multilinea) campo.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); siguiente(); } });
      const hablar = Reconocer ? botonHablar(campo, multilinea, error) : null;
      pintar(titulo, cabecera, campo, hablar,
        el("p", { class: "microfono" }, hablar ? "Pulsa «Hablar», di la respuesta y mira lo que he entendido. También puedes escribir."
          : "Toca el micrófono 🎤 del teclado y habla."),
        lectura, error, boton("Siguiente", siguiente, "grande principal"), pie);
      mostrar();
      if (!hablar) campo.focus(); // con el botón Hablar no se abre el teclado: taparía la pantalla
    };
    pintarPaso();
  }

  // Botón «Hablar»: dictado de Chrome (Aitor, 08/12: su teclado Samsung no tiene micrófono).
  // Necesita internet; el audio lo procesa Google, como el dictado del teclado. Lo oído se escribe
  // en la casilla (en las largas se añade detrás) y se puede corregir a mano antes de seguir.
  const Reconocer = window.SpeechRecognition || window.webkitSpeechRecognition;
  const FALLOS_VOZ = {
    "not-allowed": "Falta el permiso del micrófono: toca el candado junto a la dirección → Permisos → Micrófono → Permitir.",
    "service-not-allowed": "Falta el permiso del micrófono: toca el candado junto a la dirección → Permisos → Micrófono → Permitir.",
    network: "Sin internet no puedo entender la voz. Escribe la respuesta o prueba cuando tengas cobertura.",
    "no-speech": "No te he oído. Pulsa «Hablar» y habla otra vez.",
    "audio-capture": "No encuentro el micrófono del móvil.",
  };
  function botonHablar(campo, añadir, error) {
    let escucha = null;
    const reposo = "🎤 Hablar";
    const b = boton(reposo, () => {
      if (escucha) { escucha.stop(); return; }
      const antes = añadir && campo.value.trim() ? campo.value.trim() + " " : "";
      escucha = new Reconocer();
      escucha.lang = "es-ES";
      escucha.interimResults = true;
      escucha.maxAlternatives = 1;
      escucha.onresult = (e) => {
        let t = "";
        for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
        campo.value = antes + t.trim();
        campo.dispatchEvent(new Event("input"));
      };
      escucha.onerror = (e) => { if (e.error !== "aborted") error.textContent = FALLOS_VOZ[e.error] || `No he podido escuchar (${e.error}).`; };
      escucha.onend = () => { escucha = null; b.textContent = reposo; b.classList.remove("escuchando"); };
      try {
        escucha.start();
        b.textContent = "🔴 Escuchando… (pulsa para parar)";
        b.classList.add("escuchando");
      } catch (e) { escucha = null; error.textContent = "No he podido abrir el micrófono."; }
    }, "grande hablar");
    return b;
  }

  // Tipos de respuesta que hay que entender
  const ENTENDER = {
    hora: (t) => { const h = I.hora(t); return h ? { ok: true, valor: h, texto: h } : { ok: false, error: "No he entendido la hora. Di, por ejemplo, «8 y media» o «4 de la tarde», o escribe 8:30." }; },
    numero: (t) => { const n = I.numero(t); return n !== null ? { ok: true, valor: I.formatoHoras(n), texto: I.formatoHoras(n) } : { ok: false, error: "No he entendido el número. Di, por ejemplo, «dos y media» o escribe 2,5." }; },
    material: (t) => { const m = I.material(t); return { ok: true, valor: m, texto: [m.cantidad, m.unidad, m.descripcion].filter(Boolean).join(" · ") }; },
  };
  const REPETIR = "repetir";
  // Entrada de la 2ª obra del día: «tres» después de salir a las 14:15 son las 15:00
  const entenderTrasAnterior = (salidaAnterior) => (t) => {
    const r = ENTENDER.hora(t);
    if (!r.ok || !salidaAnterior) return r;
    const valor = I.salidaReal(salidaAnterior, r.valor);
    return { ok: true, valor, texto: valor };
  };
  // Salida: se pasa a la tarde si hace falta (8:30 a «2 y cuarto» → 14:15) y se enseñan las horas
  const entenderSalida = (linea) => (t) => {
    const r = ENTENDER.hora(t);
    if (!r.ok) return r;
    const valor = I.salidaReal(linea.entrada || null, r.valor), h = I.horasEntre(linea.entrada || null, valor);
    return { ok: true, valor, texto: h ? `${valor} · ${I.formatoHoras(h)} h` : valor };
  };
  const campo = (obj, clave) => ({ leer: () => obj[clave] || "", escribir: (v) => { obj[clave] = v; } });

  // ------------------------------------------------------------------ inicio
  function inicio() {
    pila.length = 0; pila.push(inicio);
    if (!datos.ajustes.trabajador) return ajustes(true);
    const hoy = new Date(), clave = I.claveSemana(hoy), dia = P.diaDeFecha(hoy);
    const sem = datos.semanas[clave], t = P.totalesSemana(sem || { dias: {} });
    const nombreDia = dia ? P.DIAS.find(([k]) => k === dia)[1].toLowerCase() : null;
    pintar("Partes ERRO",
      el("section", { class: "tarjeta" },
        el("h2", {}, `Parte semanal · semana ${I.semanaISO(hoy)}`),
        el("p", { class: "dias" }, P.DIAS.map(([k, nombre]) => el("span", { class: sem && sem.dias[k] ? "hecho" : "" }, nombre.slice(0, 2)))),
        el("p", {}, `Llevas ${I.formatoHoras(t.trabajo)} h de trabajo y ${I.formatoHoras(t.viaje)} h de viaje.`),
        dia ? boton(`🎤 Rellenar hoy (${nombreDia})`, () => ir(() => rellenarDia(clave, dia)), "grande principal")
          : el("p", { class: "ayuda" }, "Hoy es fin de semana: elige el día en «Ver la semana»."),
        boton("Ver la semana y sacar el PDF", () => ir(() => semana(clave)), "grande")),
      el("section", { class: "tarjeta" },
        el("h2", {}, "Partes diarios"),
        el("p", {}, `${datos.diarios.length} guardados en este móvil.`),
        boton("🎤 Nuevo parte diario", () => ir(() => nuevoDiario()), "grande"),
        datos.diarios.length ? boton("Ver los partes diarios", () => ir(diarios), "grande") : null),
      boton("Ajustes y copia de seguridad", () => ir(() => ajustes(false)), "secundario"));
  }

  // ------------------------------------------------------------------ parte semanal
  function semana(clave) {
    const sem = semanaDe(clave), t = P.totalesSemana(sem);
    const lunes = P.fechaDeSemana(clave, 0), viernes = P.fechaDeSemana(clave, 4);
    const cambiar = (salto) => { const d = P.fechaDeSemana(clave, 0); d.setDate(d.getDate() + 7 * salto); const c = I.claveSemana(d); pila[pila.length - 1] = () => semana(c); semana(c); };
    const editar = (pregunta, clave2, ayuda) => ir(() => asistente({ titulo: "Semana", alTerminar: volver,
      pasos: () => [{ id: clave2, pregunta, ayuda, tipo: "texto", ...campo(sem, clave2) }] }));
    pintar(`Semana ${+clave.split("-S")[1]}`,
      el("div", { class: "fila-semana" }, boton("‹", () => cambiar(-1), "secundario"),
        el("p", {}, `Del ${P.fechaCorta(lunes)} al ${P.fechaLarga(viernes)}`), boton("›", () => cambiar(1), "secundario")),
      el("ul", { class: "lista" },
        el("li", { onclick: () => editar("¿Para qué empresa trabajas esta semana?", "empresa") },
          el("strong", {}, "Empresa contratante: "), sem.empresa || datos.ajustes.empresa || "sin poner"),
        P.DIAS.map(([k, nombre], i) => {
          const d = sem.dias[k];
          const resumen = d ? `${(d.lineas || []).map((l) => l.obra).filter(Boolean).join(", ") || "sin obra"} · ${I.formatoHoras(t.porDia[k].total)} h` : "Sin rellenar";
          return el("li", { onclick: () => ir(() => (d ? resumenDia(clave, k) : rellenarDia(clave, k))) },
            el("strong", {}, `${nombre} ${P.fechaCorta(P.fechaDeSemana(clave, i))}: `), resumen);
        }),
        el("li", { onclick: () => editar("¿Número de parte?", "n_parte", "Si no lleváis número, pulsa Siguiente.") },
          el("strong", {}, "Nº de parte: "), sem.n_parte || "sin poner"),
        el("li", { onclick: () => editar("¿Qué códigos usa la contrata?", "codigos", "Por ejemplo: E1 avisos, E2 mantenimiento… Sale abajo en el parte.") },
          el("strong", {}, "Códigos: "), sem.codigos || "sin poner")),
      el("p", { class: "totales" }, `Total: ${I.formatoHoras(t.trabajo)} h de trabajo + ${I.formatoHoras(t.viaje)} h de viaje = ${I.formatoHoras(t.total)} h · ${I.formatoHoras(t.km)} km`),
      boton("📄 Sacar el PDF de la semana", () => {
        if (!sem.empresa && datos.ajustes.empresa) sem.empresa = datos.ajustes.empresa;
        sacarPDF("parte_semanal.pdf", P.valoresSemanal(sem, clave, datos.ajustes), `Parte_semanal_${clave}.pdf`);
      }, "grande principal"));
  }

  function pasosDia(sem, dia, pedirEmpresa) {
    const d = (sem.dias[dia] = sem.dias[dia] || { lineas: [] });
    if (!d.lineas.length) d.lineas.push({});
    const pasos = [];
    if (pedirEmpresa) pasos.push({ id: "empresa", pregunta: "¿Para qué empresa trabajas esta semana?", tipo: "texto",
      leer: () => sem.empresa || datos.ajustes.empresa || "", escribir: (v) => { sem.empresa = v; } });
    d.lineas.forEach((l, k) => {
      const cual = d.lineas.length > 1 ? ` (obra ${k + 1})` : "";
      pasos.push(
        { id: `obra${k}`, pregunta: `¿En qué obra has estado${cual}?`, ayuda: "Por ejemplo: «Portal de Legutiano 42».", tipo: "texto", ...campo(l, "obra") },
        { id: `codigo${k}`, pregunta: "¿Código o número de presupuesto?", ayuda: "El que te pida la contrata. Si no hay, pulsa Siguiente.", tipo: "texto", ...campo(l, "codigo") },
        { id: `trabajo${k}`, pregunta: "¿Qué has hecho?", ayuda: "Corto: cabe en una línea del parte.", tipo: "texto", ...campo(l, "trabajo") },
        { id: `entrada${k}`, pregunta: "¿A qué hora has empezado?", tipo: "hora", ...campo(l, "entrada"),
          entender: entenderTrasAnterior(k ? d.lineas[k - 1].salida : null) },
        { id: `salida${k}`, pregunta: "¿A qué hora has terminado?", tipo: "hora", ...campo(l, "salida"),
          entender: entenderSalida(l) });
      if (!l.entrada || !l.salida) pasos.push({ id: `horas${k}`, pregunta: "¿Cuántas horas has hecho ahí?", tipo: "numero", entender: ENTENDER.numero, ...campo(l, "horas") });
    });
    if (d.lineas.length < P.FILAS_DIA) pasos.push({ id: "otra", pregunta: "¿Has estado en otra obra hoy?", tipo: "sino",
      si: () => { d.lineas.push({}); return REPETIR; }, no: () => {} });
    pasos.push(
      { id: "viaje", pregunta: "¿Cuántas horas de viaje?", ayuda: "Si no ha habido, pulsa Siguiente.", tipo: "numero", entender: ENTENDER.numero, ...campo(d, "viaje") },
      { id: "vehiculo", pregunta: "¿Qué vehículo has usado?", ayuda: "Matrícula o «furgoneta», «coche propio»…", tipo: "texto",
        leer: () => d.vehiculo || datos.ajustes.vehiculo || "", escribir: (v) => { d.vehiculo = v; } },
      { id: "km", pregunta: "¿Cuántos kilómetros?", ayuda: "Si no lo sabes, pulsa Siguiente.", tipo: "numero", entender: ENTENDER.numero, ...campo(d, "km") });
    return pasos;
  }

  function rellenarDia(clave, dia, empezarEn) {
    const sem = semanaDe(clave), pedirEmpresa = !sem.empresa;
    const nombre = P.DIAS.find(([k]) => k === dia)[1];
    asistente({ titulo: `${nombre} ${P.fechaCorta(P.fechaDeSemana(clave, P.DIAS.findIndex(([k]) => k === dia)))}`,
      empezarEn, pasos: () => pasosDia(sem, dia, pedirEmpresa),
      alTerminar: () => { limpiarDia(sem, dia); pila[pila.length - 1] = () => resumenDia(clave, dia); resumenDia(clave, dia); } });
  }
  // Una obra que se dejó en blanco no ocupa línea en el parte
  function limpiarDia(sem, dia) {
    const d = sem.dias[dia];
    if (d) d.lineas = d.lineas.filter((l) => Object.values(l).some(Boolean));
  }

  function resumenDia(clave, dia) {
    const sem = semanaDe(clave), d = sem.dias[dia] || { lineas: [] }, t = P.totalesSemana(sem).porDia[dia];
    const i = P.DIAS.findIndex(([k]) => k === dia);
    const corregir = (id) => () => { pila[pila.length - 1] = () => rellenarDia(clave, dia, id); rellenarDia(clave, dia, id); };
    const dato = (etiqueta, valor, id) => el("li", { onclick: corregir(id) }, el("strong", {}, etiqueta + ": "), valor || "—");
    pintar(`${P.DIAS[i][1]} ${P.fechaCorta(P.fechaDeSemana(clave, i))}`,
      el("p", { class: "ayuda" }, "Toca un dato para corregirlo."),
      d.lineas.map((l, k) => el("section", { class: "tarjeta" },
        el("h2", {}, `Obra ${k + 1}`),
        el("ul", { class: "lista" },
          dato("Obra", l.obra, `obra${k}`), dato("Código", l.codigo, `codigo${k}`), dato("Trabajo", l.trabajo, `trabajo${k}`),
          dato("Horario", l.entrada || l.salida ? `${l.entrada || "?"} a ${l.salida || "?"}` : "", `entrada${k}`),
          dato("Horas", I.formatoHoras(P.horasLinea(l)), l.entrada && l.salida ? `salida${k}` : `horas${k}`)),
        boton("Quitar esta obra", () => { if (confirm("¿Quitar esta obra del día?")) { d.lineas.splice(k, 1); guardar(); resumenDia(clave, dia); } }, "secundario peligro"))),
      el("ul", { class: "lista" },
        dato("Horas de viaje", d.viaje, "viaje"), dato("Vehículo", d.vehiculo, "vehiculo"), dato("Km", d.km, "km")),
      el("p", { class: "totales" }, `Total del día: ${I.formatoHoras(t.total)} h`),
      d.lineas.length < P.FILAS_DIA ? boton("Añadir otra obra", () => { d.lineas.push({}); corregir(`obra${d.lineas.length - 1}`)(); }, "grande") : null,
      boton("Hecho", () => { guardar(); aviso("Guardado en el móvil"); volver(); }, "grande principal"),
      boton("Borrar el día entero", () => { if (confirm("¿Borrar todo lo de este día?")) { delete sem.dias[dia]; guardar(); volver(); } }, "secundario peligro"));
  }

  // ------------------------------------------------------------------ parte diario
  function pasosDiario(p) {
    const pasos = [
      { id: "fecha", pregunta: "¿Fecha del parte?", tipo: "texto", ...campo(p, "fecha") },
      { id: "n_parte", pregunta: "¿Número de parte?", tipo: "texto", ...campo(p, "n_parte") },
      { id: "cliente", pregunta: "¿Cliente?", tipo: "texto", ...campo(p, "cliente") },
      { id: "obra", pregunta: "¿Obra o referencia?", tipo: "texto", ...campo(p, "obra") },
      { id: "direccion", pregunta: "¿Dirección de la obra?", tipo: "texto", ...campo(p, "direccion") },
      { id: "poblacion", pregunta: "¿Población?", tipo: "texto", ...campo(p, "poblacion") }];
    if (!p.operarios.length) p.operarios.push({ nombre: datos.ajustes.trabajador || "" });
    p.operarios.forEach((o, k) => {
      pasos.push(
        { id: `operario${k}`, pregunta: k ? `¿Quién más ha trabajado? (operario ${k + 1})` : "¿Quién ha trabajado?", tipo: "texto", ...campo(o, "nombre") },
        { id: `entrada${k}`, pregunta: `¿A qué hora ha empezado ${o.nombre || "el operario"}?`, tipo: "hora", entender: ENTENDER.hora, ...campo(o, "entrada") },
        { id: `salida${k}`, pregunta: `¿A qué hora ha terminado ${o.nombre || "el operario"}?`, tipo: "hora", entender: entenderSalida(o), ...campo(o, "salida") });
    });
    if (p.operarios.length < P.OPERARIOS) pasos.push({ id: "otro", pregunta: "¿Ha trabajado alguien más?", tipo: "sino", si: () => { p.operarios.push({}); return REPETIR; }, no: () => {} });
    pasos.push({ id: "trabajos", pregunta: "¿Qué trabajos se han hecho?", ayuda: "Puedes dictar varias frases seguidas.", tipo: "largo", ...campo(p, "trabajos") });
    p.material.forEach((m, k) => pasos.push({ id: `material${k}`, pregunta: `Material ${k + 1}: ¿qué y cuánto?`,
      ayuda: "Por ejemplo: «25 metros de tubo corrugado del 20».", tipo: "material", entender: ENTENDER.material,
      leer: () => [m.cantidad, m.unidad === "ud" ? "" : m.unidad, m.descripcion].filter(Boolean).join(" "),
      escribir: (v) => Object.assign(m, v || { cantidad: "", unidad: "", descripcion: "" }) }));
    if (p.material.length < P.MATERIALES) pasos.push({ id: "mas_material", pregunta: p.material.length ? "¿Más material?" : "¿Has gastado material?",
      tipo: "sino", si: () => { p.material.push({}); return REPETIR; }, no: () => {} });
    pasos.push({ id: "observaciones", pregunta: "¿Alguna observación o incidencia?", ayuda: "Si no, pulsa Siguiente.", tipo: "largo", ...campo(p, "observaciones") },
      { id: "estado", pregunta: "¿Cómo queda el trabajo?", tipo: "opciones", opciones: [
        ["Terminado", () => { p.estado = "terminado"; }], ["Pendiente de continuar", () => { p.estado = "pendiente"; }], ["Sin marcar", () => { p.estado = ""; }]] });
    return pasos;
  }

  function nuevoDiario() {
    const numeros = datos.diarios.map((d) => parseInt(d.n_parte, 10)).filter((n) => !isNaN(n));
    const p = { id: Date.now().toString(36), fecha: P.fechaLarga(new Date()), n_parte: numeros.length ? String(Math.max(...numeros) + 1) : "",
      operarios: [], material: [] };
    datos.diarios.unshift(p);
    editarDiario(p);
  }
  function editarDiario(p, empezarEn) {
    asistente({ titulo: "Parte diario", empezarEn, pasos: () => pasosDiario(p),
      alTerminar: () => { p.material = p.material.filter((m) => m.descripcion || m.cantidad); p.operarios = p.operarios.filter((o) => Object.values(o).some(Boolean));
        guardar(); pila[pila.length - 1] = () => resumenDiario(p); resumenDiario(p); } });
  }
  function resumenDiario(p) {
    const v = P.valoresDiario(p);
    const corregir = (id) => () => { pila[pila.length - 1] = () => editarDiario(p, id); editarDiario(p, id); };
    const dato = (etiqueta, valor, id) => el("li", { onclick: corregir(id) }, el("strong", {}, etiqueta + ": "), valor || "—");
    pintar(`Parte ${p.n_parte || ""} · ${p.fecha}`,
      el("p", { class: "ayuda" }, "Toca un dato para corregirlo."),
      el("ul", { class: "lista" },
        dato("Cliente", p.cliente, "cliente"), dato("Obra", p.obra, "obra"), dato("Dirección", [p.direccion, p.poblacion].filter(Boolean).join(", "), "direccion"),
        p.operarios.map((o, k) => dato(o.nombre || `Operario ${k + 1}`, `${o.entrada || "?"} a ${o.salida || "?"} · ${v[`horas_${k + 1}`] || "?"} h`, `entrada${k}`)),
        dato("Trabajos", p.trabajos, "trabajos"),
        p.material.map((m, k) => dato(`Material ${k + 1}`, [m.cantidad, m.unidad, m.descripcion].filter(Boolean).join(" "), `material${k}`)),
        dato("Observaciones", p.observaciones, "observaciones"),
        dato("Estado", { terminado: "Terminado", pendiente: "Pendiente de continuar" }[p.estado] || "", "estado")),
      el("p", { class: "totales" }, `Total: ${v.horas_total || "0"} h`),
      boton("📄 Sacar el PDF", () => sacarPDF("parte_diario.pdf", v, `Parte_${p.n_parte || p.id}_${p.fecha.replace(/\//g, "-")}.pdf`), "grande principal"),
      boton("Volver al inicio", inicio, "grande"),
      boton("Borrar este parte", () => { if (confirm("¿Borrar este parte diario del móvil?")) { datos.diarios = datos.diarios.filter((d) => d !== p); guardar(); inicio(); } }, "secundario peligro"));
  }
  function diarios() {
    pintar("Partes diarios", el("ul", { class: "lista" }, datos.diarios.map((p) =>
      el("li", { onclick: () => ir(() => resumenDiario(p)) }, el("strong", {}, `${p.fecha} · nº ${p.n_parte || "—"}: `), [p.cliente, p.obra].filter(Boolean).join(" · ") || "sin cliente"))));
  }

  // ------------------------------------------------------------------ PDF: se comparte o se descarga
  async function sacarPDF(plantilla, valores, nombre) {
    try {
      const r = await fetch(`plantillas/${plantilla}`);
      if (!r.ok) throw new Error("no encuentro la plantilla");
      const pdf = window.RellenarPDF.rellenar(new Uint8Array(await r.arrayBuffer()), valores);
      const archivo = new File([pdf], nombre, { type: "application/pdf" });
      if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
        try { await navigator.share({ files: [archivo], title: nombre }); return; } catch (e) { if (e.name === "AbortError") return; }
      }
      const url = URL.createObjectURL(archivo);
      const a = el("a", { href: url, download: nombre });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      aviso("PDF descargado: está en Descargas");
    } catch (e) {
      aviso("No he podido hacer el PDF: " + e.message);
    }
  }

  // ------------------------------------------------------------------ ajustes y copia de seguridad
  function ajustes(primeraVez) {
    const a = datos.ajustes;
    const entrada = (etiqueta, clave, ayuda) => {
      const c = el("input", { id: "a_" + clave, class: "respuesta", inputmode: "text", autocomplete: "off" });
      c.value = a[clave] || "";
      c.addEventListener("input", () => { a[clave] = c.value.trim(); guardar(); });
      return el("label", { class: "ajuste", for: "a_" + clave }, el("span", {}, etiqueta), c, ayuda ? el("small", {}, ayuda) : null);
    };
    const recuperar = el("input", { type: "file", accept: "application/json,.json", class: "oculto", id: "recuperar" });
    recuperar.addEventListener("change", async () => {
      try {
        const d = JSON.parse(await recuperar.files[0].text());
        if (!valido(d)) throw new Error("no es una copia de esta app");
        if (!confirm("Esto cambia los partes del móvil por los de la copia. ¿Seguir?")) return;
        datos = Object.assign(vacio(), { ajustes: d.ajustes || {}, semanas: d.semanas || {}, diarios: d.diarios || [] });
        guardar(); aviso("Copia recuperada"); inicio();
      } catch (e) { aviso("No he podido leer la copia: " + e.message); }
    });
    pintar(primeraVez ? "Bienvenido" : "Ajustes",
      primeraVez ? el("p", {}, "Antes de empezar, dime tu nombre. Se guarda solo en este móvil.") : null,
      entrada("Tu nombre (trabajador)", "trabajador"),
      entrada("Empresa contratante habitual", "empresa", "Se propone cada semana; se puede cambiar."),
      entrada("Vehículo habitual", "vehiculo", "Matrícula o «furgoneta»."),
      boton(primeraVez ? "Empezar" : "Hecho", () => { if (!a.trabajador) return aviso("Falta tu nombre"); inicio(); }, "grande principal"),
      primeraVez ? null : el("section", { class: "tarjeta" },
        el("h2", {}, "Copia de seguridad"),
        el("p", { class: "ayuda" }, "Los partes solo están en este móvil. Guarda una copia de vez en cuando (por ejemplo, en Drive)."),
        boton("Guardar copia", () => {
          const archivo = new File([JSON.stringify(datos, null, 1)], `partes_erro_${new Date().toISOString().slice(0, 10)}.json`, { type: "application/json" });
          const url = URL.createObjectURL(archivo), enlace = el("a", { href: url, download: archivo.name });
          document.body.append(enlace); enlace.click(); enlace.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
        }, "grande"),
        el("label", { for: "recuperar", class: "boton grande" }, "Recuperar una copia"), recuperar));
  }

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  inicio();
})();
