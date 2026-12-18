import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Map, MapLayerMouseEvent } from "maplibre-gl";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { candidateFeature, candidateSchema, officialPdf } from "@/lib/cadastre/bulletinLayer";

const source = "bom-candidates";
const fill = "bom-fill";
const outline = "bom-outline";
const limit = 500;

async function loadCandidates() {
  const { data, error } = await (supabase as SupabaseClient)
    .from("bom_map_candidates")
    .select("cve,edition,published,datum,zone,east_m,north_m,width_m,height_m,area_ha")
    .order("published", { ascending: false })
    .order("cve")
    .limit(limit);
  if (error) throw error;
  return candidateSchema.array().parse(data).map(candidateFeature);
}

type Props = {
  map: Map | null;
  active: boolean;
  toggle: () => void;
};

export function BulletinLayer({ map, active, toggle }: Props) {
  const [cve, select] = useState("");
  const { data, isError, isLoading, refetch } = useQuery({
    queryKey: ["bom-map-candidates"],
    enabled: active,
    queryFn: loadCandidates,
    staleTime: 300000,
    refetchInterval: 900000,
    retry: 1,
  });

  useEffect(() => {
    if (!map || !active || !data?.length) return;
    map.addSource(source, { type: "geojson", data: { type: "FeatureCollection", features: data } });
    map.addLayer({
      id: fill,
      type: "fill",
      source,
      paint: { "fill-color": "#f97316", "fill-opacity": 0.32 },
    });
    map.addLayer({
      id: outline,
      type: "line",
      source,
      paint: { "line-color": "#fb923c", "line-width": 3, "line-dasharray": [3, 2] },
    });
    const pick = (event: MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.cve;
      if (id) select(String(id));
    };
    map.on("click", fill, pick);
    return () => {
      map.off("click", fill, pick);
      if (!map.getStyle()) return;
      if (map.getLayer(outline)) map.removeLayer(outline);
      if (map.getLayer(fill)) map.removeLayer(fill);
      if (map.getSource(source)) map.removeSource(source);
    };
  }, [map, active, data]);

  const current = data?.find((item) => item.properties.cve === cve) ?? data?.[0];
  const p = current?.properties;
  const locate = () => {
    if (!map || !current) return;
    const ring = current.geometry.coordinates[0];
    const xs = ring.map(([x]) => x);
    const ys = ring.map(([, y]) => y);
    const wide = map.getContainer().clientWidth > 700;
    map.fitBounds([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], {
      padding: { left: wide ? 390 : 24, right: 55, top: wide ? 50 : 245, bottom: 90 },
      maxZoom: 15,
    });
  };

  return (
    <div className="border-t border-border px-3 py-2 text-xs">
      <label className="flex cursor-pointer items-center gap-2">
        <input type="checkbox" checked={active} onChange={toggle} />
        <span className="w-5 border-t-2 border-dashed border-orange-400" />
        Pedimentos del Boletín
      </label>
      {active && (
        <div className="mt-2 space-y-2" aria-live="polite">
          {isLoading && <p>Cargando pedimentos…</p>}
          {isError && (
            <button className="underline" onClick={() => void refetch()}>
              No se pudo actualizar. Reintentar
            </button>
          )}
          {data?.length === 0 && <p>Sin polígonos publicados en esta capa.</p>}
          {p && data && (
            <>
              <div className="flex gap-2">
                <select
                  aria-label="Pedimento por CVE y fecha"
                  className="min-w-0 flex-1 rounded border bg-background p-1"
                  value={p.cve}
                  onChange={(e) => select(e.target.value)}
                >
                  {data.map(({ properties: row }) => (
                    <option key={row.cve} value={row.cve}>
                      CVE {row.cve} · {row.published}
                    </option>
                  ))}
                </select>
                <button className="font-semibold underline" disabled={!map} onClick={locate}>
                  Ubicar
                </button>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span>
                  {p.area_ha} ha · {p.datum} · {p.zone}S
                </span>
                <a href={officialPdf(p)} target="_blank" rel="noreferrer" className="underline">
                  PDF oficial
                </a>
              </div>
              <p className="text-muted-foreground">
                {data.length === limit ? "Últimos 500" : data.length} en revisión · Cobertura
                parcial
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
