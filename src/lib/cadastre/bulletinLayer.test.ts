import { describe, expect, it } from "vitest";
import { candidateFeature, candidateSchema, officialPdf } from "./bulletinLayer";

const row = {
  cve: "2867032",
  edition: "44546",
  published: "2026-09-09",
  zone: 19,
  datum: "PSAD56",
  east_m: 468500,
  north_m: 7150500,
  height_m: 1000,
  width_m: 3000,
  area_ha: 300,
};

describe("pedimentos del Boletín", () => {
  it("mantiene el CVE y el enlace a la edición en un polígono cerrado", () => {
    const p = candidateSchema.parse(row);
    const feature = candidateFeature(p);
    const ring = feature.geometry.coordinates[0];
    expect(ring[0]).toEqual(ring[4]);
    expect(ring[0][0]).toBeCloseTo(-69.33, 1);
    expect(ring[0][1]).toBeCloseTo(-25.76, 1);
    expect(feature.id).toBe(row.cve);
    expect(officialPdf(p)).toBe(
      "https://www.diariooficial.interior.gob.cl/publicaciones/2026/09/09/44546/07/2867032.pdf",
    );
  });

  it("rechaza datos privados, área inconsistente, CVE inválido y huso desconocido", () => {
    for (const bad of [{ holder_rut: "privado" }, { area_ha: 301 }, { cve: "/" }, { zone: 20 }])
      expect(candidateSchema.safeParse({ ...row, ...bad }).success).toBe(false);
  });

  it("no intercambia datum ni dibuja fuera del ámbito esperado", () => {
    const p = candidateSchema.parse(row);
    const other = candidateFeature({ ...p, datum: "WGS84" });
    expect(candidateFeature(p).geometry).not.toEqual(other.geometry);
    expect(() => candidateFeature({ ...p, north_m: 3000000 })).toThrow();
  });
});
