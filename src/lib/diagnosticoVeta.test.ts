import { it, expect } from "vitest";
import { avisosField, estadoField } from "./diagnosticoVeta";
const fecha = "2026-12-23T12:00:00Z";
const reporte = {
  dispositivo: "ee124629-ba71-40aa-a906-0d08d11b0796",
  plataforma: "ios",
  version: "1.9",
  recibido: fecha,
  ultima_sync: null,
  corte: false,
  guardado: "listo",
  fase: "quieto",
  mapa: null,
  pendientes: 0,
  rechazados: 0,
} as const;
it("solo compara versiones numéricas con mínimo explícito y distingue inactividad de desconexión", () => {
  const ahora = Date.parse(fecha);
  expect(avisosField(reporte, { ios: null, android: "2" }, ahora)).toEqual([]);
  expect(avisosField(reporte, { ios: "1.10", android: null }, ahora + 86400000)).toEqual([
    "Actualizar a 1.10",
    "Sin reporte hace 24 h o más",
  ]);
  expect(
    avisosField({ ...reporte, version: "1.10.1" }, { ios: "1.9", android: null }, ahora),
  ).toEqual([]);
});
it("un reporte inválido no es una lista vacía y evita campos adicionales", () => {
  const minimas = { ios: null, android: null };
  expect(
    estadoField.safeParse({ minimas, reportes: [{ ...reporte, pendientes: -1 }] }).success,
  ).toBe(false);
  expect(estadoField.parse({ minimas, reportes: [{ ...reporte, lat: -27 }] }).reportes[0]).toEqual(
    reporte,
  );
  expect(
    avisosField(
      { ...reporte, mapa: "tiempo", pendientes: 3, guardado: "error" },
      minimas,
      Date.parse(fecha),
    ),
  ).toEqual(["Error al guardar", "Mapa sin respuesta", "En cola · 3"]);
});

it("avisa de un corte aunque se haya recuperado la conexión", () => {
  expect(
    avisosField({ ...reporte, corte: true }, { ios: null, android: null }, Date.parse(fecha)),
  ).toEqual(["Corte de conexión"]);
});
