import { useEffect, useState } from "react";
import { ClaimCoverage } from "./ClaimCoverage";
import { Search, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { Map, MapLayerMouseEvent } from "maplibre-gl";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { candidateFeature, candidateSchema, officialPdf } from "@/lib/cadastre/bulletinLayer";

const source = "bom-candidates";
const fill = "bom-fill";
const outline = "bom-outline";
const limit = 500;

async function loadCandidates(filter: string) {
  const query = (supabase as SupabaseClient)
    .from("bom_map_candidates")
    .select("cve,edition,published,datum,zone,east_m,north_m,width_m,height_m,area_ha")
    .order("published", { ascending: false })
    .order("cve");
  const { data, error } = await (filter ? query.eq("cve", filter).limit(1) : query.limit(limit));
  if (error) throw error;
  return candidateSchema.array().parse(data).map(candidateFeature);
}

type Props = {
  map: Map | null;
  active: boolean;
  initialCve?: string;
  toggle: () => void;
  onPick?: () => void;
  onLocate?: () => void;
};

export function BulletinLayer({ map, active, initialCve = "", toggle, onPick, onLocate }: Props) {
  const [input, setInput] = useState(initialCve);
  const [filter, setFilter] = useState(initialCve);
  const [invalid, setInvalid] = useState(false);
  const [hits, setHits] = useState<string[]>([]);
  const [cve, select] = useState(initialCve);
  const { data, isError, isLoading, refetch } = useQuery({
    queryKey: ["bom-map-candidates", filter],
    enabled: active,
    queryFn: () => loadCandidates(filter),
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
      const ids = Array.from(new Set(event.features?.map((f) => String(f.properties.cve))));
      if (!ids.length) return;
      setHits(ids);
      select(ids[0]);
      onPick?.();
    };
    map.on("click", fill, pick);
    return () => {
      map.off("click", fill, pick);
      if (!map.getStyle()) return;
      if (map.getLayer(outline)) map.removeLayer(outline);
      if (map.getLayer(fill)) map.removeLayer(fill);
      if (map.getSource(source)) map.removeSource(source);
    };
  }, [map, active, data, onPick]);

  const current = data?.find((item) => item.properties.cve === cve) ?? data?.[0];
  const p = current?.properties;
  useEffect(() => {
    if (!active || !map || !p || !map.getLayer(fill)) return;
    const selected = ["==", ["get", "cve"], p.cve];
    map.setPaintProperty(fill, "fill-opacity", ["case", selected, 0.55, 0.18]);
    map.setPaintProperty(outline, "line-width", ["case", selected, 4, 2]);
  }, [active, map, p, data]);

  const search = (value: string) => {
    const id = value.trim().replace(/^CVE[\s-]*/i, "");
    if (value.trim() && !/^\d{5,10}$/.test(id)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setFilter(id);
    setInput(id);
    setHits([]);
    select(id);
  };

  const locate = () => {
    if (!map || !current) return;
    const ring = current.geometry.coordinates[0];
    const xs = ring.map(([x]) => x);
    const ys = ring.map(([, y]) => y);
    const { clientWidth, clientHeight } = map.getContainer();
    const wide = clientWidth > 700;
    const bottom = Math.min(165, Math.floor(clientHeight / 3));
    onLocate?.();
    map.fitBounds([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], {
      padding: { left: wide ? 390 : 24, right: 72, top: 64, bottom },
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
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              search(input);
            }}
          >
            <div className="relative min-w-0 flex-1">
              <input
                type="text"
                aria-label="Buscar en la capa por CVE"
                aria-invalid={invalid}
                inputMode="numeric"
                value={input}
                onChange={(e) => {
                  setInvalid(false);
                  setInput(e.target.value);
                }}
                placeholder="CVE de cualquier fecha"
                className="h-10 w-full rounded-md border bg-background px-3 pr-9 text-sm"
              />
              {(input || filter) && (
                <button
                  type="button"
                  aria-label="Volver a los últimos pedimentos"
                  className="absolute inset-y-0 right-0 px-2"
                  onClick={() => search("")}
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="flex items-center gap-1 rounded-md bg-primary px-3 text-primary-foreground"
            >
              <Search className="size-4" /> Buscar
            </button>
          </form>
          {invalid && <p role="alert">Ingresa un CVE de 5 a 10 dígitos.</p>}
          {isLoading && <p>Cargando pedimentos…</p>}
          {isError && (
            <button className="underline" onClick={() => void refetch()}>
              No se pudo actualizar. Reintentar
            </button>
          )}
          {data?.length === 0 && (
            <p>
              {filter
                ? `CVE ${filter} sin geometría en esta capa. No indica terreno libre.`
                : "Sin polígonos publicados en esta capa."}
            </p>
          )}
          {p && data && (
            <>
              {hits.length > 1 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span>En este punto</span>
                  {hits.map((id) => (
                    <button
                      key={id}
                      aria-pressed={id === p.cve}
                      className="rounded border px-2 py-1.5 aria-pressed:bg-accent"
                      onClick={() => select(id)}
                    >
                      {id}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <select
                  aria-label="Pedimento por CVE y fecha"
                  className="h-10 min-w-0 flex-1 rounded-md border bg-background px-2"
                  value={p.cve}
                  onChange={(e) => {
                    setHits([]);
                    select(e.target.value);
                  }}
                >
                  {data.map(({ properties: row }) => (
                    <option key={row.cve} value={row.cve}>
                      CVE {row.cve} · {row.published}
                    </option>
                  ))}
                </select>
                <button
                  className="rounded-md border px-3 font-semibold hover:bg-accent"
                  disabled={!map}
                  onClick={locate}
                >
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
              <ClaimCoverage key={p.cve} candidate={p} />
              <p className="text-muted-foreground">
                {filter ? "Por CVE" : data.length} · En revisión · Cobertura parcial
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
