import { describe, expect, it } from "vitest";
import example from "@/test/fixtures/registry-review.example.json";
import {
  clientReviewSchema,
  formatDate,
  generateReviewToken,
  groupConcessions,
  hectares,
  isReviewTokenFormat,
  linkState,
  projectBounds,
  reviewPackageSchema,
} from "./content";

const pkg = reviewPackageSchema.parse(example);

describe("contenido de la revisión", () => {
  it("rechaza campos internos dentro del contenido del cliente", () => {
    const leak = { ...pkg.client, notes: pkg.internal.notes };
    expect(clientReviewSchema.safeParse(leak).success).toBe(false);
    const nested = structuredClone(pkg.client) as unknown as {
      projects: { concessions: Record<string, unknown>[] }[];
    };
    nested.projects[0].concessions[0].internalNote = "x";
    expect(clientReviewSchema.safeParse(nested).success).toBe(false);
  });

  it("rechaza concesiones de un grupo que no existe y proyectos sin polígonos", () => {
    const orphan = structuredClone(pkg.client);
    orphan.projects[0].concessions[0].group = "nadie";
    expect(clientReviewSchema.safeParse(orphan).success).toBe(false);
    const blank = structuredClone(pkg.client);
    blank.projects[0].concessions.forEach((c) => (c.geometry = null));
    expect(clientReviewSchema.safeParse(blank).success).toBe(false);
  });

  it("suma hectáreas por grupo y encuadra solo lo que tiene polígono", () => {
    const [ridge, valley] = pkg.client.projects;
    expect(hectares(groupConcessions(ridge, "own"))).toBe(900);
    expect(hectares(groupConcessions(valley, "nd"))).toBe(400);
    for (const p of [ridge, valley])
      expect(projectBounds(p).flat().every(Number.isFinite)).toBe(true);
  });

  it("muestra la fecha del dato sin correrla por la zona horaria", () => {
    expect(formatDate("2024-09-01")).toBe("September 1, 2024");
    expect(formatDate("2030-03")).toBe("March 2030");
    expect(formatDate("2026-12-29", "es")).toBe("29 de diciembre de 2026");
  });
});

describe("link privado", () => {
  const now = new Date("2026-12-29T12:00:00Z");
  const row = { token_hash: "h", expires_at: "2027-01-01T00:00:00Z", revoked_at: null };
  it("genera tokens con el formato que valida el servidor", () => {
    const token = generateReviewToken();
    expect(isReviewTokenFormat(token)).toBe(true);
    expect(isReviewTokenFormat(`${token}0`)).toBe(false);
    expect(isReviewTokenFormat(token.replace("gcrev_", "gcsign_"))).toBe(false);
  });
  it("solo está activo con hash, vencimiento futuro y sin anular", () => {
    expect(linkState(row, now)).toBe("active");
    expect(linkState({ ...row, token_hash: null }, now)).toBe("none");
    expect(linkState({ ...row, expires_at: null }, now)).toBe("expired");
    expect(linkState({ ...row, expires_at: "2026-12-29T12:00:00Z" }, now)).toBe("expired");
    expect(linkState({ ...row, revoked_at: "2026-12-28T00:00:00Z" }, now)).toBe("revoked");
  });
});
