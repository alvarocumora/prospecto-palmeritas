import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ChevronUp, Download, MapPin } from "lucide-react";
import type { Map } from "maplibre-gl";
import { getConcessionByCode } from "@/lib/catastroPublic.functions";
import { statusClass } from "@/lib/cadastre/searchFlow";
import { footprint, analyzeNeighbors } from "@/lib/cadastre/neighbors";
import { LegalPanel, PatentePagoPanel } from "./ConcessionChecks";
import { WatchlistButton } from "./WatchlistButton";

const ha = (n: number) =>
  n > 0 && n < 0.01 ? "<0,01" : n.toLocaleString("es-CL", { maximumFractionDigits: 2 });
const action =
  "min-h-10 px-3 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1 hover:bg-muted disabled:opacity-50";
type Props = {
  code: string;
  mode: "locate" | "detail" | "analyze";
  map: Map | null;
  close: () => void;
};

export function MapConcession({ code, mode, map, close }: Props) {
  const [expanded, expand] = useState(mode !== "locate");
  const [analysis, analyze] = useState(mode === "analyze");
  const [checks, check] = useState(false);
  const [focus, locate] = useState(mode === "locate" ? 1 : 0);
  const start = useRef<number | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const get = useServerFn(getConcessionByCode);
  const detail = useQuery({
    queryKey: ["map-concession", code],
    queryFn: () => get({ data: { code, withGeometry: true } }),
    retry: 1,
  });
  const c = detail.data;
  const expiration = c?.expires_at
    ? new Date(/^\d{12,13}$/.test(c.expires_at) ? Number(c.expires_at) : c.expires_at)
    : null;
  const shape = footprint(c?.geometry ?? null);
  const report = useQuery({
    queryKey: ["map-neighbors", code, detail.dataUpdatedAt],
    enabled: analysis && !!shape,
    retry: false,
    queryFn: ({ signal }) =>
      analyzeNeighbors(
        shape!.geometry,
        code,
        AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      ),
  });
  useEffect(() => {
    back.current?.focus();
  }, []);
  useEffect(() => {
    const target = footprint(c?.geometry ?? null);
    if (!map || !target || !focus) return;
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const wide = w >= 900;
    map.addSource("active-claim", {
      type: "geojson",
      data: { type: "Feature", properties: {}, geometry: target.geometry },
    });
    map.addLayer({
      id: "active-outline",
      type: "line",
      source: "active-claim",
      paint: { "line-color": "#22d3ee", "line-width": 4 },
    });
    map.fitBounds(target.bounds, {
      padding: {
        left: 24,
        right: wide ? 442 : 40,
        top: 72,
        bottom: wide ? 48 : Math.min(Math.floor(h * 0.38) + 44, h - 100),
      },
      maxZoom: 16,
    });
    return () => {
      if (map.getLayer("active-outline")) map.removeLayer("active-outline");
      if (map.getSource("active-claim")) map.removeSource("active-claim");
    };
  }, [map, c, focus]);
  const result = report.data;
  return (
    <aside
      aria-label="Ficha de concesión"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
      className={`absolute z-[610] inset-x-2 bottom-9 min-[900px]:left-auto min-[900px]:right-14 min-[900px]:w-[370px] min-[900px]:max-h-[calc(100%-7rem)] rounded-xl border bg-background shadow-xl overflow-y-auto overscroll-contain text-xs print:hidden ${expanded ? "max-h-[min(78%,calc(100%-7rem))]" : "max-h-[min(38%,calc(100%-7rem))]"}`}
    >
      <div
        className="sticky top-0 bg-background border-b flex items-center justify-between px-3 z-10"
        onTouchStart={(e) => {
          start.current = e.touches[0].clientY;
        }}
        onTouchEnd={(e) => {
          if (start.current !== null) {
            const dy = e.changedTouches[0].clientY - start.current;
            if (Math.abs(dy) > 35) expand(dy < 0);
            start.current = null;
          }
        }}
      >
        <button ref={back} onClick={close} className="flex items-center gap-2 min-h-11">
          <ArrowLeft className="size-4" />
          Volver al mapa
        </button>
        <button
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
          className="min-h-11 flex gap-1 items-center"
        >
          {expanded ? "Reducir" : "Ampliar"}
          <ChevronUp className={expanded ? "size-4 rotate-180" : "size-4"} />
        </button>
      </div>
      <div className="p-4 space-y-3">
        <p className="font-mono">ROL {code}</p>
        {detail.isPending ? (
          <p role="status">Cargando ficha…</p>
        ) : !c ? (
          <div role="alert">
            Ficha no disponible.{" "}
            <button className="underline" onClick={() => void detail.refetch()}>
              Reintentar
            </button>
          </div>
        ) : (
          <>
            <h2 className="font-semibold text-base">{c.name || code}</h2>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`rounded px-2 py-1 ${statusClass(c.status)}`}>
                {c.status || "Sin estado"}
              </span>
              {c.concession_type} · {c.area_ha == null ? "Sin superficie" : ha(c.area_ha) + " ha"}
            </div>
            <p>
              {c.holder || "Titular sin informar"} ·{" "}
              {[c.commune, c.region].filter(Boolean).join(" · ")}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                className={action}
                disabled={!shape || !map}
                onClick={() => {
                  locate((n) => n + 1);
                  expand(false);
                }}
              >
                <MapPin className="size-4" />
                Ubicar
              </button>
              <button
                className={action}
                disabled={!shape}
                onClick={() => {
                  analyze(!analysis);
                  expand(true);
                }}
              >
                {analysis ? "Ocultar análisis" : "Analizar"}
              </button>
              <button
                className={action}
                onClick={() => {
                  check(!checks);
                  expand(true);
                }}
              >
                Patente y Boletín
              </button>
            </div>
            {!shape && (
              <p>Sin polígono verificable. No se puede estimar la superficie sin cruce.</p>
            )}
            {!map && <p>Mapa no disponible. Puedes consultar la ficha en modo lista.</p>}
            {expanded && (
              <>
                <p className="text-muted-foreground">
                  {c.source === "cadastre_national" ? "Catastro Geocapitals" : "SERNAGEOMIN"} ·{" "}
                  {c.last_synced_at
                    ? new Date(c.last_synced_at).toLocaleString("es-CL")
                    : "Fecha de sincronización no informada"}{" "}
                  · Vencimiento{" "}
                  {expiration && Number.isFinite(expiration.getTime())
                    ? expiration.toLocaleDateString("es-CL", { timeZone: "UTC" })
                    : "sin confirmar"}
                </p>
                {analysis && shape && (
                  <section aria-live="polite" className="border rounded-lg p-3 space-y-2">
                    <h3 className="font-semibold">Cruce con otras concesiones</h3>
                    {report.isFetching ? (
                      <p>Consultando SERNAGEOMIN…</p>
                    ) : report.isError || !result ? (
                      <p>
                        Información insuficiente.{" "}
                        <button className="underline" onClick={() => void report.refetch()}>
                          Reintentar
                        </button>
                      </p>
                    ) : (
                      <>
                        <strong>{ha(result.covered)} ha superpuestas</strong>
                        <p>
                          {ha(result.total - result.covered)} ha sin cruce detectado de{" "}
                          {ha(result.total)} ha geométricas.
                        </p>
                        <p className="text-muted-foreground">
                          SERNAGEOMIN · {new Date(report.dataUpdatedAt).toLocaleString("es-CL")} ·
                          Constituidas y en trámite. Excluye el propio rol y publicaciones sin
                          incorporar. Área estimada sin doble conteo. No acredita terreno libre.
                        </p>
                        <ul className="divide-y">
                          {result.rows.map((r, i) => (
                            <li key={r.rol + i}>
                              <Link
                                className="block py-2 underline"
                                target="_blank"
                                rel="noopener"
                                to="/catastro/c/$code"
                                params={{ code: r.rol }}
                              >
                                {r.name} · {r.rol} · {r.status} ·{" "}
                                {r.ha ? ha(r.ha) + " ha" : "Contacto de borde"}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </section>
                )}
                {checks && (
                  <>
                    <LegalPanel code={code} />
                    <PatentePagoPanel rol={code} />
                  </>
                )}
                <WatchlistButton code={code} />
                <div className="flex flex-wrap gap-2">
                  {shape && (
                    <a
                      className={action}
                      download={code + ".geojson"}
                      href={
                        "data:application/geo+json;charset=utf-8," +
                        encodeURIComponent(
                          JSON.stringify({
                            type: "Feature",
                            geometry: shape.geometry,
                            properties: {
                              code,
                              name: c.name,
                              status: c.status,
                              source: c.source,
                              synced: c.last_synced_at,
                            },
                          }),
                        )
                      }
                    >
                      <Download className="size-4" />
                      GeoJSON
                    </a>
                  )}
                  <Link
                    className={action}
                    target="_blank"
                    rel="noopener"
                    to="/catastro/c/$code"
                    params={{ code }}
                  >
                    Ficha en otra pestaña
                  </Link>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
