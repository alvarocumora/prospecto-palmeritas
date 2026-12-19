import { describe, expect, it } from "vitest";
import {
  boletinAvisosQuerySchema,
  mapBoletinAviso,
  regionLikePattern,
  regionMatches,
} from "./boletinAvisos";

const NOW = new Date("2026-12-19T17:00:00.000Z");

describe("consulta pública de avisos del Boletín", () => {
  it("usa los últimos 30 días y 500 avisos por defecto", () => {
    const result = boletinAvisosQuerySchema(NOW).parse({});
    expect(result).toEqual({ desde: "2026-11-20", hasta: "2026-12-19", limite: 500 });
  });

  it("acepta 120 días corridos y rechaza 121", () => {
    const schema = boletinAvisosQuerySchema(NOW);
    expect(schema.safeParse({ desde: "2026-08-22", hasta: "2026-12-19" }).success).toBe(true);
    expect(schema.safeParse({ desde: "2026-08-21", hasta: "2026-12-19" }).success).toBe(false);
  });

  it("rechaza fechas inexistentes, rangos invertidos y límites fuera de 1–2000", () => {
    const schema = boletinAvisosQuerySchema(NOW);
    expect(schema.safeParse({ desde: "2026-02-30" }).success).toBe(false);
    expect(schema.safeParse({ desde: "2026-12-19", hasta: "2026-12-18" }).success).toBe(false);
    expect(schema.safeParse({ limite: "0" }).success).toBe(false);
    expect(schema.safeParse({ limite: "2001" }).success).toBe(false);
    expect(schema.safeParse({ limite: "2000" }).success).toBe(true);
  });

  it("compara regiones sin tildes ni mayúsculas y acota la consulta SQL", () => {
    expect(regionMatches("Región Metropolitana", "region metropolitana")).toBe(true);
    expect(regionMatches("REGIÓN DE VALPARAÍSO", "valparaiso")).toBe(true);
    expect(regionMatches("RegiXn Metropolitana", "region")).toBe(false);
    expect(regionMatches(null, "metropolitana")).toBe(false);
    expect(regionLikePattern("Región de Valparaíso")).toBe("%r_g__n d_ v_lp_r__s_%");
  });

  it("expone únicamente los campos públicos y renombra el candidato", () => {
    const rowWithPrivateFields = {
      publication_number: "2867032",
      publication_date: "2026-12-17",
      publication_type: "pedimento",
      concession_name: "CONCESION DE REFERENCIA",
      region: "Región de Coquimbo",
      provincia: "Choapa",
      comuna: "Los Vilos",
      area_ha: 300,
      source_url: "https://www.diariooficial.interior.gob.cl/publicaciones/2867032.pdf",
      holder_name: "NO PUBLICAR",
      holder_rut: "NO PUBLICAR",
      raw_payload: { privado: true },
      id: "interno",
    };
    const aviso = mapBoletinAviso(rowWithPrivateFields, {
      cve: "2867032",
      datum: "PSAD56",
      zone: 19,
      east_m: 468500,
      north_m: 7150500,
      width_m: 3000,
      height_m: 1000,
      area_ha: 300,
    });

    expect(Object.keys(aviso)).toEqual([
      "cve",
      "fecha",
      "tipo",
      "nombre",
      "region",
      "provincia",
      "comuna",
      "ha",
      "pdf",
      "candidato",
    ]);
    expect(aviso.candidato).toEqual({
      datum: "PSAD56",
      huso: 19,
      este: 468500,
      norte: 7150500,
      ancho: 3000,
      alto: 1000,
      ha: 300,
    });
    expect(JSON.stringify(aviso)).not.toContain("NO PUBLICAR");
    expect(mapBoletinAviso(rowWithPrivateFields).candidato).toBeNull();
  });
});
