import assert from "node:assert/strict";
import test from "node:test";
import { seleccionarPendientes } from "../../scripts/boletin-backfill.mjs";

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
});
