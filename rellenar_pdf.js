// Rellena las casillas de los partes (PDF hechos por docs/plantillas/parte_trabajo.py) en el móvil,
// sin librerías: añade al final del PDF una «actualización» con el valor de cada casilla y su
// dibujo (así se ve igual en cualquier visor y al imprimir). El original no se toca.
//
//   node app-partes/rellenar_pdf.js <plantilla.pdf> <valores.json> <salida.pdf>   (para las pruebas)
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.RellenarPDF = fabrica();
})(this, function () {
  "use strict";

  // Anchos de Helvetica (milésimas del tamaño de letra), para partir las líneas largas.
  const ANCHOS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667,
    722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722,
    667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556,
    222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334,
    260, 334, 584];
  const RAROS = { "€": "\x80", "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "…": "...", "•": "\x95" };

  // Texto → bytes de la fuente (WinAnsi: igual que Latin-1 para ñ, á, º, ²…).
  function aWinAnsi(texto) {
    let s = "";
    for (const c of String(texto)) {
      if (c in RAROS) s += RAROS[c];
      else if (c.charCodeAt(0) < 256 && c >= " ") s += c;
      else if (c === "\t") s += " ";
      else s += "?";
    }
    return s;
  }
  function ancho(texto, tam) {
    let a = 0;
    for (const c of texto) {
      const k = c.charCodeAt(0);
      const base = k < 127 ? c : c.normalize("NFD")[0];
      const b = base.charCodeAt(0);
      a += b >= 32 && b < 127 ? ANCHOS[b - 32] : 556;
    }
    return (a * tam) / 1000;
  }
  const cadena = (bytes) => "(" + bytes.replace(/[\\()]/g, (c) => "\\" + c).replace(/\r/g, "\\r") + ")";
  // Valor de la casilla en UTF-16 (vale para cualquier letra en cualquier visor).
  function utf16(texto) {
    let h = "FEFF";
    for (let i = 0; i < texto.length; i++) h += texto.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0");
    return "<" + h + ">";
  }

  function partir(texto, anchoMax, tam) {
    const lineas = [];
    for (const parrafo of String(texto).split(/\r?\n/)) {
      let linea = "";
      for (const palabra of parrafo.split(/ +/)) {
        const prueba = linea ? linea + " " + palabra : palabra;
        if (!linea || ancho(prueba, tam) <= anchoMax) linea = prueba;
        else { lineas.push(linea); linea = palabra; }
      }
      lineas.push(linea);
    }
    return lineas;
  }

  // ---------------------------------------------------------------- lectura de la plantilla
  const binario = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
  const aBytes = (s) => { const u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i) & 255; return u8; };

  function leerObjetos(s) {
    const objetos = new Map();
    const re = /(?:^|[\r\n\s])(\d+) 0 obj\b/g;
    let r;
    while ((r = re.exec(s))) {
      const ini = r.index + r[0].length, fin = s.indexOf("endobj", ini);
      if (fin < 0) break;
      objetos.set(+r[1], s.slice(ini, fin).trim()); // el último gana, como en una actualización
      re.lastIndex = fin;
    }
    return objetos;
  }

  function leerCasillas(s) {
    const objetos = leerObjetos(s), casillas = new Map();
    for (const [num, cuerpo] of objetos) {
      const t = cuerpo.match(/\/T\s*\(([^)]*)\)/);
      if (!t || !/\/FT\s*\/(Tx|Btn)/.test(cuerpo)) continue;
      const hijo = cuerpo.match(/\/Kids\s*\[\s*(\d+) 0 R/);
      if (!hijo) continue;
      casillas.set(t[1], { padre: num, cuerpoPadre: cuerpo, widget: +hijo[1], cuerpoWidget: objetos.get(+hijo[1]) });
    }
    const fuente = s.match(/\/Helv\s+(\d+)\s+0\s+R/);
    const ultimo = s.lastIndexOf("trailer");
    const trailer = s.slice(ultimo);
    const dato = (clave) => (trailer.match(new RegExp("/" + clave + "\\s+(\\d+ \\d+ R)")) || [])[1];
    return {
      casillas, fuenteHelv: fuente ? fuente[1] : null,
      tamano: +trailer.match(/\/Size\s+(\d+)/)[1], raiz: dato("Root"), info: dato("Info"),
      xrefAnterior: +s.slice(s.lastIndexOf("startxref")).match(/startxref\s+(\d+)/)[1],
    };
  }

  // ---------------------------------------------------------------- dibujo de una casilla de texto
  function dibujoTexto(casilla, valor, fuente) {
    const rect = casilla.cuerpoWidget.match(/\/Rect\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/).slice(1).map(Number);
    const w = rect[2] - rect[0], h = rect[3] - rect[1];
    const da = (casilla.cuerpoPadre.match(/\/DA\s*\(([^)]*)\)/) || [])[1] || "0 g /Helv 9 Tf";
    const color = da.replace(/\/Helv\s+[\d.]+\s+Tf/, "").trim() || "0 g";
    let tam = +((da.match(/\/Helv\s+([\d.]+)\s+Tf/) || [])[1]) || 9;
    const multilinea = (+((casilla.cuerpoPadre.match(/\/Ff\s+(\d+)/) || [])[1] || 0) & 4096) !== 0;
    const texto = String(valor).normalize("NFC");
    let lineas;
    if (multilinea) lineas = partir(texto, w - 4, tam);
    else {
      lineas = [texto.replace(/\s*\r?\n\s*/g, " ")];
      while (tam > 5 && ancho(lineas[0], tam) > w - 4) tam -= 0.5; // si no cabe, letra algo más pequeña
    }
    const interlineado = tam * 1.15;
    let y = multilinea ? h - 2 - tam * 0.85 : (h - tam * 0.7) / 2;
    let c = `/Tx BMC\nq\n1 1 ${(w - 2).toFixed(2)} ${(h - 2).toFixed(2)} re W n\nBT\n/Helv ${tam} Tf\n${color}\n2 ${y.toFixed(2)} Td\n`;
    lineas.forEach((l, i) => { c += (i ? `0 ${(-interlineado).toFixed(2)} Td\n` : "") + cadena(aWinAnsi(l)) + " Tj\n"; });
    c += "ET\nQ\nEMC";
    return `<</Type/XObject/Subtype/Form/BBox[0 0 ${w.toFixed(2)} ${h.toFixed(2)}]` +
      `/Resources<</Font<</Helv ${fuente} 0 R>>>>/Length ${c.length}>>\nstream\n${c}\nendstream`;
  }

  const conValor = (cuerpo, v) => cuerpo.replace(/\/V\s*(\([^)]*\)|<[0-9A-Fa-f\s]*>|\/\w+)/, "").replace(/>>\s*$/, `/V ${v}>>`);

  // ---------------------------------------------------------------- relleno
  // valores: { nombre_casilla: "texto" | true }. Devuelve los bytes del PDF nuevo.
  function rellenar(plantilla, valores) {
    const s = binario(plantilla);
    const info = leerCasillas(s);
    if (!info.fuenteHelv) throw new Error("La plantilla no tiene la fuente de las casillas");
    const nuevos = new Map();
    let siguiente = info.tamano;
    for (const [nombre, valor] of Object.entries(valores)) {
      if (valor === "" || valor === null || valor === undefined || valor === false) continue;
      const c = info.casillas.get(nombre);
      if (!c) throw new Error(`La plantilla no tiene la casilla «${nombre}»`);
      if (/\/FT\s*\/Btn/.test(c.cuerpoPadre)) {
        const si = (c.cuerpoWidget.match(/\/N\s*<<[^>]*?\/(?!Off\b)(\w+)\s+\d+ 0 R/) || [])[1] || "Yes";
        nuevos.set(c.padre, conValor(c.cuerpoPadre, "/" + si));
        nuevos.set(c.widget, c.cuerpoWidget.replace(/\/AS\s*\/\w+/, "/AS /" + si));
        continue;
      }
      const ap = siguiente++;
      nuevos.set(ap, dibujoTexto(c, valor, info.fuenteHelv));
      nuevos.set(c.widget, c.cuerpoWidget.replace(/\/AP\s*<<\s*\/N\s+\d+\s+0\s+R\s*>>/, `/AP<</N ${ap} 0 R>>`));
      nuevos.set(c.padre, conValor(c.cuerpoPadre, utf16(String(valor))));
    }
    let salida = s.endsWith("\n") ? s : s + "\n";
    const posiciones = [];
    for (const [num, cuerpo] of [...nuevos].sort((a, b) => a[0] - b[0])) {
      posiciones.push([num, salida.length]);
      salida += `${num} 0 obj\n${cuerpo}\nendobj\n`;
    }
    const xref = salida.length;
    salida += "xref\n";
    for (const [num, pos] of posiciones) salida += `${num} 1\n${String(pos).padStart(10, "0")} 00000 n \n`;
    salida += `trailer\n<</Size ${siguiente}/Root ${info.raiz}${info.info ? "/Info " + info.info : ""}/Prev ${info.xrefAnterior}>>\nstartxref\n${xref}\n%%EOF\n`;
    return aBytes(salida);
  }

  return { rellenar, casillas: (plantilla) => [...leerCasillas(binario(plantilla)).casillas.keys()], partir, ancho };
});

if (typeof require === "function" && typeof module === "object" && require.main === module) {
  const fs = require("fs");
  const [plantilla, valores, salida] = process.argv.slice(2);
  const R = module.exports;
  fs.writeFileSync(salida, R.rellenar(new Uint8Array(fs.readFileSync(plantilla)), JSON.parse(fs.readFileSync(valores, "utf8"))));
}
