// Datos de los partes → valores de las casillas del PDF (sin pantalla: se prueba con node).
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("./interpretar.js"));
  else raiz.Partes = fabrica(raiz.Interpretar);
})(this, function (I) {
  "use strict";

  const DIAS = [["lunes", "Lunes"], ["martes", "Martes"], ["miercoles", "Miércoles"], ["jueves", "Jueves"], ["viernes", "Viernes"]];
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre",
    "octubre", "noviembre", "diciembre"];
  const FILAS_DIA = 5, OPERARIOS = 5, MATERIALES = 10;
  const dos = (x) => String(x).padStart(2, "0");
  const fechaCorta = (d) => `${dos(d.getDate())}/${dos(d.getMonth() + 1)}`;
  const fechaLarga = (d) => `${fechaCorta(d)}/${d.getFullYear()}`;
  const suma = (lista) => Math.round(lista.reduce((a, b) => a + (b || 0), 0) * 100) / 100;
  const h = I.formatoHoras;

  // «2026-S50» → fecha del lunes (o del día i: 0 = lunes … 4 = viernes) de esa semana
  function fechaDeSemana(clave, i = 0) {
    const [anio, sem] = clave.split("-S").map(Number);
    const d = I.lunes(new Date(anio, 0, 4));
    d.setDate(d.getDate() + (sem - 1) * 7 + i);
    return d;
  }
  // Día de la semana del parte (null en sábado y domingo: el parte es de lunes a viernes)
  const diaDeFecha = (fecha) => (DIAS[(fecha.getDay() + 6) % 7] || [null])[0];

  // Horas de una línea: de la entrada a la salida, o las dictadas si no hay horario
  function horasLinea(l) {
    const calc = I.horasEntre(l.entrada || null, l.salida || null);
    return calc !== null ? calc : I.numero(l.horas || "");
  }

  function totalesSemana(semana) {
    const porDia = {};
    for (const [clave] of DIAS) {
      const d = (semana.dias || {})[clave] || {};
      const horas = suma((d.lineas || []).map(horasLinea));
      const viaje = I.numero(d.viaje || "") || 0, km = I.numero(d.km || "") || 0;
      porDia[clave] = { horas, viaje, km, total: suma([horas, viaje]) };
    }
    const v = Object.values(porDia);
    const trabajo = suma(v.map((d) => d.horas)), viaje = suma(v.map((d) => d.viaje));
    return { porDia, trabajo, viaje, km: suma(v.map((d) => d.km)), total: suma([trabajo, viaje]) };
  }

  const siHay = (x) => (x ? h(x) : "");

  function valoresSemanal(semana, clave, ajustes = {}) {
    const t = totalesSemana(semana);
    const jueves = fechaDeSemana(clave, 3);
    const v = {
      trabajador: ajustes.trabajador || "", empresa_contratante: semana.empresa || "",
      semana: String(+clave.split("-S")[1]), mes: `${I.mayuscula(MESES[jueves.getMonth()])} ${jueves.getFullYear()}`,
      n_parte: semana.n_parte || "",
    };
    DIAS.forEach(([dia], i) => {
      const d = (semana.dias || {})[dia];
      if (!d) return;
      v[`${dia}_fecha`] = fechaCorta(fechaDeSemana(clave, i));
      (d.lineas || []).slice(0, FILAS_DIA).forEach((l, k) => {
        const p = `${dia}_${k + 1}_`;
        Object.assign(v, { [p + "codigo"]: l.codigo || "", [p + "obra"]: l.obra || "", [p + "trabajo"]: l.trabajo || "",
          [p + "entrada"]: l.entrada || "", [p + "salida"]: l.salida || "", [p + "horas"]: siHay(horasLinea(l)) });
      });
      Object.assign(v, { [`${dia}_viaje`]: d.viaje || "", [`${dia}_vehiculo`]: d.vehiculo || "",
        [`${dia}_km`]: d.km || "", [`${dia}_total`]: siHay(t.porDia[dia].total) });
    });
    Object.assign(v, { total_trabajo: siHay(t.trabajo), total_viaje: siHay(t.viaje), total_km: siHay(t.km),
      total_semana: siHay(t.total), codigos: semana.codigos || "" });
    return limpiar(v);
  }

  function valoresDiario(p) {
    const v = { fecha: p.fecha || "", n_parte: p.n_parte || "", cliente: p.cliente || "", obra: p.obra || "",
      direccion: p.direccion || "", poblacion: p.poblacion || "", trabajos: p.trabajos || "",
      observaciones: p.observaciones || "", terminado: p.estado === "terminado", pendiente: p.estado === "pendiente" };
    const horas = (p.operarios || []).slice(0, OPERARIOS).map((o, k) => {
      const hh = horasLinea(o);
      Object.assign(v, { [`operario_${k + 1}`]: o.nombre || "", [`entrada_${k + 1}`]: o.entrada || "",
        [`salida_${k + 1}`]: o.salida || "", [`horas_${k + 1}`]: siHay(hh) });
      return hh;
    });
    v.horas_total = siHay(suma(horas));
    (p.material || []).slice(0, MATERIALES).forEach((m, k) => Object.assign(v, {
      [`material_${k + 1}`]: m.descripcion || "", [`cantidad_${k + 1}`]: m.cantidad || "", [`unidad_${k + 1}`]: m.unidad || "" }));
    return limpiar(v);
  }

  // Solo lo que tiene algo: una casilla vacía se queda como en la plantilla
  const limpiar = (v) => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== "" && x !== false));

  return { DIAS, FILAS_DIA, OPERARIOS, MATERIALES, fechaCorta, fechaLarga, fechaDeSemana, diaDeFecha, horasLinea,
    totalesSemana, valoresSemanal, valoresDiario };
});
