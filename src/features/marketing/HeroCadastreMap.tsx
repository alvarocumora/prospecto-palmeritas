import { useEffect, useRef, useState } from "react";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import cholqui from "@/data/geo/cholqui_catastro_sngm.geojson?raw";
import losverdes from "@/data/geo/losverdes_catastro_sngm.geojson?raw";
import type { PreviewArea } from "./HeroGeospatial";

/** Same local archived polygons as the static preview, with no titular or RUT exposed. */
function sourceFor(area: PreviewArea) {
  const original = JSON.parse(area === "cholqui" ? cholqui : losverdes) as FeatureCollection<
    Polygon | MultiPolygon
  >;
  const data: FeatureCollection<Polygon | MultiPolygon> = {
    type: "FeatureCollection",
    features: original.features.map(({ geometry }) => ({
      type: "Feature",
      geometry,
      properties: {},
    })),
  };
  const positions = data.features.flatMap(({ geometry }) =>
    geometry.type === "Polygon" ? geometry.coordinates.flat() : geometry.coordinates.flat(2),
  );
  const bounds: [[number, number], [number, number]] = [
    [Math.min(...positions.map((p) => p[0])), Math.min(...positions.map((p) => p[1]))],
    [Math.max(...positions.map((p) => p[0])), Math.max(...positions.map((p) => p[1]))],
  ];
  return { data, bounds };
}

export default function HeroCadastreMap({
  area,
  atlas = false,
}: {
  area: PreviewArea;
  atlas?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | undefined;
    let observer: ResizeObserver | undefined;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      cancelled = true;
      observer?.disconnect();
      map?.remove();
      map = undefined;
      setState("failed");
    }, 12000);

    const init = async () => {
      try {
        const [module] = await Promise.all([
          import("maplibre-gl"),
          import("maplibre-gl/dist/maplibre-gl.css"),
        ]);
        if (cancelled || !container.current) return;
        const ml = module.default ?? module;
        const { data, bounds } = sourceFor(area);
        const style: StyleSpecification = {
          version: 8,
          sources: {
            basemap: {
              type: "raster",
              tiles: [
                "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
              ],
              tileSize: 256,
              attribution: "Esri World Imagery",
            },
            archive: { type: "geojson", data },
          },
          layers: [
            { id: "background", type: "background", paint: { "background-color": "#0d1824" } },
            { id: "imagery", type: "raster", source: "basemap", paint: { "raster-opacity": 0.75 } },
            {
              id: "archive-fill",
              type: "fill",
              source: "archive",
              paint: { "fill-color": "#e4a77c", "fill-opacity": 0.12 },
            },
            {
              id: "archive-line",
              type: "line",
              source: "archive",
              paint: { "line-color": "#f0bb8f", "line-width": 1.6 },
            },
          ],
        };
        map = new ml.Map({
          container: container.current,
          style,
          bounds,
          fitBoundsOptions: {
            padding:
              atlas && container.current.clientWidth >= 1024
                ? {
                    top: 105,
                    bottom: 145,
                    left: Math.round(container.current.clientWidth * 0.42),
                    right: 64,
                  }
                : 35,
            duration: 0,
            maxZoom: 13,
          },
          cooperativeGestures: true,
          pitchWithRotate: false,
          dragRotate: false,
          scrollZoom: false,
          attributionControl: { compact: true },
        });
        map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
        if (atlas) {
          // The mobile caption wraps depending on width, font size and locale.
          // Place map UI above its measured upper edge, never under the legend.
          const root = map.getContainer();
          const caption = root.closest("figure")?.querySelector("figcaption");
          const zoom = root.querySelector<HTMLElement>(".maplibregl-ctrl-top-right");
          const attribution = root.querySelector<HTMLElement>(".maplibregl-ctrl-bottom-right");
          const positionControls = () => {
            const rect = root.getBoundingClientRect();
            const captionTop = caption?.getBoundingClientRect().top ?? rect.bottom;
            const footerSpace = Math.max(12, rect.bottom - captionTop + 12);
            const desktop = root.clientWidth >= 1024;
            if (zoom) {
              zoom.style.top = desktop
                ? "104px"
                : `${Math.max(8, rect.height - footerSpace - 112)}px`;
              zoom.style.right = "12px";
            }
            if (attribution) {
              attribution.style.bottom = `${footerSpace}px`;
              attribution.style.right = "12px";
            }
          };
          positionControls();
          if (typeof ResizeObserver !== "undefined") {
            observer = new ResizeObserver(positionControls);
            observer.observe(root);
            if (caption) observer.observe(caption);
          }
        }
        map.once("load", () => {
          if (cancelled) return;
          window.clearTimeout(timer);
          setState("ready");
        });
      } catch {
        if (!cancelled) {
          window.clearTimeout(timer);
          observer?.disconnect();
          map?.remove();
          map = undefined;
          setState("failed");
        }
      }
    };
    void init();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      observer?.disconnect();
      map?.remove();
    };
  }, [area, atlas]);

  return (
    <>
      <div
        ref={container}
        role="region"
        aria-label="Mapa interactivo de contornos archivados"
        inert={state !== "ready"}
        aria-hidden={state !== "ready"}
        className={`absolute inset-0 ${state === "ready" ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />
      {state !== "ready" && (
        <p
          role="status"
          className="pointer-events-none absolute right-4 top-3 z-10 max-w-[50%] rounded-full bg-[#08151b]/90 px-3 py-2 text-[11px] text-slate-200 lg:top-24"
        >
          {state === "loading"
            ? "Cargando mapa interactivo…"
            : "Mapa interactivo no disponible; vista de archivo."}
        </p>
      )}
    </>
  );
}
