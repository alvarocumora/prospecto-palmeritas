import { useEffect, useRef, useState } from "react";
import type { FeatureCollection } from "geojson";
import type { Map as MapLibreMap } from "maplibre-gl";
import { projectBounds, ringsOf, type ReviewProject } from "@/lib/registryReview/content";
import { COPY, type Lang } from "./copy";
import { DRAW_ORDER, MAP, markFor } from "./mapStyle";

type Props = {
  project: ReviewProject;
  selected: string[];
  onPick: (names: string[]) => void;
  lang: Lang;
};

/** Plano del catastro sobre relieve real. MapLibre es el motor 2D de la plataforma. */
export function ReviewMap({ project, selected, onPick, lang }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const pick = useRef(onPick);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [moved, setMoved] = useState(false);
  const t = COPY[lang];
  pick.current = onPick;

  useEffect(() => {
    let cancelled = false;
    let instance: MapLibreMap | null = null;
    let sizes: ResizeObserver | null = null;
    const el = host.current;
    if (!el) return;

    const start = async () => {
      const [{ default: maplibregl }] = await Promise.all([
        import("maplibre-gl"),
        import("maplibre-gl/dist/maplibre-gl.css"),
      ]);
      if (cancelled) return;
      const layers = project.groups
        .slice()
        .sort((a, b) => DRAW_ORDER.indexOf(a.role) - DRAW_ORDER.indexOf(b.role));

      instance = new maplibregl.Map({
        container: el,
        bounds: projectBounds(project),
        fitBoundsOptions: { padding: 28 },
        minZoom: 8,
        maxZoom: 16,
        attributionControl: false,
        cooperativeGestures: true,
        trackResize: false,
        dragRotate: false,
        pitchWithRotate: false,
        style: {
          version: 8,
          sources: {
            dem: {
              type: "raster-dem",
              tiles: [`${window.location.origin}/api/terrain/{z}/{x}/{y}`],
              encoding: "terrarium",
              tileSize: 256,
              maxzoom: 13,
            },
            concessions: { type: "geojson", data: toGeoJson(project) },
            leaders: { type: "geojson", data: leaders(project) },
          },
          layers: [
            { id: "ground", type: "background", paint: { "background-color": MAP.ground } },
            {
              id: "relief",
              type: "hillshade",
              source: "dem",
              paint: {
                "hillshade-shadow-color": MAP.shade,
                "hillshade-highlight-color": MAP.light,
                "hillshade-accent-color": "#84683F",
                "hillshade-exaggeration": 0.62,
                "hillshade-illumination-direction": 315,
              },
            },
            ...layers.flatMap((g) => {
              const m = markFor(g);
              const filter = ["==", ["get", "group"], g.key] as ["==", ["get", string], string];
              return [
                {
                  id: `fill:${g.key}`,
                  type: "fill" as const,
                  source: "concessions",
                  filter,
                  paint: { "fill-color": m.fill, "fill-opacity": m.fillOpacity },
                },
                ...(m.halo
                  ? [
                      {
                        id: `halo:${g.key}`,
                        type: "line" as const,
                        source: "concessions",
                        filter,
                        paint: {
                          "line-color": MAP.pale,
                          "line-width": m.width + 2,
                          "line-opacity": 0.75,
                        },
                      },
                    ]
                  : []),
                {
                  id: `line:${g.key}`,
                  type: "line" as const,
                  source: "concessions",
                  filter,
                  paint: {
                    "line-color": m.line,
                    "line-width": m.width,
                    ...(m.dash ? { "line-dasharray": m.dash } : {}),
                  },
                },
              ];
            }),
            {
              id: "selected",
              type: "line",
              source: "concessions",
              filter: ["in", ["get", "name"], ["literal", []]],
              layout: { "line-join": "round" },
              paint: { "line-color": "#FFFFFF", "line-width": 4.5 },
            },
            {
              id: "leaders",
              type: "line",
              source: "leaders",
              paint: { "line-color": MAP.ink, "line-width": 1.2 },
            },
          ],
        },
      });
      map.current = instance;
      const m = instance;
      m.touchZoomRotate.disableRotation();
      // Mientras nadie lo mueva, el encuadre sigue al tamaño (giro del teléfono, ventana).
      let touched = false;
      m.on("movestart", (e) => {
        if (!("originalEvent" in e) || !e.originalEvent) return;
        touched = true;
        setMoved(true);
      });
      sizes = new ResizeObserver(() => {
        if (!el.clientWidth) return;
        m.resize();
        if (!touched) m.fitBounds(projectBounds(project), { padding: 28, duration: 0 });
      });
      sizes.observe(el);
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      m.addControl(new maplibregl.ScaleControl({ unit: "metric", maxWidth: 110 }), "bottom-right");

      const fills = layers.map((g) => `fill:${g.key}`).reverse();
      m.on("click", (e) => {
        const names = m
          .queryRenderedFeatures(e.point, { layers: fills })
          .map((f) => String(f.properties.name));
        pick.current([...new Set(names)]);
      });
      m.on("mousemove", (e) => {
        m.getCanvas().style.cursor = m.queryRenderedFeatures(e.point, { layers: fills }).length
          ? "pointer"
          : "";
      });

      // Rótulos en HTML: el proyecto no sirve fuentes de mapa propias.
      const small = el.clientWidth < 560;
      for (const g of project.groups) {
        if (!g.labelAt) continue;
        const node = document.createElement("span");
        node.className = "rr-label";
        node.dataset.role = g.role;
        node.textContent = g.label;
        const anchor = !g.labelTo ? "center" : g.labelTo[0] < g.labelAt[0] ? "left" : "right";
        new maplibregl.Marker({ element: node, anchor }).setLngLat(g.labelAt).addTo(m);
      }
      if (!small)
        for (const c of project.concessions) {
          if (!c.tag || !c.geometry) continue;
          const pts = ringsOf(c).flat();
          const node = document.createElement("span");
          node.className = "rr-tag";
          node.dataset.role = project.groups.find((g) => g.key === c.group)?.role;
          node.textContent = c.tag;
          new maplibregl.Marker({ element: node, anchor: "top-left", offset: [4, 2] })
            .setLngLat([Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))])
            .addTo(m);
        }
      m.on("load", () => !cancelled && setReady(true));
    };

    // Cada plano se monta al acercarse: dos mapas no se cargan a la vez.
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        start().catch(() => !cancelled && setFailed(true));
      },
      { rootMargin: "400px" },
    );
    seen.observe(el);
    return () => {
      cancelled = true;
      seen.disconnect();
      sizes?.disconnect();
      instance?.remove();
      map.current = null;
      setReady(false);
      setMoved(false);
    };
  }, [project]);

  useEffect(() => {
    if (!ready) return;
    map.current?.setFilter("selected", ["in", ["get", "name"], ["literal", selected]]);
  }, [selected, ready]);

  const reset = () => {
    map.current?.fitBounds(projectBounds(project), {
      padding: 28,
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 500,
    });
    setMoved(false);
  };

  return (
    <div className="relative" data-surface="canvas">
      <div
        ref={host}
        role="region"
        data-ready={ready}
        aria-label={t.mapLabel(project.name)}
        className="rr-map h-[420px] w-full overflow-hidden rounded-brand-sm md:h-[600px]"
        style={{ background: MAP.ground }}
      />
      {failed && (
        <p role="alert" className="absolute inset-x-4 top-4 bg-surface-3 p-3 text-sm text-content">
          {t.mapError}
        </p>
      )}
      {moved && (
        <button
          type="button"
          onClick={reset}
          className="absolute left-3 top-3 min-h-11 rounded-brand-sm bg-surface-3 px-3 text-sm font-medium text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-brand"
        >
          {t.reset}
        </button>
      )}
    </div>
  );
}

function leaders(p: ReviewProject): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: p.groups.flatMap((g) =>
      g.labelAt && g.labelTo
        ? [
            {
              type: "Feature" as const,
              properties: {},
              geometry: { type: "LineString" as const, coordinates: [g.labelTo, g.labelAt] },
            },
          ]
        : [],
    ),
  };
}

function toGeoJson(p: ReviewProject): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: p.concessions
      .filter((c) => c.geometry)
      .map((c) => ({
        type: "Feature" as const,
        properties: { name: c.name, group: c.group },
        geometry: c.geometry!,
      })),
  };
}
