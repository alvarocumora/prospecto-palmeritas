import proj4 from "proj4";
import { z } from "zod";
import type { Feature, Polygon } from "geojson";

export const candidateSchema = z
  .object({
    cve: z.string().regex(/^\d{5,10}$/),
    edition: z.string().regex(/^\d{5,6}$/),
    published: z.string().date(),
    datum: z.enum(["PSAD56", "WGS84"]),
    zone: z.union([z.literal(18), z.literal(19)]),
    east_m: z.number().int().min(90000).max(910000),
    north_m: z.number().int().min(3000000).max(8100000),
    width_m: z.number().int().positive().max(50000),
    height_m: z.number().int().positive().max(50000),
    area_ha: z.number().int().positive().max(5000),
  })
  .strict()
  .refine((p) => p.width_m * p.height_m === 10000 * p.area_ha);

export type Candidate = z.infer<typeof candidateSchema>;

export function officialPdf(p: Candidate) {
  const date = p.published.replaceAll("-", "/");
  return `https://www.diariooficial.interior.gob.cl/publicaciones/${date}/${p.edition}/07/${p.cve}.pdf`;
}

export function candidateProjection(p: Candidate) {
  const ellipsoid = p.datum === "PSAD56" ? "+ellps=intl +towgs84=-288,175,-376" : "+datum=WGS84";
  const crs = `+proj=utm +zone=${p.zone} +south ${ellipsoid} +units=m +no_defs`;
  return proj4(crs, "EPSG:4326");
}

export function candidateFeature(p: Candidate): Feature<Polygon, Candidate> {
  const transform = candidateProjection(p);
  const ring = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
  ].map(([x, y]) => {
    const east = p.east_m + (x * p.width_m) / 2;
    const north = p.north_m + (y * p.height_m) / 2;
    const [lon, lat] = transform.forward([east, north]);
    if (!(lon >= -77 && lon <= -65 && lat >= -57 && lat <= -17))
      throw new Error("Vértice fuera del ámbito continental");
    return [lon, lat];
  });
  return {
    type: "Feature",
    id: p.cve,
    properties: p,
    geometry: { type: "Polygon", coordinates: [ring] },
  };
}
