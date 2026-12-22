import { describe, expect, it } from "vitest";
import { BOM, fetchOfficialIndex, issueUrl, parseIndex } from "./officialBulletin";

const page = new URL(BOM + "?date=17-12-2026&edition=44626");
const pdf =
  "https://www.diariooficial.interior.gob.cl/publicaciones/2026/12/17/44626/07/2918261.pdf";
const html = `<tr><td>IMPERIO 30 / Titular de prueba</td>
  <td><a href="${pdf}">Ver PDF (CVE-2918261)</a></td></tr>`;
const header = (level: number, text: string) =>
  `<tr><td class="title${level}">${text}</td><td></td></tr>`;

function response(body: string, url = page.href) {
  return Object.defineProperty(new Response(body), "url", { value: url });
}

describe("índice oficial de minería", () => {
  it("guarda CVE, fuente y fecha sin inventar coordenadas", () => {
    const [row] = parseIndex(html, page).rows;
    expect(row.content_hash).toBe("bom-cl:2918261");
    expect(row.concession_name).toBe("IMPERIO 30");
    expect(row.publication_date).toBe("2026-12-17");
    expect(row.source_url).toBe(pdf);
    expect("centroid_lat" in row).toBe(false);
    expect(row.region).toBeNull();
    expect(row.provincia).toBeNull();
  });
  it("aplica los encabezados de la tabla y limpia la provincia al cambiar de región", () => {
    const notice = (id: number) => html.replaceAll("2918261", String(id));
    const rows = parseIndex(
      header(3, "PEDIMENTOS MINEROS") +
        header(4, "REGI&Oacute;N DE ATACAMA") +
        header(5, "Provincia de <b>Copiap&oacute;</b>") +
        notice(10001) +
        notice(10002) +
        header(5, "Provincia de Huasco") +
        notice(10003) +
        header(4, "REGIÓN DE COQUIMBO") +
        notice(10004) +
        header(3, "OTRA SECCIÓN") +
        notice(10005),
      page,
    ).rows;
    expect(rows.map(({ region, provincia }) => [region, provincia])).toEqual([
      ["REGIÓN DE ATACAMA", "Copiapó"],
      ["REGIÓN DE ATACAMA", "Copiapó"],
      ["REGIÓN DE ATACAMA", "Huasco"],
      ["REGIÓN DE COQUIMBO", null],
      [null, null],
    ]);
    expect(rows[0].concession_name).toBe("IMPERIO 30");
    expect(rows[0].holder_name).toBe("Titular de prueba");
  });
  it("ignora texto ajeno a las cabeceras y no hereda ubicaciones inválidas", () => {
    const headers = `<tr><td class="otra title4">REGIÓN METROPOLITANA DE SANTIAGO</td></tr>
      <tr><td class=title5>Provincia de Santiago</td></tr>`;
    const rows = parseIndex(
      headers +
        html.replace("IMPERIO 30", "REGIÓN DE ATACAMA") +
        '<tr><td class="title5">Sin provincia</td></tr>' +
        html +
        '<tr><td class="title4">Sin región</td></tr>' +
        html,
      page,
    ).rows;
    expect(rows.map(({ region, provincia }) => [region, provincia])).toEqual([
      ["REGIÓN METROPOLITANA DE SANTIAGO", "Santiago"],
      ["REGIÓN METROPOLITANA DE SANTIAGO", null],
      [null, null],
    ]);
  });
  it("rechaza PDF externo y CVE o edición inconsistentes", () => {
    for (const bad of [
      html.replace("www.diariooficial", "example"),
      html.replace("44626", "44625"),
      html.replace("CVE-2918261", "CVE-2918262"),
    ]) {
      expect(() => parseIndex(bad, page)).toThrow();
    }
  });
  it("recorre secciones de la misma edición y deduplica CVE", async () => {
    const link =
      '<a href="?date=17-12-2026&amp;edition=44626&amp;subseccion=7100">Manifestaciones</a>';
    const rows = await fetchOfficialIndex(async (input) =>
      String(input) === BOM
        ? response(link + '<tr><td class="title4">REGIÓN DE ATACAMA</td></tr>' + html + html)
        : response(html.replaceAll("2918261", "2918827"), String(input)),
    );
    expect(rows.length).toBe(2);
    expect(rows[0].region).toBe("REGIÓN DE ATACAMA");
    expect(rows[1].region).toBeNull();
    expect(rows[1].publication_type).toBe("manifestacion");
  });
  it("no reporta éxito ante una portada vacía", async () => {
    await expect(fetchOfficialIndex(async () => response(""))).rejects.toThrow();
  });
  it("conserva solo la ubicación compartida por todas las apariciones de un CVE", async () => {
    const atacama = header(4, "REGIÓN DE ATACAMA");
    const copiapo = header(5, "Provincia de Copiapó");
    const first = atacama + copiapo + html;
    for (const [middle, region, provincia] of [
      [first, "REGIÓN DE ATACAMA", "Copiapó"],
      [header(5, "Provincia de Huasco") + html, "REGIÓN DE ATACAMA", null],
      [atacama + html, "REGIÓN DE ATACAMA", null],
      [header(4, "REGIÓN DE COQUIMBO") + copiapo + html, null, null],
      [header(3, "OTRA SECCIÓN") + html, null, null],
    ] as const) {
      const rows = await fetchOfficialIndex(async () => response(first + middle + first));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ publication_number: "2918261", region, provincia });
    }
  });
});

describe("recuperación de ediciones", () => {
  const issue = { date: "2026-12-17", edition: "44626" };
  it("usa exclusivamente la edición solicitada", async () => {
    const rows = await fetchOfficialIndex(async (url) => {
      expect(String(url)).toBe(page.href);
      return response(html);
    }, issue);
    expect(rows[0].raw_payload.edition).toBe(issue.edition);
  });
  it("rechaza fechas imposibles y parámetros extra", () => {
    expect(() => issueUrl("2024-02-30", "44626")).toThrow();
    expect(() => issueUrl("2024-01-01", "44626&subseccion=1")).toThrow();
  });
  it("rechaza redirecciones a otra edición", async () => {
    await expect(
      fetchOfficialIndex(async () => response(html), {
        date: "2025-02-01",
        edition: "44000",
      }),
    ).rejects.toThrow();
  });
  it("no acepta un CVE parcial o contradictorio", async () => {
    expect(() => parseIndex(html.replace("CVE-2918261", "CVE-29182610"), page)).toThrow();
    await expect(
      fetchOfficialIndex(async () => response(html + html.replace("IMPERIO 30", "OTRA"))),
    ).rejects.toThrow();
  });
});
