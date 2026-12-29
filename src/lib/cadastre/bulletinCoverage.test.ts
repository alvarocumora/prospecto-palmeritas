import { describe, expect, it } from "vitest";
import { parseCoverage } from "./bulletinCoverage";
const sample = {
  version: 1,
  fuente: "bom-cl-cobertura",
  actualizado: "2025-01-02",
  corte_inventario: "2025-01-01",
  inventariadas: 50,
  cotejadas: 40,
  faltantes: 10,
  adicionales: 1,
  avisos: 200,
  pendientes: 101,
  sin_territorio: 1,
  por_comuna: { Illapel: 100, Salamanca: 100 },
  disponibilidad_acreditada: false,
};
describe("Inventario de Chile", () => {
  it("separa las ediciones adicionales y los territorios superpuestos", () => {
    expect(parseCoverage(sample)?.cotejadas).toBe(40);
    expect(parseCoverage(sample)?.pendientes).toBe(101);
  });
  it("rechaza fechas y contadores inconsistentes o afirmaciones de disponibilidad", () => {
    for (const cambio of [
      { actualizado: "2025-02-30" },
      { corte_inventario: "2099-01-01" },
      { faltantes: 9 },
      { pendientes: 300 },
      { sin_territorio: -1 },
      { por_comuna: {} },
      { por_comuna: { Illapel: 101 } },
      { disponibilidad_acreditada: true },
      { fuente: "otro" },
    ])
      expect(parseCoverage({ ...sample, ...cambio }, Date.parse("2025-02-01"))).toBeNull();
  });
});
