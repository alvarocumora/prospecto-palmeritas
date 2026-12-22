// node --experimental-strip-types --test tests/boletin/comprobar-respaldo.mjs
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { respaldar } from "../../scripts/boletin-respaldo.mjs";

const dia = "2024-05-04";
const numero = "44123";
const ahora = new Date("2024-05-05T02:00:00Z"); // Todavía 4 de mayo en Chile.
const base = "https://www.boletinoficialdemineria.cl/";
const indice = (raiz) => readFileSync(join(raiz, "recientes.json"), "utf8");
const archivo = (raiz, fecha = dia, edicion = numero) =>
  join(raiz, "ediciones", fecha + "-" + edicion + ".json");

function directorio(t) {
  const ruta = mkdtempSync(join(tmpdir(), "bom-"));
  t.after(() => rmSync(ruta, { recursive: true, force: true }));
  return ruta;
}

function fuente({
  fecha = dia,
  edicion = numero,
  nombres = ["DELTA 3"],
  inicio = 100001,
  secciones = false,
  transformar = (html) => html,
} = {}) {
  const consulta = "?date=" + fecha.split("-").reverse().join("-") + "&edition=" + edicion;
  const aviso = (nombre, i) => {
    const cve = inicio + i;
    const url =
      "https://www.diariooficial.interior.gob.cl/publicaciones/" +
      fecha.replaceAll("-", "/") +
      "/" +
      edicion +
      "/07/" +
      cve +
      ".pdf";
    return (
      "<tr><td>" +
      nombre +
      ' / Titular de prueba</td><td><a href="' +
      url +
      '">CVE-' +
      cve +
      "</a></td></tr>"
    );
  };
  return async (entrada) => {
    const url = String(entrada) === base ? base + consulta : String(entrada);
    const seccion = new URL(url).searchParams.get("subseccion");
    const links = secciones
      ? ["7100", "7101"]
          .map((s) => '<a href="' + consulta + "&amp;subseccion=" + s + '">Otra sección</a>')
          .join("")
      : "";
    const tabla = seccion
      ? aviso("MUESTRA " + seccion, Number(seccion))
      : links +
        '<tr><td class="title4">REGI&Oacute;N DE COQUIMBO</td></tr><tr><td class="title5">Provincia de Choapa</td></tr>' +
        nombres.map(aviso).join("");
    return { ok: true, url, text: async () => transformar(tabla) };
  };
}

const generar = (ruta, datos, pedida) => respaldar(ruta, pedida, { read: fuente(datos), ahora });
const recuperar = (ruta, fecha, edicion, inicio) =>
  generar(ruta, { fecha, edicion, inicio }, { date: fecha, edition: edicion });

test("las tres secciones del índice oficial se guardan sin publicar campos privados", async (t) => {
  const ruta = directorio(t);
  await generar(ruta, { secciones: true });
  const texto = indice(ruta);
  const r = JSON.parse(texto);
  assert.equal(readFileSync(archivo(ruta), "utf8"), texto);
  assert.deepEqual(r.ediciones, [{ fecha: dia, numero, cantidad: 3 }]);
  assert.equal(r.fuente, "bom-cl");
  assert.equal(r.version, 1);
  assert.equal(r.actualizado, dia);
  assert.deepEqual(
    r.avisos.map((a) => a.tipo),
    ["mensura", "manifestacion", "pedimento"],
  );
  assert.deepEqual(r.avisos[2], {
    cve: "100001",
    fecha: dia,
    tipo: "pedimento",
    nombre: "DELTA 3",
    region: "REGIÓN DE COQUIMBO",
    provincia: "Choapa",
    pdf: "https://www.diariooficial.interior.gob.cl/publicaciones/2024/05/04/44123/07/100001.pdf",
  });
  assert.doesNotMatch(texto, /titular|raw_payload|holder_name|@/i);
});

test("ante texto dudoso sólo publica el CVE", async (t) => {
  const ruta = directorio(t);
  const nombres = [
    "GRECIA 29, 1/20",
    "",
    "12.345.678-K",
    "foo@example.cl",
    "RUT 1234",
    "Empresa SpA",
    "Titular de prueba",
    "FICHA / PERSONA",
    "Norte/Apellido",
    "Punto\u202eX",
    "Petición Alfa Perez",
    "R.U.T. 2300",
    "123.456-K",
  ];
  await generar(ruta, {
    nombres,
    transformar: (html) =>
      html.replaceAll("Titular de prueba", "Alfa Perez").replace("Choapa", "Alfa Perez"),
  });
  const avisos = JSON.parse(indice(ruta)).avisos.reverse();
  assert.equal(avisos[0].nombre, nombres[0]);
  assert.doesNotMatch(indice(ruta), /Alfa Perez/i);
  for (const a of avisos.slice(1)) assert.equal(a.nombre, "CVE " + a.cve);
});

test("repetir es idempotente y sólo admite una ampliación estricta de la edición", async (t) => {
  const ruta = directorio(t);
  const datos = { nombres: ["UNO", "DOS"] };
  await generar(ruta, datos);
  const inicial = indice(ruta);
  await generar(ruta, datos);
  assert.equal(indice(ruta), inicial);
  for (const mal of [
    { nombres: ["UNO"] },
    { nombres: ["UNO", "OTRA"] },
    { ...datos, inicio: 200001 },
  ]) {
    await assert.rejects(generar(ruta, mal), /omite o contradice/);
    assert.equal(indice(ruta), inicial);
    assert.equal(readFileSync(archivo(ruta), "utf8"), inicial);
  }
  await generar(ruta, { nombres: ["UNO", "DOS", "TRES"] });
  assert.equal(JSON.parse(indice(ruta)).avisos.length, 3);
});

test("una edición omitida se recupera sin adelantar la fecha ni perder histórico", async (t) => {
  const ruta = directorio(t);
  await recuperar(ruta, "2024-02-04", "44032", 200001); // Hace 90 días, fuera de la ventana.
  assert.equal(existsSync(join(ruta, "recientes.json")), false);
  await generar(ruta, { fecha: "2024-05-03" });
  await recuperar(ruta, "2024-02-05", "44033", 200002); // Hace 89 días, dentro.
  const resumen = JSON.parse(indice(ruta));
  assert.equal(resumen.actualizado, "2024-05-03");
  assert.deepEqual(
    resumen.ediciones.map((e) => e.fecha),
    ["2024-05-03", "2024-02-05"],
  );
  assert.equal(readdirSync(join(ruta, "ediciones")).length, 3);
  const previo = indice(ruta);
  await recuperar(ruta, "2023-12-01", "44000", 200003);
  assert.equal(indice(ruta), previo);
  assert.equal(readdirSync(join(ruta, "ediciones")).length, 4);
});

test("fechas incompatibles, CVE repetido o cambios de edición no desplazan la copia", async (t) => {
  const ruta = directorio(t);
  await generar(ruta);
  const previo = indice(ruta);
  await assert.rejects(
    generar(ruta, { fecha: "2024-05-02", edicion: "44121", inicio: 102000 }),
    /retrocedido/,
  );
  await assert.rejects(generar(ruta, { fecha: "2024-05-05", edicion: "44124" }), /inválidos/);
  await assert.rejects(recuperar(ruta, "2024-05-03", "44122", 100001), /CVE repetido/);
  await assert.rejects(recuperar(ruta, "2024-05-03", numero, 102000), /Número de edición/);
  await assert.rejects(recuperar(ruta, "2024-02-31", "44122", 102000), /inválidos/);
  assert.equal(indice(ruta), previo);
  assert.equal(readdirSync(join(ruta, "ediciones")).length, 1);
});

test("red, HTML o PDF inválidos conservan ambos archivos", async (t) => {
  const ruta = directorio(t);
  await generar(ruta);
  const previo = indice(ruta);
  await assert.rejects(
    respaldar(ruta, undefined, { ahora, read: async () => ({ ok: false, status: 503 }) }),
  );
  for (const transformar of [
    () => "",
    (texto) => texto.replace("www.diariooficial", "falso"),
    (texto) => texto.replaceAll("100001", "1234"),
    (texto) => texto.replace("CVE-100001", "CVE-999999"),
    (texto) => texto.replace("2024/05/04", "2024/05/03"),
  ])
    await assert.rejects(generar(ruta, { transformar }));
  assert.equal(indice(ruta), previo);
  assert.equal(readFileSync(archivo(ruta), "utf8"), previo);
});

test("un índice con una edición faltante o alterada no se sobrescribe", async (t) => {
  const ruta = directorio(t);
  await generar(ruta);
  const previo = indice(ruta);
  writeFileSync(archivo(ruta), previo.replace("DELTA 3", "OTRA"));
  await assert.rejects(generar(ruta, { nombres: ["OTRA"] }), /inconsistente/);
  rmSync(archivo(ruta));
  await assert.rejects(generar(ruta));
  assert.equal(indice(ruta), previo);
});

test("no sigue enlaces dentro del destino ni en la raíz", async (t) => {
  const ruta = directorio(t);
  const ajeno = directorio(t);
  const otra = join(ruta, "otra");
  symlinkSync(ajeno, otra);
  await assert.rejects(generar(otra));
  symlinkSync(ajeno, join(ruta, "ediciones"));
  await assert.rejects(generar(ruta));
  rmSync(join(ruta, "ediciones"));
  mkdirSync(join(ruta, "ediciones"));
  symlinkSync(join(ajeno, "archivo"), archivo(ruta));
  await assert.rejects(generar(ruta));
  rmSync(archivo(ruta));
  symlinkSync(join(ajeno, "indice"), join(ruta, "recientes.json"));
  await assert.rejects(generar(ruta));
  assert.deepEqual(readdirSync(ajeno), []);
});

test("rechaza más de 12.000 filas o 6 MiB, sin recortar ni borrar", async (t) => {
  const ruta = directorio(t);
  await generar(ruta);
  const previo = indice(ruta);
  const datos = { fecha: "2024-05-03", edicion: "44122", inicio: 200001 };
  const pedida = { date: datos.fecha, edition: datos.edicion };
  await assert.rejects(
    generar(ruta, { ...datos, nombres: Array(12000).fill("MINA") }, pedida),
    /12.000 avisos/,
  );
  await assert.rejects(
    generar(ruta, { ...datos, nombres: Array(8500).fill("Á".repeat(275)) }, pedida),
    /6 MiB/,
  );
  assert.equal(indice(ruta), previo);
  assert.equal(readdirSync(join(ruta, "ediciones")).length, 1);
});
