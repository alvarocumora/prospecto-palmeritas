import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { planificar, sembrar } from "../../scripts/boletin-seed.mjs";

const ahora = new Date("2026-12-23T17:00:00Z");
const antigua = "https://www.boletinoficialdemineria.cl/?date=03-07-2017&edition=41798";
const reciente = "https://www.boletinoficialdemineria.cl/?date=17-12-2026&edition=44626";
const plan = { version: 1, fuente: "bom-cl", ediciones: [reciente, antigua] };
const archivo = (raiz, fecha, numero) =>
  join(raiz, fecha.slice(0, 7), "ediciones", fecha + "-" + numero + ".json");

function carpeta(t) {
  const ruta = mkdtempSync(join(tmpdir(), "bom-seed-"));
  t.after(() => rmSync(ruta, { recursive: true, force: true }));
  return ruta;
}

function fuente(consultas, { falla = "", duplicado = false } = {}) {
  return async (entrada) => {
    const url = new URL(entrada);
    const fecha = url.searchParams.get("date").split("-").reverse().join("/");
    const numero = url.searchParams.get("edition");
    consultas.push(numero);
    if (numero === falla) throw new Error("Titular confidencial");
    const cve = numero === "41798" || duplicado ? "100001" : "200001";
    const pdf =
      "https://www.diariooficial.interior.gob.cl/publicaciones/" +
      fecha +
      "/" +
      numero +
      "/07/" +
      cve +
      ".pdf";
    return {
      ok: true,
      url: String(url),
      text: async () =>
        '<tr><td class="title4">REGIÓN DE COQUIMBO</td></tr><tr><td>ALFA / Titular confidencial</td><td><a href="' +
        pdf +
        '">CVE-' +
        cve +
        "</a></td></tr>",
    };
  };
}

const ejecutar = (raiz, read, manifiesto = plan) =>
  sembrar(raiz, manifiesto, { read, ahora, esperar: async () => {} });

test("sólo acepta pares fecha/edición explícitos, completos, oficiales y sin duplicados", () => {
  assert.deepEqual(planificar(plan, ahora), [
    { date: "2017-07-03", edition: "41798" },
    { date: "2026-12-17", edition: "44626" },
  ]);
  for (const ediciones of [
    [],
    Array(32).fill(antigua),
    [antigua, antigua],
    [antigua.replace("www.boletinoficialdemineria.cl", "example.org")],
    [antigua + "&extra=1"],
    [antigua.replace("03-07", "02-07")],
    [antigua.replace("03-07", "31-02")],
    [reciente.replace("17-12", "24-12")],
    [reciente.replace("edition=44626", "edition=41798"), antigua],
  ])
    assert.throws(() => planificar({ ...plan, ediciones }, ahora));
  assert.throws(() => planificar({ ...plan, persona: "omitida" }, ahora));
});

test("particiona el corpus, excluye titulares y reanuda sin volver a descargar", async (t) => {
  const ruta = carpeta(t);
  const consultas = [];
  const inicial = await ejecutar(ruta, fuente(consultas));
  assert.equal(inicial.completas, 2);
  assert.equal(inicial.avisos, 2);
  assert.equal(inicial.pendientes, 0);
  assert.deepEqual(consultas, ["41798", "44626"]);
  const previa = readFileSync(archivo(ruta, "2017-07-03", "41798"), "utf8");
  assert.doesNotMatch(previa, /Titular|confidencial|holder_name|raw_payload/i);
  assert.equal(existsSync(join(ruta, "recientes.json")), false);
  assert.equal(existsSync(join(ruta, "pedimentos-utm.json")), false);
  const otra = await ejecutar(ruta, fuente(consultas, { falla: "41798" }));
  assert.deepEqual(
    otra.resultados.map((x) => x.estado),
    ["reanudado", "reanudado"],
  );
  assert.equal(consultas.length, 2);
  assert.equal(readFileSync(archivo(ruta, "2017-07-03", "41798"), "utf8"), previa);
});

test("conserva un checkpoint válido si otra edición falla y sólo reintenta la pendiente", async (t) => {
  const ruta = carpeta(t);
  const consultas = [];
  const parcial = await ejecutar(ruta, fuente(consultas, { falla: "41798" }));
  assert.equal(parcial.completas, 1);
  assert.equal(parcial.pendientes, 1);
  assert.doesNotMatch(JSON.stringify(parcial), /confidencial|Titular/);
  assert.equal(existsSync(archivo(ruta, "2026-12-17", "44626")), true);
  const listo = await ejecutar(ruta, fuente(consultas));
  assert.equal(listo.completas, 2);
  assert.deepEqual(consultas, ["41798", "44626", "41798"]);
});

test("rechaza checkpoint alterado, duplicados entre meses y directorio diario", async (t) => {
  const ruta = carpeta(t);
  const consultas = [];
  await ejecutar(ruta, fuente(consultas));
  const p = archivo(ruta, "2017-07-03", "41798");
  writeFileSync(p, "{}");
  await assert.rejects(ejecutar(ruta, fuente(consultas)));
  assert.equal(consultas.length, 2);
  await assert.rejects(ejecutar(carpeta(t), fuente([], { duplicado: true })), /CVE repetido/);
  const diaria = carpeta(t);
  writeFileSync(join(diaria, "recientes.json"), "{}");
  await assert.rejects(ejecutar(diaria, fuente([])), /aislado/);
});

test("no sigue enlaces ni inicia la red ante un plan inválido", async (t) => {
  const ruta = carpeta(t);
  const consultas = [];
  await assert.rejects(
    ejecutar(ruta, fuente(consultas), { ...plan, ediciones: [antigua, "https://example.org"] }),
  );
  symlinkSync(carpeta(t), join(ruta, "2017-07"));
  await assert.rejects(ejecutar(ruta, fuente(consultas)), /enlazado/);
  assert.equal(consultas.length, 0);
});
