import { describe, it, expect } from "vitest";
import { bulletinId, completeFeatures, cleanTerm, rolParts, statusClass } from "./searchFlow";
import { neighbors, footprint } from "./neighbors";
import type { Polygon } from "geojson";

const box = (x: number): Polygon => ({
  type: "Polygon",
  coordinates: [
    [
      [x, -30],
      [x + 1, -30],
      [x + 1, -29],
      [x, -29],
      [x, -30],
    ],
  ],
});
const row = (x: number, n: number) => ({
  geometry: box(x),
  properties: { NUMERO_ROL: n, DV_ROL: 0, SITUACION_CONCESION: "CONSTITUIDA" },
});
const fc = {
  type: "FeatureCollection",
  features: [row(-71, 1), row(-70.5, 2), row(-70.5, 3), row(-70, 4), row(-69, 5)],
};
describe("Catastro público", () => {
  it("distingue CVE de roles y conserva DV cero", () => {
    expect(bulletinId("cve 2867032")).toBe("2867032");
    expect(bulletinId("2867032")).toBeUndefined();
    expect(rolParts("114.011.868-0")?.[2]).toBe("0");
    expect(cleanTerm("Ñuble, ()%")).toBe("Ñuble");
  });
  it("diferencia eliminada, en trámite y desconocida", () => {
    expect(statusClass("ELIMINADA")).toContain("red");
    expect(statusClass("En trámite")).toContain("amber");
    expect(statusClass(null)).not.toContain("emerald");
  });
  it("bloquea exportaciones incompletas", () => {
    expect(completeFeatures({ features: [] })).toEqual([]);
    expect(() =>
      completeFeatures({ features: [], properties: { exceededTransferLimit: true } }),
    ).toThrow();
    expect(() => completeFeatures({ features: Array(2000) })).toThrow();
    expect(() => completeFeatures({})).toThrow();
  });
  it("omite el propio rol, distingue bordes y une cruces repetidos", () => {
    const r = neighbors(box(-71), "001-0", fc);
    expect(r.rows.map((v) => v.rol)).toEqual(["2-0", "3-0", "4-0"]);
    expect(r.rows[2].ha).toBe(0);
    expect(r.covered / r.total).toBeCloseTo(0.5);
  });
  it("no interpreta respuestas truncadas ni polígonos inválidos como libres", () => {
    expect(() => neighbors(box(-71), "1-0", { ...fc, exceededTransferLimit: true })).toThrow();
    expect(footprint(null)).toBeNull();
    expect(footprint(box(500000))).toBeNull();
  });
});
