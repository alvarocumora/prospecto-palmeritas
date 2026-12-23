import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { leerCatalogo, lotesCatalogo, capturarCatalogo } from "../../scripts/boletin-catalogo.mjs";
import { planificar } from "../../scripts/boletin-seed.mjs";

const ahora = new Date("2026-12-23T17:00:00Z");
const csv = readFileSync(
  new URL("../../config/boletin-seed/catalogo-2026-12-23.csv", import.meta.url),
  "utf8",
);
const muestra = "fecha,edicion\n2026-11-30,44612\n2026-12-01,44613\n";

test("inventario oficial: 1907 pares únicos, primera y última publicación verificadas", () => {
  const c = leerCatalogo(csv, ahora);
  assert.equal(c.length, 1907);
  assert.equal(c[0].date, "2017-07-03");
  assert.equal(c[0].edition, "41798");
  assert.equal(c.at(-1).date, "2026-12-23");
  assert.equal(c.at(-1).edition, "44631");
  assert.equal(new Set(c.map((p) => p.edition)).size, c.length);
  const total = lotesCatalogo(csv, c[0].date, c.at(-1).date, ahora);
  assert.equal(total.ediciones, 1907);
  assert.equal(total.lotes.flatMap((l) => planificar(l, ahora)).length, 1907);
  for (const l of total.lotes) {
    const p = planificar(l, ahora);
    assert.ok(p.length <= 31);
    assert.equal(new Set(p.map((a) => a.date.slice(0, 7))).size, 1);
  }
});

test("los últimos 90 días contienen 49 ediciones reales en cuatro lotes mensuales", () => {
  const r = lotesCatalogo(csv, "2026-09-25", "2026-12-23", ahora);
  assert.equal(r.ediciones, 49);
  assert.equal(r.lotes.length, 4);
  assert.equal(
    r.lotes[0].ediciones[0],
    "https://www.boletinoficialdemineria.cl/?date=28-09-2026&edition=44560",
  );
});

test("rechaza fechas inválidas, duplicados y rangos fuera del catálogo", () => {
  for (const invalido of [
    muestra + "2026-12-02,44612\n",
    muestra + "2026-12-01,https://example.org\n",
    muestra + "2026-11-01,44611\n",
    muestra + "2026-12-24,44632\n",
    muestra + "2026-12-99,44632\n",
    muestra.replace("fecha,edicion", "url"),
  ])
    assert.throws(() => leerCatalogo(invalido, ahora));
  assert.throws(() => lotesCatalogo(csv, "2017-07-02", "2026-12-23", ahora));
  assert.throws(() => lotesCatalogo(csv, "2026-12-01", "2026-12-24", ahora));
  // A gap in the calendar is not evidence of an empty day.
  assert.equal(lotesCatalogo(csv, "2026-09-25", "2026-09-27", ahora).ediciones, 0);
});

function fuente(consultas, { fallo, duplicado } = {}) {
  return async (entrada) => {
    const u = new URL(entrada);
    const date = u.searchParams.get("date").split("-").reverse().join("/");
    const n = u.searchParams.get("edition");
    consultas.push(n);
    if (n === fallo) throw new Error("red");
    const cve = duplicado || n === "44612" ? "100001" : "100002";
    return {
      ok: true,
      url: String(u),
      text: async () =>
        '<tr><td class="title4">REGIÓN DE COQUIMBO</td></tr><tr><td>ALFA / Titular confidencial</td><td><a href="https://www.diariooficial.interior.gob.cl/publicaciones/' +
        date +
        "/" +
        n +
        "/07/" +
        cve +
        '.pdf">CVE-' +
        cve +
        "</a></td></tr>",
    };
  };
}

function carpeta(t) {
  const ruta = mkdtempSync(join(tmpdir(), "bom-catalogo-"));
  t.after(() => rmSync(ruta, { recursive: true, force: true }));
  return ruta;
}

test("captura por mes, reanuda pendientes y verifica unicidad de CVE entre lotes", async (t) => {
  const consultas = [];
  const ruta = carpeta(t);
  const capturar = (read, dir = ruta) =>
    capturarCatalogo(muestra, "2026-11-30", "2026-12-01", dir, {
      ahora,
      esperar: async () => {},
      read,
    });
  const parcial = await capturar(fuente(consultas, { fallo: "44612" }));
  assert.equal(parcial.pendientes, 1);
  assert.equal(parcial.avisos, 1);
  const completo = await capturar(fuente(consultas));
  assert.equal(completo.completas, 2);
  assert.equal(completo.avisos, 2);
  assert.deepEqual(consultas, ["44612", "44612", "44612", "44613", "44612"]);
  await assert.rejects(capturar(fuente([], { duplicado: true }), carpeta(t)), /CVE repetido/);
  await assert.rejects(
    capturarCatalogo(csv, "2017-07-03", "2026-12-23", carpeta(t), {
      ahora,
      read: fuente(consultas),
    }),
    /90 días/,
  );
});

test("recupera un fallo transitorio sin descargar de nuevo ediciones que ya pasaron", async (t) => {
  const consultas = [];
  const pausas = [];
  const estable = fuente(consultas);
  const temporal = async (entrada) => {
    if (new URL(entrada).searchParams.get("edition") === "44612" && !consultas.includes("44612")) {
      consultas.push("44612");
      throw new Error("red temporal");
    }
    return estable(entrada);
  };
  const r = await capturarCatalogo(muestra, "2026-11-30", "2026-12-01", carpeta(t), {
    ahora,
    esperar: async (ms) => {
      pausas.push(ms);
    },
    read: temporal,
  });
  assert.equal(r.completas, 2);
  assert.equal(r.avisos, 2);
  assert.equal(r.pendientes, 0);
  assert.deepEqual(consultas, ["44612", "44612", "44613"]);
  assert.deepEqual(pausas, [1000, 2000, 1000, 1000]);
});
