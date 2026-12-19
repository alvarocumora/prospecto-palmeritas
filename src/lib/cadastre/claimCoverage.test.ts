import { describe, expect, it } from "vitest";
import { candidateProjection, type Candidate } from "./bulletinLayer";
import { measureCoverage } from "./claimCoverage";

const claim: Candidate = {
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
const crs = candidateProjection(claim);
function box(left: number, right: number, bottom = -500, top = 500) {
  return [
    [left, bottom],
    [right, bottom],
    [right, top],
    [left, top],
    [left, bottom],
  ].map(([x, y]) => crs.forward([claim.east_m + x, claim.north_m + y]));
}

function record(id: number, coordinates: number[][][]) {
  return {
    properties: { NUMERO_ROL: id, DV_ROL: 0, SITUACION_CONCESION: "EN TRAMITE" },
    geometry: { type: "Polygon", coordinates },
  };
}

describe("cruce del Boletín", () => {
  it("disuelve el solape y excluye el contacto de borde", () => {
    const result = measureCoverage(claim, {
      type: "FeatureCollection",
      features: [
        record(11, [box(500, 1600)]),
        record(12, [box(1000, 1600)]),
        record(13, [box(1500, 1800)]),
      ],
    });
    expect(result.covered).toBeCloseTo(100, 2);
    expect(result.matches.map((m) => m.rol)).toEqual(["11-0", "12-0"]);
    expect(result.matches[1].ha).toBeCloseTo(50, 2);
  });

  it("descuenta huecos en geometrías múltiples", () => {
    const item = record(1, [box(-1500, 1500), box(-500, 500, -250, 250).reverse()]);
    const geometry = { type: "MultiPolygon", coordinates: [item.geometry.coordinates] };
    const result = measureCoverage(claim, {
      type: "FeatureCollection",
      features: [{ ...item, geometry }],
    });
    expect(result.covered).toBeCloseTo(250, 2);
  });

  it("no interpreta truncamiento ni geometría ausente como cero", () => {
    const empty = { type: "FeatureCollection", features: [] };
    expect(measureCoverage(claim, empty).covered).toBe(0);
    for (const bad of [
      { exceededTransferLimit: true },
      { properties: { exceededTransferLimit: true } },
      { features: [{ geometry: null }] },
      { error: { code: 500 } },
    ]) {
      expect(() => measureCoverage(claim, { ...empty, ...bad })).toThrow();
    }
  });
});
