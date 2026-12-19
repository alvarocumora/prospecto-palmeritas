import {
  area,
  bbox,
  booleanIntersects,
  feature,
  featureCollection,
  intersect,
  union,
} from "@turf/turf";
import type { Geometry, Polygon, MultiPolygon } from "geojson";
import { requestNeighbors, response } from "./claimCoverage";

type Shape = Polygon | MultiPolygon;
export function footprint(g: Geometry | null) {
  if (!g || (g.type !== "Polygon" && g.type !== "MultiPolygon")) return null;
  try {
    const [w, s, e, n] = bbox(g, { recompute: true });
    if (!(w >= -180 && e <= 180 && s >= -90 && n <= 90 && w < e && s < n && area(g) > 0))
      return null;
    return { geometry: g, bounds: [w, s, e, n] as [number, number, number, number] };
  } catch {
    return null;
  }
}

export function neighbors(g: Shape, code: string, raw: unknown) {
  const frame = feature(g);
  const clips: GeoJSON.Feature<Shape>[] = [];
  const normalize = (v: string) => v.trim().replace(/^0+/, "").toUpperCase();
  const rows = response.parse(raw).features.flatMap(({ properties: p, geometry }) => {
    const rol = `${p.NUMERO_ROL}-${p.DV_ROL}`;
    if (normalize(rol) === normalize(code)) return [];
    const other = feature<Shape>(geometry);
    if (!booleanIntersects(frame, other)) return [];
    const clip = intersect(featureCollection<Shape>([frame, other]));
    if (clip) clips.push(clip);
    return [
      { rol, name: p.NOMBRE, status: p.SITUACION_CONCESION, ha: clip ? area(clip) / 10000 : 0 },
    ];
  });
  const merged = clips.length > 1 ? union(featureCollection(clips)) : clips[0];
  if (clips.length && !merged) throw new Error("Cruce inválido");
  const total = area(frame) / 10000;
  const covered = merged ? area(merged) / 10000 : 0;
  if (!(total > 0 && covered >= 0 && covered <= total + 0.01)) throw new Error("Área inválida");
  return { rows: rows.sort((a, b) => b.ha - a.ha), total, covered: Math.min(total, covered) };
}
export async function analyzeNeighbors(g: Shape, code: string, signal: AbortSignal) {
  const shape = footprint(g);
  if (!shape) throw new Error("Geometría no disponible");
  return neighbors(g, code, await requestNeighbors(shape.bounds, signal));
}
