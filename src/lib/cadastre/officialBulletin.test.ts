import { describe, expect, it } from "vitest";
import { BOM, fetchOfficialIndex, issueUrl, parseIndex } from "./officialBulletin";

const page = new URL(BOM + "?date=17-12-2026&edition=44626");
const pdf =
  "https://www.diariooficial.interior.gob.cl/publicaciones/2026/12/17/44626/07/2918261.pdf";
const html = `<tr><td>IMPERIO 30 / Titular de prueba</td>
  <td><a href="${pdf}">Ver PDF (CVE-2918261)</a></td></tr>`;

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
        ? response(link + html + html)
        : response(html.replaceAll("2918261", "2918827"), String(input)),
    );
    expect(rows.length).toBe(2);
    expect(rows[1].publication_type).toBe("manifestacion");
  });
  it("no reporta éxito ante una portada vacía", async () => {
    await expect(fetchOfficialIndex(async () => response(""))).rejects.toThrow();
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
