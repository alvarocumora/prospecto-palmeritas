import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { consolidarArchivo } from "../../scripts/boletin-archivo.mjs";
import { respaldar, serializar, serializarVentana } from "../../scripts/boletin-respaldo.mjs";

const ahora = new Date("2026-12-23T16:00:00Z");
const ed = (fecha, numero, cves) => ({
  fecha,
  numero,
  avisos: cves.map((cve) => ({
    cve,
    fecha,
    tipo: "pedimento",
    nombre: "MUESTRA",
    region: "",
    provincia: "",
    pdf:
      "https://www.diariooficial.interior.gob.cl/publicaciones/" +
      fecha.replaceAll("-", "/") +
      "/" +
      numero +
      "/07/" +
      cve +
      ".pdf",
  })),
});
const a = ed("2026-12-22", "44630", ["100001"]);
const b = ed("2026-12-23", "44631", ["100002"]);
const vieja = ed("2017-07-03", "41798", ["100003"]);
const archivo = (ruta, e) => join(ruta, "ediciones", e.fecha + "-" + e.numero + ".json");
const catalogo = (ruta) => JSON.parse(readFileSync(join(ruta, "catalogo.json"), "utf8"));
function temp(t) {
  const raiz = mkdtempSync(join(tmpdir(), "bom-archivo-"));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  return raiz;
}
function guardar(raiz, e) {
  mkdirSync(join(raiz, "ediciones"), { recursive: true });
  writeFileSync(archivo(raiz, e), serializar([e]));
}

test("consolida archivos históricos sin sobrescribir ediciones ni geometrías y es idempotente", (t) => {
  const destino = temp(t);
  const seed = temp(t);
  guardar(destino, a);
  writeFileSync(join(destino, "recientes.json"), serializar([a]));
  writeFileSync(join(destino, "pedimentos-utm.json"), "geometrías intactas");
  guardar(join(seed, "2026-12"), a);
  guardar(join(seed, "2026-12"), b);
  guardar(join(seed, "2017-07"), vieja);
  const anterior = readFileSync(archivo(destino, a), "utf8");
  assert.deepEqual(consolidarArchivo(destino, seed, ahora), {
    ediciones: 3,
    avisos: 3,
    nuevas: 2,
    recientes: 2,
  });
  assert.equal(readFileSync(archivo(destino, a), "utf8"), anterior);
  assert.equal(readFileSync(join(destino, "pedimentos-utm.json"), "utf8"), "geometrías intactas");
  assert.equal(catalogo(destino).primera, "2017-07-03");
  assert.equal(catalogo(destino).ediciones[0].archivo, "ediciones/2017-07-03-41798.json");
  assert.match(catalogo(destino).ediciones[0].sha256, /^[a-f0-9]{64}$/);
  const copia = readFileSync(join(destino, "catalogo.json"), "utf8");
  assert.equal(consolidarArchivo(destino, seed, ahora).nuevas, 0);
  assert.equal(readFileSync(join(destino, "catalogo.json"), "utf8"), copia);
});

test("no publica conflictos, CVE duplicado o alteración de una edición catalogada", (t) => {
  const destino = temp(t);
  const seed = temp(t);
  guardar(destino, a);
  consolidarArchivo(destino, undefined, ahora);
  const previo = readFileSync(join(destino, "catalogo.json"), "utf8");
  guardar(join(seed, "2026-12"), ed(b.fecha, b.numero, ["100001"]));
  assert.throws(() => consolidarArchivo(destino, seed, ahora), /CVE repetido/);
  assert.equal(existsSync(archivo(destino, b)), false);
  guardar(join(seed, "2026-12"), ed(a.fecha, a.numero, ["100004"]));
  assert.throws(() => consolidarArchivo(destino, seed, ahora), /distinta del seed/);
  assert.equal(readFileSync(join(destino, "catalogo.json"), "utf8"), previo);
  guardar(destino, ed(a.fecha, a.numero, ["100004"]));
  assert.throws(() => consolidarArchivo(destino, undefined, ahora), /alterada/);
});

test("una edición explícitamente archivada no vuelve a solicitarse", async (t) => {
  const destino = temp(t);
  guardar(destino, a);
  let llamadas = 0;
  const r = await respaldar(
    destino,
    { date: a.fecha, edition: a.numero },
    {
      ahora,
      permanente: true,
      read: async () => {
        llamadas++;
        throw new Error("red");
      },
    },
  );
  assert.equal(r.archivada, true);
  assert.equal(llamadas, 0);
});

test("el límite móvil recorta por ediciones completas sin borrar archivos históricos", (t) => {
  const destino = temp(t);
  const many = (start) => Array.from({ length: 6500 }, (_, i) => String(start + i)).reverse();
  const x = ed(a.fecha, a.numero, many(100000));
  const y = ed(b.fecha, b.numero, many(200000));
  guardar(destino, x);
  guardar(destino, y);
  const r = consolidarArchivo(destino, undefined, ahora);
  assert.equal(r.avisos, 13000);
  assert.equal(r.recientes, 6500);
  assert.equal(JSON.parse(serializarVentana([x, y])).ediciones.length, 1);
  assert.equal(catalogo(destino).totalEdiciones, 2);
  assert.equal(existsSync(archivo(destino, x)), true);
});
