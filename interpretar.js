// Entiende lo que escribe el micrófono del teclado: horas, números, material y semanas.
// Sin red ni librerías. Si algo no se entiende devuelve null: la app lo pregunta otra vez.
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Interpretar = fabrica();
})(this, function () {
  "use strict";

  const PALABRAS = {
    cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7,
    ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
    dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21,
    veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24,
    veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
    treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80,
    noventa: 90, cien: 100, ciento: 100,
  };
  const UNIDADES = {
    m: "m", metro: "m", metros: "m", mts: "m", mt: "m",
    kg: "kg", kilo: "kg", kilos: "kg", kilogramo: "kg", kilogramos: "kg",
    l: "l", litro: "l", litros: "l",
    ud: "ud", uds: "ud", unidad: "ud", unidades: "ud", pieza: "ud", piezas: "ud",
    caja: "caja", cajas: "caja", rollo: "rollo", rollos: "rollo", bolsa: "bolsa", bolsas: "bolsa",
    saco: "saco", sacos: "saco", paquete: "paquete", paquetes: "paquete",
  };

  const sinTildes = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
  const limpio = (t) => sinTildes(t).toLowerCase().replace(/[¿?¡!]/g, " ").replace(/\s+/g, " ").trim();
  const dos = (x) => String(x).padStart(2, "0");

  // «treinta y dos» → «32»; «ocho» → «8». Solo une decenas de 30 a 90 con sus unidades.
  function numerosEnCifras(t) {
    t = t.replace(/[a-z]+/g, (p) => (p in PALABRAS ? String(PALABRAS[p]) : p));
    return t.replace(/\b([3-9]0) y ([1-9])\b/g, (_, d, u) => String(+d + +u));
  }

  function hora(texto) {
    let t = numerosEnCifras(limpio(texto));
    if (!t) return null;
    if (/^(a )?(el )?mediodia$/.test(t)) return "12:00";
    let tarde = /\b(de la tarde|de la noche|pm|p m)\b/.test(t);
    t = t.replace(/\b(de la (tarde|noche|manana|madrugada)|pm|am|p m|a m)\b/g, " ")
      .replace(/\b(a|sobre|hacia|desde|hasta)\b/g, " ").replace(/\b(las|la)\b/g, " ")
      .replace(/\s+/g, " ").trim();
    let h, m, r;
    if ((r = t.match(/^(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?(?:\s*(?:horas?|h))?$/))) {
      h = +r[1]; m = r[2] ? +r[2] : 0;
    } else if ((r = t.match(/^(\d{1,2}) y (media|cuarto|\d{1,2})$/))) {
      h = +r[1]; m = r[2] === "media" ? 30 : r[2] === "cuarto" ? 15 : +r[2];
    } else if ((r = t.match(/^(\d{1,2}) menos (cuarto|\d{1,2})$/))) {
      h = +r[1] - 1; m = 60 - (r[2] === "cuarto" ? 15 : +r[2]);
    } else return null;
    if (h < 0 || h > 24 || m < 0 || m > 59) return null;
    if (tarde && h < 12) h += 12;
    return `${dos(h % 24)}:${dos(m)}`;
  }

  const minutos = (hhmm) => (hhmm ? +hhmm.slice(0, 2) * 60 + +hhmm.slice(3) : null);

  // Horas trabajadas. Si la salida es «antes» que la entrada, se entiende por la tarde
  // (8:00 a 4:30 → 16:30) y, si ni así, al día siguiente (turno de noche).
  function horasEntre(entrada, salida) {
    const e = minutos(entrada); let s = minutos(salida);
    if (e === null || s === null) return null;
    if (s <= e) s += s < 720 && s + 720 > e ? 720 : 1440;
    return Math.round((s - e) / 60 * 100) / 100;
  }

  // La hora de salida tal como debe salir en el parte: «2 y cuarto» tras entrar a las 8:30 → 14:15
  function salidaReal(entrada, salida) {
    const e = minutos(entrada), s = minutos(salida);
    if (e === null || s === null || s > e || !(s < 720 && s + 720 > e)) return salida;
    return `${dos(Math.floor((s + 720) / 60))}:${dos((s + 720) % 60)}`;
  }

  const formatoHoras = (h) => (h === null || h === undefined ? "" : String(Math.round(h * 100) / 100).replace(".", ","));

  function numero(texto) {
    let t = numerosEnCifras(limpio(texto));
    if (!t) return null;
    if (/^(media|medio)$/.test(t)) return 0.5;
    let r = t.match(/^(\d+) y (media|medio)$/);
    if (r) return +r[1] + 0.5;
    r = t.match(/^(\d+)(?:[.,](\d+))?$/);
    return r ? parseFloat(`${r[1]}.${r[2] || 0}`) : null;
  }

  const mayuscula = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

  // «25 metros de tubo corrugado» → { cantidad: "25", unidad: "m", descripcion: "Tubo corrugado" }
  function material(texto) {
    const palabras = String(texto || "").trim().split(/\s+/).filter(Boolean);
    let cantidad = null, usadas = 0;
    for (let k = Math.min(3, palabras.length); k >= 1 && cantidad === null; k--) {
      const c = numero(palabras.slice(0, k).join(" "));
      if (c !== null && c > 0) { cantidad = c; usadas = k; }
    }
    if (cantidad === null) return { cantidad: "", unidad: "", descripcion: mayuscula(palabras.join(" ")) };
    let unidad = "ud";
    const siguiente = limpio(palabras[usadas]);
    if (siguiente in UNIDADES) { unidad = UNIDADES[siguiente]; usadas++; if (limpio(palabras[usadas]) === "de") usadas++; }
    return { cantidad: formatoHoras(cantidad), unidad, descripcion: mayuscula(palabras.slice(usadas).join(" ")) };
  }

  // Semana del año según la norma ISO (la del calendario laboral en España: empieza en lunes).
  function jueves(fecha) {
    const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
    d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
    return d;
  }
  function semanaISO(fecha) {
    const j = jueves(fecha);
    return Math.floor((j - new Date(j.getFullYear(), 0, 1)) / 864e5 / 7) + 1;
  }
  const claveSemana = (fecha) => `${jueves(fecha).getFullYear()}-S${dos(semanaISO(fecha))}`;
  function lunes(fecha) {
    const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  }

  return { hora, horasEntre, salidaReal, formatoHoras, numero, material, semanaISO, claveSemana, lunes, mayuscula };
});
