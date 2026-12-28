import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { consolidarArchivo } from "../../scripts/boletin-archivo.mjs";
import {
  capturarLote,
  leerInventario,
  planificarLote,
  seleccionarPendientes,
} from "../../scripts/boletin-backfill.mjs";

test("un inventario oficial truncado no puede inflar la cobertura", (t) => {
  const carpeta = mkdtempSync(join(tmpdir(), "test-cobertura-"));
  t.after(() => rmSync(carpeta, { recursive: true, force: true }));
  const nombre = "catalogo-2026-12-23.csv";
  const archivo = join(carpeta, nombre);
  assert.ok(leerInventario(join("config/boletin-seed", nombre)).startsWith("fecha,edicion"));
  writeFileSync(archivo, "fecha,edicion\n2017-07-03,41798\n");
  assert.throws(() => leerInventario(archivo), /Inventario oficial alterado/);
});

const ahora = new Date("2026-12-23T16:00:00Z");
const csv =
  "fecha,edicion\n2026-10-01,44563\n2026-10-05,44566\n2026-11-02,44588\n2026-11-03,44589\n2026-11-04,44590\n2026-12-01,44613\n2026-12-02,44614\n";
const guardadas = [
  { fecha: "2026-12-01", numero: "44613" },
  { fecha: "2026-12-02", numero: "44614" },
  { fecha: "2026-11-02", numero: "44588" },
  { fecha: "2026-11-03", numero: "44589" },
];

test("selecciona solo ausentes, sin bloquear meses anteriores por un hueco persistente", () => {
  const p = seleccionarPendientes(csv, { ediciones: guardadas }, undefined, ahora);
  assert.equal(p.mes, "2026-10");
  assert.deepEqual(
    p.pendientes.map((e) => e.edition),
    ["44563", "44566"],
  );
  const manual = seleccionarPendientes(csv, { ediciones: guardadas }, "2026-11", ahora);
  assert.deepEqual(
    manual.pendientes.map((e) => e.edition),
    ["44590"],
  );
  assert.equal(
    seleccionarPendientes(csv, { ediciones: guardadas }, "2026-12", ahora).pendientes.length,
    0,
  );
});
test("rechaza edición con fecha contradictoria y mes inválido", () => {
  assert.throws(
    () =>
      seleccionarPendientes(
        csv,
        { ediciones: [{ fecha: "2026-10-04", numero: "44563" }] },
        undefined,
        ahora,
      ),
    /conflictiva/,
  );
  assert.throws(
    () => seleccionarPendientes(csv, { ediciones: [] }, "2026-99", ahora),
    /Mes inválido/,
  );
});

test("la cobertura cuenta sólo ediciones del inventario observado, no copias posteriores", () => {
  const p = seleccionarPendientes(
    csv,
    { ediciones: [...guardadas, { fecha: "2026-12-23", numero: "44631" }] },
    undefined,
    ahora,
  );
  assert.deepEqual(p.cobertura, {
    inventario: 7,
    archivadas: 4,
    pendientes: 3,
    hasta: "2026-12-02",
  });
});

test("la rotación visita cada mes pendiente aunque el mes reciente nunca se recupere", () => {
  const meses = new Set();
  for (let i = 0; i < 3; i++) {
    const fecha = new Date(ahora.getTime() + i * 86400000);
    const p = seleccionarPendientes(csv, { ediciones: guardadas }, undefined, fecha, true);
    meses.add(p.mes);
    assert.ok(p.pendientes.every((e) => !guardadas.some((g) => g.numero === e.edition)));
  }
  assert.deepEqual([...meses].sort(), ["2026-10", "2026-11"]);
  const manual = seleccionarPendientes(csv, { ediciones: guardadas }, "2026-11", ahora, true);
  assert.equal(manual.mes, "2026-11");
});

test("sin pendientes no selecciona lote ni exagera cobertura", () => {
  const ediciones = csv
    .trim()
    .split("\n")
    .slice(1)
    .map((fila) => {
      const [fecha, numero] = fila.split(",");
      return { fecha, numero };
    });
  const p = seleccionarPendientes(csv, { ediciones }, undefined, ahora, true);
  assert.equal(p.mes, null);
  assert.equal(p.pendientes.length, 0);
  assert.equal(p.cobertura.archivadas, 7);
  assert.equal(p.cobertura.pendientes, 0);
  assert.deepEqual(planificarLote(csv, { ediciones }, "", ahora, true), p);
});

test("completa el mes prioritario con huecos vecinos sin cambiar la selección manual", () => {
  const archivo = { ediciones: guardadas };
  const mensual = seleccionarPendientes(csv, archivo, "", ahora);
  const lote = planificarLote(csv, archivo, "", ahora);
  assert.equal(lote.mes, "2026-10 a 2026-11");
  assert.deepEqual(lote.cobertura, mensual.cobertura);
  assert.deepEqual(
    lote.pendientes.map((e) => e.edition),
    ["44563", "44566", "44590"],
  );
  for (const mes of ["2026-10", "2026-11", "2026-12"]) {
    assert.deepEqual(
      planificarLote(csv, archivo, mes, ahora, true),
      seleccionarPendientes(csv, archivo, mes, ahora),
    );
  }
  assert.throws(() => planificarLote(csv, archivo, "2026-13", ahora), /Mes inválido/);
});

test("cuenta 90 días inclusivos y no incorpora una edición del día 91", () => {
  const fechas = "fecha,edicion\n2026-01-01,44001\n2026-01-02,44002\n2026-04-01,44003\n";
  const lote = planificarLote(fechas, { ediciones: [] }, "", ahora);
  assert.deepEqual(
    lote.pendientes.map((p) => p.edition),
    ["44002", "44003"],
  );
  assert.equal(lote.cobertura.pendientes, 3);
});

test("respeta 31 ediciones, la rotación y la reanudación aunque se repitan los fallos", () => {
  const fechas = Array.from({ length: 120 }, (_, i) => {
    const dia = new Date(Date.UTC(2025, 11, 1 + i)).toISOString().slice(0, 10);
    return dia + "," + (43000 + i);
  });
  const inventario = "fecha,edicion\n" + fechas.join("\n") + "\n";
  const archivo = { ediciones: [] };
  const rotados = new Set();
  for (let i = 0; i < 4; i++) {
    const fecha = new Date(ahora.getTime() + i * 86400000);
    const mes = seleccionarPendientes(inventario, archivo, "", fecha, true);
    rotados.add(mes.mes);
    const plan = planificarLote(inventario, archivo, "", fecha, true);
    assert.equal(plan.pendientes.length, 31);
    assert.ok(mes.pendientes.every((p) => plan.pendientes.some((q) => p.edition === q.edition)));
    assert.deepEqual(plan, planificarLote(inventario, archivo, "", fecha, true));
  }
  assert.equal(rotados.size, 4);

  // Simular lotes correctos sucesivos. Sólo cambia la copia del inventario en memoria.
  for (let i = 0; i < 4; i++) {
    const { pendientes } = planificarLote(inventario, archivo, "", ahora);
    assert.equal(pendientes.length, Math.min(31, 120 - 31 * i));
    archivo.ediciones.push(...pendientes.map((e) => ({ fecha: e.date, numero: e.edition })));
  }
  assert.equal(new Set(archivo.ediciones.map((e) => e.numero)).size, 120);
  assert.equal(planificarLote(inventario, archivo, "", ahora).cobertura.pendientes, 0);
});

test("si falla un mes completo, conserva el siguiente y sólo reintenta el que falta", async (t) => {
  const raiz = mkdtempSync(join(tmpdir(), "bom-lote-"));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  const destino = join(raiz, "lote");
  const archivo = join(raiz, "archivo");
  mkdirSync(join(archivo, "ediciones"), { recursive: true });
  const muestra = "fecha,edicion\n2026-10-01,44563\n2026-11-04,44590\n";
  const plan = planificarLote(muestra, { ediciones: [] }, "", ahora);
  const consultas = [];
  const r = await capturarLote(plan, destino, {
    ahora,
    esperar: async () => {},
    read: async (url) => {
      const numero = url.searchParams.get("edition");
      consultas.push(numero);
      if (numero === "44563") throw new Error("Fallo de prueba");
      return {
        ok: true,
        url: String(url),
        text: async () =>
          '<tr><td>PRUEBA / Titular de prueba</td><td><a href="https://www.diariooficial.interior.gob.cl/publicaciones/2026/11/04/44590/07/100011.pdf">CVE-100011</a></td></tr>',
      };
    },
  });
  assert.deepEqual(consultas, ["44563", "44563", "44563", "44590"]);
  assert.equal(r.completas, 1);
  assert.equal(r.pendientes, 1);
  assert.equal(consolidarArchivo(archivo, destino, ahora).nuevas, 1);
  const catalogo = JSON.parse(readFileSync(join(archivo, "catalogo.json"), "utf8"));
  const siguiente = planificarLote(muestra, catalogo, "", ahora);
  assert.deepEqual(
    siguiente.pendientes.map((e) => e.edition),
    ["44563"],
  );
});
