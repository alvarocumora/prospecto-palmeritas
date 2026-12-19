import { featureCollection, intersect, multiPolygon, polygon, union } from "@turf/turf";
import type { MultiPolygon, Polygon, Position } from "geojson";
import { z } from "zod";
import { SNGM_CONCESIONES_URL } from "../sngm";
import { candidateFeature, candidateProjection, type Candidate } from "./bulletinLayer";

const point = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const ring = z
  .array(point)
  .min(4)
  .refine((r) => r[0][0] === r.at(-1)?.[0] && r[0][1] === r.at(-1)?.[1]);
const rings = z.array(ring).min(1);
const code = z.union([z.string().trim().min(1), z.number()]);
export const response = z.object({
  type: z.literal("FeatureCollection"),
  exceededTransferLimit: z.literal(false).optional(),
  properties: z.object({ exceededTransferLimit: z.literal(false).optional() }).nullish(),
  error: z.never().optional(),
  features: z
    .array(
      z.object({
        properties: z.object({
          NUMERO_ROL: code,
          DV_ROL: code,
          NOMBRE: z.string().nullish(),
          SITUACION_CONCESION: z.enum(["CONSTITUIDA", "EN TRAMITE"]),
        }),
        geometry: z.discriminatedUnion("type", [
          z.object({ type: z.literal("Polygon"), coordinates: rings }),
          z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(rings).min(1) }),
        ]),
      }),
    )
    .max(199),
});

// Planar square metres in the original UTM grid, excluding interior rings.
function hectares(shape: Polygon | MultiPolygon) {
  const parts = shape.type === "Polygon" ? [shape.coordinates] : shape.coordinates;
  let total = 0;
  for (const part of parts) {
    part.forEach((path, index) => {
      let twice = 0;
      for (let i = 1; i < path.length; i++) {
        const [x, y] = path[i - 1];
        const [a, b] = path[i];
        twice += x * b - a * y;
      }
      total += (index ? -1 : 1) * Math.abs(twice);
    });
  }
  return total / 20000;
}

export function measureCoverage(p: Candidate, raw: unknown) {
  const { features } = response.parse(raw);
  const transform = candidateProjection(p);
  const project = (position: Position) => {
    const [x, y] = transform.inverse([position[0], position[1]]);
    return [Math.round((x - p.east_m) * 1000) / 1000, Math.round((y - p.north_m) * 1000) / 1000];
  };
  const frame = polygon(candidateFeature(p).geometry.coordinates.map((r) => r.map(project)));
  const matches = features.flatMap(({ properties: props, geometry: g }) => {
    const parts = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    const shape = multiPolygon(parts.map((part) => part.map((r) => r.map(project))));
    const clip = intersect(featureCollection<Polygon | MultiPolygon>([frame, shape]));
    if (!clip) return [];
    return [
      {
        rol: `${props.NUMERO_ROL}-${props.DV_ROL}`,
        name: props.NOMBRE,
        status: props.SITUACION_CONCESION,
        ha: hectares(clip.geometry),
        clip,
      },
    ];
  });
  const merged =
    matches.length > 1 ? union(featureCollection(matches.map((m) => m.clip))) : matches[0]?.clip;
  if (matches.length && !merged) throw new Error("Unión inválida");
  const covered = merged ? hectares(merged.geometry) : 0;
  if (!(covered >= 0 && covered <= p.area_ha + 0.01)) throw new Error("Área inválida");
  return {
    covered: Math.min(covered, p.area_ha),
    matches: matches.sort((a, b) => b.ha - a.ha),
  };
}

export async function fetchCoverage(p: Candidate, signal: AbortSignal) {
  const path = candidateFeature(p).geometry.coordinates[0];
  const xs = path.map(([x]) => x);
  const ys = path.map(([, y]) => y);
  return measureCoverage(
    p,
    await requestNeighbors(
      [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      signal,
    ),
  );
}

export async function requestNeighbors(bounds: number[], signal: AbortSignal) {
  const query = new URLSearchParams({
    where: "SITUACION_CONCESION IN ('CONSTITUIDA','EN TRAMITE')",
    geometryType: "esriGeometryEnvelope",
    geometry: bounds.join(","),
    spatialRel: "esriSpatialRelIntersects",
    outFields: "NUMERO_ROL,DV_ROL,NOMBRE,SITUACION_CONCESION",
    inSR: "4326",
    outSR: "4326",
    resultRecordCount: "200",
    returnGeometry: "true",
    f: "geojson",
  });
  const res = await fetch(`${SNGM_CONCESIONES_URL}/query?${query}`, { signal });
  if (!res.ok) throw new Error("Consulta incompleta");
  return res.json() as Promise<unknown>;
}
