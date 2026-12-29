import { MapToolbar } from "@/features/catastro-public/MapToolbar";
import { MapConcession } from "@/features/catastro-public/MapConcession";
import { bulletinId, statusClass, completeFeatures } from "@/lib/cadastre/searchFlow";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useInfiniteQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  Search,
  Layers,
  SlidersHorizontal,
  ChevronDown,
  X,
  Ghost,
  Download,
  Printer,
  ExternalLink,
} from "lucide-react";
import { BulletinCoveragePanel } from "@/features/catastro-public/BulletinCoveragePanel";
import { BulletinLayer } from "@/features/catastro-public/BulletinLayer";
import {
  CatastroWorkbench,
  type DesignSeed,
} from "@/features/catastro-workbench/CatastroWorkbench";
import { PublicCatastroShell } from "@/features/catastro-public/PublicCatastroShell";
import { CatastroProjectPage } from "@/features/catastro-project/CatastroProjectPage";
import { useProjects } from "@/hooks/useProjects";
import { useAuth } from "@/hooks/useAuth";
import { searchConcessions } from "@/lib/catastroPublic.functions";
import { SNGM_CONCESIONES_URL, SNGM_ELIMINADAS_POLY_URL } from "@/lib/sngm";
import { searchGlobalCadastre } from "@/lib/cadastre.functions";
import { featuresToCSV, featuresToGeoJSON, type ConcesionFeature } from "@/lib/catastroExport";

const searchSchema = z.object({
  lat: z.coerce.number().optional().catch(undefined),
  lng: z.coerce.number().optional().catch(undefined),
  z: z.coerce.number().optional().catch(undefined),
  tipo: z.enum(["all", "exploracion", "explotacion"]).optional().catch(undefined),
  sit: z.enum(["all", "constituida", "tramite", "eliminada"]).optional().catch(undefined),
  base: z.enum(["satelite", "calles"]).optional().catch(undefined),
  elim: z.coerce.boolean().optional().catch(undefined),
  pais: z.enum(["CL", "PE", "BR", "ZM", "MW"]).optional().catch(undefined),
  project: z.string().uuid().optional().catch(undefined),
  vista: z.enum(["explorar", "proyecto"]).optional().catch(undefined),
});

export const Route = createFileRoute("/catastro/mapa")({
  validateSearch: (s: Record<string, unknown>) => searchSchema.parse(s),
  head: () => ({
    meta: [
      { title: "Mapa Nacional de Concesiones Mineras de Chile · Geocapitals" },
      {
        name: "description",
        content:
          "Mapa interactivo nacional de concesiones mineras de Chile en tiempo real desde SERNAGEOMIN. Busca por titular, RUT o código, filtra por tipo y situación.",
      },
      { property: "og:title", content: "Mapa Nacional Catastro Minero · Geocapitals" },
      {
        property: "og:description",
        content:
          "Visualiza todas las concesiones mineras vigentes en Chile sobre cartografía Esri.",
      },
      { rel: "canonical", href: "/catastro/mapa" },
    ],
  }),
  component: CatastroUnificado,
});

/** Catastro único: un mismo módulo con dos vistas (explorar país / mis proyectos). */
function CatastroUnificado() {
  const { vista } = Route.useSearch();
  return vista === "proyecto" ? <ProjectWorkspace /> : <NationalCatastroMap />;
}

function CatastroModeTabs({ active }: { active: "explorar" | "proyecto" }) {
  const cls = (on: boolean) =>
    `flex-1 min-h-11 grid place-items-center rounded-md text-sm transition-colors ${
      on ? "bg-im-cobalt-deep text-white" : "text-muted-foreground hover:text-foreground"
    }`;
  return (
    <div className="flex gap-1 rounded-lg bg-surface p-1">
      <Link to="/catastro/mapa" search={{}} className={cls(active === "explorar")}>
        Explorar países
      </Link>
      <Link
        to="/catastro/mapa"
        search={{ vista: "proyecto" }}
        className={cls(active === "proyecto")}
      >
        Mis proyectos
      </Link>
    </div>
  );
}

function ProjectWorkspace() {
  const { user, loading } = useAuth();
  const { project } = Route.useSearch();
  const { projects, active, setActiveId, loading: projectsLoading } = useProjects();
  const requested = projects.find((item) => item.id === project);
  useEffect(() => {
    if (user && requested && active?.id !== requested.id) setActiveId(requested.id);
  }, [user, requested, active?.id, setActiveId]);
  return (
    <PublicCatastroShell>
      <div className="px-4 pt-3">
        <CatastroModeTabs active="proyecto" />
      </div>
      {loading ? (
        <p className="p-8 text-sm text-muted-foreground">Cargando…</p>
      ) : user && project && (projectsLoading || active?.id !== project) ? (
        <p className="p-8 text-sm text-content-subtle">
          {projectsLoading || requested
            ? "Activando proyecto…"
            : "Este proyecto no está disponible en tu workspace."}
        </p>
      ) : user ? (
        <CatastroProjectPage />
      ) : (
        <div className="mx-auto max-w-md p-10 text-center space-y-3">
          <h2 className="font-serif text-2xl">Catastro de tus proyectos</h2>
          <p className="text-sm text-muted-foreground">
            Ingresa para ver tus concesiones, titulares, patentes, conflictos y vigilancia.
          </p>
          <Link
            to="/auth"
            search={
              {
                redirect: "/catastro/mapa?vista=proyecto" + (project ? "&project=" + project : ""),
              } as never
            }
            className="inline-block rounded bg-primary px-4 py-2 text-sm text-primary-foreground"
          >
            Ingresar
          </Link>
        </div>
      )}
    </PublicCatastroShell>
  );
}

// La capa nacional tiene ~103.000 polígonos: solo se piden al servidor desde
// este zoom. Bajo ese nivel mostramos un aviso en vez de un mapa "vacío".
const LAYER_MIN_ZOOM = 9;

type TipoFilter = "all" | "exploracion" | "explotacion";
type SituacionFilter = "all" | "constituida" | "tramite" | "eliminada";
type Basemap = "satelite" | "calles";

const BASEMAPS: Record<Basemap, string> = {
  satelite:
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  calles:
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
};

const SITUACION_SQL: Record<Exclude<SituacionFilter, "all">, string> = {
  constituida: "CONSTITUIDA",
  tramite: "EN TRAMITE",
  eliminada: "ELIMINADA",
};

/** Construye el WHERE de SERNAGEOMIN a partir de los filtros activos. */
function buildWhere(tipo: TipoFilter, situacion: SituacionFilter): string {
  const clauses: string[] = [];
  if (tipo !== "all")
    clauses.push(`TIPO_CONCESION = '${tipo === "exploracion" ? "EXPLORACION" : "EXPLOTACION"}'`);
  if (situacion !== "all") clauses.push(`SITUACION_CONCESION = '${SITUACION_SQL[situacion]}'`);
  if (situacion === "all") clauses.push("SITUACION_CONCESION <> 'ELIMINADA'");
  return clauses.join(" AND ");
}

type Pais = "CL" | "PE" | "BR" | "ZM" | "MW";

/** Jurisdicciones del visor universal: centro, zoom y capa oficial (MapServer). */
const PAISES: Record<
  Pais,
  {
    label: string;
    flag: string;
    inst: string;
    center: [number, number];
    zoom: number;
    mapServer?: string;
    layer?: number;
  }
> = {
  CL: { label: "Chile", flag: "🇨🇱", inst: "SERNAGEOMIN", center: [-31.63, -71.17], zoom: 11 },
  PE: {
    label: "Perú",
    flag: "🇵🇪",
    inst: "INGEMMET",
    center: [-12.05, -76.2],
    zoom: 9,
    mapServer:
      "https://geocatmin.ingemmet.gob.pe/arcgis/rest/services/SERV_CATASTRO_MINERO_WGS84/MapServer",
    layer: 0,
  },
  BR: {
    label: "Brasil",
    flag: "🇧🇷",
    inst: "ANM",
    center: [-19.92, -43.94],
    zoom: 9,
    mapServer: "https://geo.anm.gov.br/arcgis/rest/services/SIGMINE/dados_anm/MapServer",
    layer: 0,
  },
  ZM: {
    label: "Zambia",
    flag: "🇿🇲",
    inst: "Landfolio",
    center: [-12.8, 28.2],
    zoom: 9,
    mapServer: "https://ags1.landfolio.com/arcgis/rest/services/ProdPortal/ZambiaPortal/MapServer",
    layer: 0,
  },
  MW: {
    label: "Malawi",
    flag: "🇲🇼",
    inst: "Landfolio",
    center: [-13.9, 33.8],
    zoom: 8,
    mapServer:
      "https://demo.landfolio.com/arcgis/rest/services/Malawi/MapPortal_ActiveLicenses/MapServer",
    layer: 1,
  },
};

/** Paleta cartográfica institucional (el motor WebGL necesita valores literales).
 * Cruza tipo (exploración/explotación) y situación (constituida/trámite/eliminada). */
const MAP_COLORS = {
  explotacionConst: "#1D4ED8",
  exploracionConst: "#059669",
  explotacionTram: "#EA580C",
  exploracionTram: "#EAB308",
  eliminada: "#64748B",
  otro: "#5b6b80",
};

const UP = (k: string) => ["upcase", ["to-string", ["get", k]]];
const IS_ELIM = ["in", "ELIMIN", UP("SITUACION_CONCESION")];
const IS_TRAM = ["in", "TRAMITE", UP("SITUACION_CONCESION")];
const IS_EXPLOT = ["in", "EXPLOTA", UP("TIPO_CONCESION")];

/** Expresión MapLibre equivalente a colorForConcesion. */
const SITUACION_EXPR = [
  "case",
  IS_ELIM,
  MAP_COLORS.eliminada,
  ["all", IS_TRAM, IS_EXPLOT],
  MAP_COLORS.explotacionTram,
  IS_TRAM,
  MAP_COLORS.exploracionTram,
  IS_EXPLOT,
  MAP_COLORS.explotacionConst,
  ["in", "EXPLORA", UP("TIPO_CONCESION")],
  MAP_COLORS.exploracionConst,
  MAP_COLORS.otro,
] as unknown as import("maplibre-gl").ExpressionSpecification;

/** Color por tipo + situación legal (señal de due-diligence). */
function colorForSituacion(situacion: unknown, tipo?: unknown): string {
  const s = String(situacion ?? "").toUpperCase();
  const t = String(tipo ?? "").toUpperCase();
  if (s.includes("ELIMIN")) return MAP_COLORS.eliminada;
  const tram = s.includes("TRAMITE") || s.includes("TRÁMITE");
  if (t.includes("EXPLOTA")) return tram ? MAP_COLORS.explotacionTram : MAP_COLORS.explotacionConst;
  if (t.includes("EXPLORA")) return tram ? MAP_COLORS.exploracionTram : MAP_COLORS.exploracionConst;
  return tram ? MAP_COLORS.exploracionTram : MAP_COLORS.otro;
}

type SelectedProps = Record<string, unknown>;
function expiryLabel(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return "Sin información";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sin información";
  return date.toLocaleDateString("es-CL", { timeZone: "UTC" });
}

function rolOf(p: SelectedProps): string {
  const dv = String(p.DV_ROL ?? "").trim();
  return p.NUMERO_ROL == null ? "" : `${p.NUMERO_ROL}${dv ? `-${dv}` : ""}`;
}

// Nacional (todo Chile). Distinto de src/components/ops/CatastroMap.tsx, que es
// el mapa de catastro a nivel de proyecto — no confundir los dos nombres.
type MapPanel =
  | { kind: "search" | "map" | "legend" }
  | { kind: "tools"; preview?: SelectedProps; seed?: DesignSeed }
  | { kind: "preview"; properties: SelectedProps }
  | { kind: "card"; code: string; mode: "locate" | "detail" | "analyze" };

function NationalCatastroMap() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  const mapRef = useRef<HTMLDivElement>(null);
  // Motor canónico MapLibre GL (mismo que el visor del terminal).
  const mapObjRef = useRef<import("maplibre-gl").Map | null>(null);
  const featuresRef = useRef<{ vigentes: ConcesionFeature[]; eliminadas: ConcesionFeature[] }>({
    vigentes: [],
    eliminadas: [],
  });
  const fetchSeq = useRef(0);

  const [region, setRegion] = useState("");
  const [commune, setCommune] = useState("");
  const [term, submit] = useState("");
  const [cve, setCve] = useState("");
  const [revision, bump] = useState(0);
  const [panel, setPanel] = useState<MapPanel>({ kind: "search" });
  const searchOpen = panel.kind === "search";
  const toolsOpen = panel.kind === "tools";
  const editing = useRef(false);
  const selected =
    panel.kind === "preview" ? panel.properties : panel.kind === "tools" ? panel.preview : null;
  const searchButton = useRef<HTMLButtonElement>(null);
  const toolsButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const closeTools = () => {
    setPanel({ kind: "map" });
    toolsButton.current?.focus();
  };
  const dismissPanel = () => {
    if (panel.kind === "tools" && panel.preview) {
      setPanel({ kind: "tools", seed: panel.seed });
      toolsButton.current?.focus();
      return;
    }
    setPanel({ kind: "map" });
    searchButton.current?.focus();
  };
  const showSearch = () => {
    setPanel({ kind: "search" });
    requestAnimationFrame(() => searchInput.current?.focus({ preventScroll: true }));
  };
  const preview = (properties: SelectedProps) => {
    if (editing.current) return;
    setPanel((current) =>
      current.kind === "tools"
        ? { ...current, preview: properties }
        : { kind: "preview", properties },
    );
  };
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [q, setQ] = useState("");
  const [needsZoom, setNeedsZoom] = useState(false);
  const [layerLoading, setLayerLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [loadedFilters, markLoaded] = useState("");
  const [featureCount, setFeatureCount] = useState<number | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const [tipo, setTipo] = useState<TipoFilter>(search.tipo ?? "all");
  const [situacion, setSituacion] = useState<SituacionFilter>(search.sit ?? "all");
  const [basemap, setBasemap] = useState<Basemap>(search.base ?? "satelite");
  useEffect(() => {
    const on = (e: Event) => setBasemap((e as CustomEvent<Basemap>).detail);
    window.addEventListener("catastro:basemap", on);
    return () => window.removeEventListener("catastro:basemap", on);
  }, []);
  const [showEliminadas, setShowEliminadas] = useState<boolean>(!!search.elim);
  const [showBulletin, setShowBulletin] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const revealBulletin = useCallback(() => {
    setPanel((current) => (current.kind === "tools" ? current : { kind: "search" }));
    setShowFilters(false);
  }, []);
  const [pais, setPais] = useState<Pais>(search.pais ?? "CL");

  const stateRef = useRef({ tipo, situacion, basemap, showEliminadas, navigate, pais });
  stateRef.current = { tipo, situacion, basemap, showEliminadas, navigate, pais };

  const syncUrl = () => {
    const map = mapObjRef.current;
    if (!map) return;
    const st = stateRef.current;
    const c = map.getCenter();
    st.navigate({
      to: "/catastro/mapa",
      search: {
        lat: Number(c.lat.toFixed(5)),
        lng: Number(c.lng.toFixed(5)),
        z: Math.round(map.getZoom() * 100) / 100,
        tipo: st.tipo === "all" ? undefined : st.tipo,
        sit: st.situacion === "all" ? undefined : st.situacion,
        base: st.basemap === "satelite" ? undefined : st.basemap,
        elim: st.showEliminadas ? true : undefined,
        pais: st.pais === "CL" ? undefined : st.pais,
      },
      replace: true,
    });
  };
  const syncUrlRef = useRef(syncUrl);
  syncUrlRef.current = syncUrl;

  const search$ = useServerFn(searchConcessions);
  const [liveOnly, setLiveOnly] = useState(false);
  const criteria = {
    q: term,
    limit: 20,
    region: region.trim() || undefined,
    commune: commune.trim() || undefined,
    type: tipo === "all" ? undefined : tipo,
    situation:
      situacion === "all"
        ? undefined
        : (SITUACION_SQL[situacion] as "CONSTITUIDA" | "EN TRAMITE" | "ELIMINADA"),
  };
  type Page = { offset: number; source?: "cadastre_national" | "sernageomin" };
  const searchResult = useInfiniteQuery({
    queryKey: ["cl-concessions", criteria, liveOnly],
    enabled: pais === "CL" && !!term,
    initialPageParam: { offset: 0, source: liveOnly ? "sernageomin" : undefined } as Page,
    queryFn: ({ pageParam }) => search$({ data: { ...criteria, ...pageParam } }),
    getNextPageParam: (last): Page | undefined =>
      last.nextOffset == null ? undefined : { offset: last.nextOffset, source: last.source },
    refetchOnWindowFocus: false,
    retry: 1,
    staleTime: 60000,
  });
  const rows = searchResult.data?.pages.flatMap((page) => page.results) ?? [];
  const uniqueRows = [...new Map(rows.map((r) => [r.code, r] as const)).values()];
  const hasResults = uniqueRows.length > 0;
  const firstFailed = searchResult.isError && !searchResult.isFetchNextPageError;
  const global$ = useServerFn(searchGlobalCadastre);
  const globalMutation = useMutation({
    mutationFn: (term: string) => global$({ data: { country: pais, q: term } }),
  });

  /** Consulta SERNAGEOMIN (ArcGIS REST, GeoJSON) por extensión visible. */
  const queryExtent = async (url: string, where: string) => {
    const map = mapObjRef.current!;
    const b = map.getBounds();
    const params = new URLSearchParams({
      where,
      geometry: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(","),
      geometryType: "esriGeometryEnvelope",
      inSR: "4326",
      spatialRel: "esriSpatialRelIntersects",
      outFields: "*",
      outSR: "4326",
      geometryPrecision: "5",
      maxAllowableOffset: String(Math.max(0.00001, 360 / 2 ** (map.getZoom() + 9))),
      resultRecordCount: "2000",
      f: "geojson",
    });
    const res = await fetch(`${url}/query?${params}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {
      features?: ConcesionFeature[];
      error?: { message?: string };
    };
    if (json.error) throw new Error(json.error.message ?? "error ArcGIS");
    return completeFeatures(json);
  };

  const refreshFeatures = async () => {
    const map = mapObjRef.current;
    if (!map) return;
    const st = stateRef.current;
    const tooFar = map.getZoom() < LAYER_MIN_ZOOM;
    setNeedsZoom(tooFar);
    const setData = (id: string, features: ConcesionFeature[]) =>
      (map.getSource(id) as import("maplibre-gl").GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: features as never,
      });
    const seq = ++fetchSeq.current;
    setMapError(null);
    if (tooFar || st.pais !== "CL") {
      setLayerLoading(false);
      featuresRef.current = { vigentes: [], eliminadas: [] };
      setData("concesiones", []);
      setData("eliminadas", []);
      setFeatureCount(null);
      return;
    }
    setLayerLoading(true);
    try {
      const [vigentes, eliminadas] = await Promise.all([
        queryExtent(SNGM_CONCESIONES_URL, buildWhere(st.tipo, st.situacion)),
        st.showEliminadas && st.situacion === "all"
          ? queryExtent(SNGM_ELIMINADAS_POLY_URL, buildWhere(st.tipo, "eliminada"))
          : Promise.resolve([]),
      ]);
      if (seq !== fetchSeq.current) return;
      featuresRef.current = { vigentes, eliminadas };
      setData("concesiones", vigentes);
      setData("eliminadas", eliminadas);
      markLoaded(JSON.stringify([st.tipo, st.situacion, st.showEliminadas]));
      setFeatureCount(vigentes.length + eliminadas.length);
      setMapError(null);
    } catch {
      if (seq !== fetchSeq.current) return;
      featuresRef.current = { vigentes: [], eliminadas: [] };
      setData("concesiones", []);
      setData("eliminadas", []);
      setFeatureCount(null);
      setMapError(`Vista incompleta. Acércate o reintenta antes de exportar.`);
    } finally {
      if (seq === fetchSeq.current) setLayerLoading(false);
    }
  };
  const refreshRef = useRef(refreshFeatures);
  refreshRef.current = refreshFeatures;

  // Init del mapa (una sola vez).
  useEffect(() => {
    let map: import("maplibre-gl").Map | null = null;
    let cancelled = false;
    (async () => {
      if (!mapRef.current) return;
      try {
        const maplibregl = (await import("maplibre-gl")).default;
        await import("maplibre-gl/dist/maplibre-gl.css");
        if (cancelled || !mapRef.current) return;
        const hasCoords = search.lat != null && search.lng != null;
        const start = PAISES[stateRef.current.pais];
        map = new maplibregl.Map({
          container: mapRef.current,
          center: hasCoords ? [search.lng!, search.lat!] : [start.center[1], start.center[0]],
          zoom: search.z ?? start.zoom,
          pitch: 0,
          maxPitch: 0,
          dragRotate: false,
          attributionControl: { compact: true },
          style: {
            version: 8,
            sources: {
              base: {
                type: "raster",
                tiles: [BASEMAPS[stateRef.current.basemap]],
                tileSize: 256,
                maxzoom: 19,
                attribution: "Esri · SERNAGEOMIN",
              },
              osm: {
                type: "raster",
                tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
                tileSize: 256,
                maxzoom: 19,
                attribution: "© OpenStreetMap",
              },
              refs: {
                type: "raster",
                tiles: [
                  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
                ],
                tileSize: 256,
                maxzoom: 19,
                attribution: "Esri",
              },
              places: {
                type: "raster",
                tiles: [
                  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
                ],
                tileSize: 256,
                maxzoom: 19,
                attribution: "Esri",
              },
              concesiones: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
              eliminadas: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
            },
            layers: [
              { id: "base", type: "raster", source: "base" },
              {
                id: "osm",
                type: "raster",
                source: "osm",
                paint: { "raster-opacity": 0 },
                layout: { visibility: "none" },
              },
              {
                id: "eliminadas-fill",
                type: "fill",
                source: "eliminadas",
                paint: { "fill-color": MAP_COLORS.eliminada, "fill-opacity": 0.12 },
              },
              {
                id: "eliminadas-line",
                type: "line",
                source: "eliminadas",
                paint: {
                  "line-color": MAP_COLORS.eliminada,
                  "line-width": 1.2,
                  "line-dasharray": [3, 3],
                },
              },
              {
                id: "concesiones-fill",
                type: "fill",
                source: "concesiones",
                paint: {
                  "fill-color": SITUACION_EXPR,
                  "fill-opacity": ["case", IS_TRAM, 0.2, IS_EXPLOT, 0.3, 0.24] as never,
                },
              },
              {
                id: "concesiones-casing",
                type: "line",
                source: "concesiones",
                paint: { "line-color": "#ffffff", "line-opacity": 0.75, "line-width": 3 },
              },
              {
                id: "concesiones-line",
                type: "line",
                source: "concesiones",
                filter: [
                  "!",
                  ["in", "TRAMITE", ["upcase", ["to-string", ["get", "SITUACION_CONCESION"]]]],
                ],
                paint: {
                  "line-color": SITUACION_EXPR,
                  "line-width": ["case", IS_EXPLOT, 2.2, 1.8] as never,
                },
              },
              {
                id: "concesiones-tramite-line",
                type: "line",
                source: "concesiones",
                filter: [
                  "in",
                  "TRAMITE",
                  ["upcase", ["to-string", ["get", "SITUACION_CONCESION"]]],
                ],
                paint: {
                  "line-color": SITUACION_EXPR,
                  "line-width": 2.2,
                  "line-dasharray": [2.5, 1.5],
                },
              },
            ],
          },
        });
        map.touchZoomRotate.disableRotation();
        // Rutas y nombres de ciudades encima de los polígonos para orientarse.
        map.once("load", () => {
          map!.addLayer({
            id: "refs",
            type: "raster",
            source: "refs",
            paint: { "raster-opacity": 0.9 },
          });
          map!.addLayer({ id: "places", type: "raster", source: "places" });
        });
        map.addControl(
          new maplibregl.ScaleControl({ unit: "metric", maxWidth: 120 }),
          "bottom-left",
        );
        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
        mapObjRef.current = map;

        const selectedBounds = (props: SelectedProps) => {
          const rol = rolOf(props);
          if (!rol) return null;
          const full = [...featuresRef.current.vigentes, ...featuresRef.current.eliminadas].find(
            (x) => rolOf(x.properties) === rol,
          );
          return full?.geometry ? geomBbox(full.geometry as GeoJSON.Geometry) : null;
        };
        const hitsBulletin = (point: import("maplibre-gl").Point) =>
          map!.getLayer("bom-fill") &&
          map!.queryRenderedFeatures(point, { layers: ["bom-fill"] }).length > 0;
        map.on("click", "concesiones-fill", (e) => {
          if (hitsBulletin(e.point)) return;
          const f = e.features?.[0];
          if (f?.properties) preview({ ...f.properties, __bbox: selectedBounds(f.properties) });
        });
        map.on("click", "eliminadas-fill", (e) => {
          if (hitsBulletin(e.point)) return;
          if (map!.queryRenderedFeatures(e.point, { layers: ["concesiones-fill"] }).length) return;
          const f = e.features?.[0];
          if (f?.properties)
            preview({
              ...f.properties,
              SITUACION_CONCESION: "ELIMINADA",
              __bbox: selectedBounds(f.properties),
            });
        });
        for (const id of ["concesiones-fill", "eliminadas-fill"]) {
          map.on("mouseenter", id, () => (map!.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", id, () => (map!.getCanvas().style.cursor = ""));
        }
        map.on("movestart", () => {
          ++fetchSeq.current;
          setLayerLoading(true);
          setFeatureCount(null);
        });
        map.on("moveend", () => {
          syncUrlRef.current();
          void refreshRef.current();
        });
        const ro = new ResizeObserver(() => map?.resize());
        ro.observe(mapRef.current);
        map.once("remove", () => ro.disconnect());
        map.on("load", () => {
          map!.resize();
          setMapReady(true);
          void refreshRef.current();
        });
      } catch (e) {
        console.error("[catastro.mapa] init failed", e);
        setMapError("Mapa no disponible. Usa la lista de resultados o habilita WebGL y recarga.");
      }
    })();
    return () => {
      cancelled = true;
      map?.remove();
      mapObjRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Filtros / eliminadas: reconsulta sin reinicializar + URL.
  useEffect(() => {
    if (!mapReady) return;
    void refreshRef.current();
    syncUrlRef.current();
  }, [mapReady, tipo, situacion, showEliminadas]);

  // Cambio de jurisdicción: capa oficial del país (MapServer export) + vuelo.
  const firstPais = useRef(true);
  useEffect(() => {
    const map = mapObjRef.current;
    if (!mapReady || !map) return;
    const cfg = PAISES[pais];
    if (map.getLayer("foreign")) map.removeLayer("foreign");
    if (map.getSource("foreign")) map.removeSource("foreign");
    if (pais !== "CL" && cfg.mapServer) {
      if (showEliminadas) setShowEliminadas(false);
      map.addSource("foreign", {
        type: "raster",
        tiles: [
          pais === "PE"
            ? `${window.location.origin}/api/public/tiles/pe?bbox={bbox-epsg-3857}`
            : `${cfg.mapServer}/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&layers=show:${cfg.layer ?? 0}&f=image`,
        ],
        tileSize: 256,
        attribution: cfg.inst,
      });
      map.addLayer(
        { id: "foreign", type: "raster", source: "foreign", paint: { "raster-opacity": 0.75 } },
        "eliminadas-fill",
      );
    }
    if (!firstPais.current)
      map.flyTo({ center: [cfg.center[1], cfg.center[0]], zoom: cfg.zoom, duration: 1200 });
    firstPais.current = false;
    globalMutation.reset();
    setPanel((current) => (current.kind === "preview" ? { kind: "map" } : current));
    void refreshRef.current();
    syncUrlRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pais, mapReady]);

  useEffect(() => {
    const map = mapObjRef.current;
    if (!mapReady || !map) return;
    for (const id of ["refs", "places"])
      if (map.getLayer(id))
        map.setLayoutProperty(id, "visibility", showLabels ? "visible" : "none");
  }, [showLabels, mapReady]);

  // Cambio de basemap.
  useEffect(() => {
    const map = mapObjRef.current;
    if (!mapReady || !map) return;
    const src = map.getSource("base") as import("maplibre-gl").RasterTileSource | undefined;
    src?.setTiles([BASEMAPS[basemap]]);
    syncUrlRef.current();
  }, [basemap, mapReady]);

  const locate = () => {
    const map = mapObjRef.current;
    if (!map || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) =>
      map.flyTo({ center: [pos.coords.longitude, pos.coords.latitude], zoom: 13 }),
    );
  };

  const canExport =
    loadedFilters === JSON.stringify([tipo, situacion, showEliminadas]) &&
    mapReady &&
    !layerLoading &&
    !needsZoom &&
    !mapError &&
    !!featureCount &&
    pais === "CL";
  const exportData = (fmt: "geojson" | "csv") => {
    if (!canExport || mapObjRef.current?.isMoving()) return;
    const feats = [
      ...featuresRef.current.vigentes,
      ...(showEliminadas ? featuresRef.current.eliminadas : []),
    ];
    if (feats.length === 0) return;
    const content = fmt === "geojson" ? featuresToGeoJSON(feats) : featuresToCSV(feats);
    const blob = new Blob([content], {
      type: fmt === "geojson" ? "application/geo+json" : "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `concesiones-catastro.${fmt === "geojson" ? "geojson" : "csv"}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filtersActive =
    showEliminadas || region || commune || tipo !== "all" || situacion !== "all";

  return (
    <PublicCatastroShell>
      <div
        onKeyDown={(e) => {
          if (e.key !== "Escape" || e.defaultPrevented) return;
          if (selected || panel.kind === "search") dismissPanel();
          if (panel.kind === "legend") setPanel({ kind: "map" });
        }}
        className="relative isolate h-[calc(100dvh-3.5rem)] overflow-hidden [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-im-cobalt-deep"
      >
        <h1 className="sr-only">Mapa de concesiones mineras</h1>
        <div className="absolute inset-0 z-0">
          <div ref={mapRef} className="h-full w-full" />
        </div>

        <MapToolbar
          searchOpen={searchOpen}
          toolsOpen={toolsOpen}
          filtersActive={pais === "CL" && !!filtersActive}
          searchButton={searchButton}
          toolsButton={toolsButton}
          toggleSearch={searchOpen ? dismissPanel : showSearch}
          toggleTools={() => (toolsOpen ? closeTools() : setPanel({ kind: "tools" }))}
          basemap={basemap}
          setBasemap={setBasemap}
          showLabels={showLabels}
          toggleLabels={() => setShowLabels((v) => !v)}
          locate={locate}
        />
        <div
          id="catastro-search"
          role="region"
          aria-label="Búsqueda de concesiones"
          className={`absolute top-16 left-2 right-2 sm:right-auto sm:w-[380px] z-[500] flex-col gap-2 max-h-[min(64%,calc(100%-8rem))] sm:max-h-[calc(100%-9rem)] overflow-y-auto overscroll-contain print:hidden [&>*]:shrink-0 ${searchOpen ? "flex" : "hidden"}`}
        >
          <div className="rounded-xl border border-hairline bg-surface shadow-lg">
            <div className="px-3 pt-3">
              <CatastroModeTabs active="explorar" />
            </div>
            {mapError && (
              <div role="alert" className="p-3 text-xs bg-amber-100 text-amber-950">
                {mapError}{" "}
                {mapReady && (
                  <button className="underline" onClick={() => void refreshRef.current()}>
                    Reintentar
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center justify-between gap-2 px-3 pt-2">
              <select
                aria-label="País del catastro"
                value={pais}
                className="min-h-11 rounded-md border border-hairline bg-surface px-2 text-base sm:text-sm font-medium"
                onChange={(event) => {
                  setQ("");
                  setLiveOnly(false);
                  setShowBulletin(false);
                  submit("");
                  setCve("");
                  globalMutation.reset();
                  setPais(event.target.value as Pais);
                }}
              >
                {(Object.keys(PAISES) as Pais[]).map((k) => (
                  <option key={k} value={k}>
                    {PAISES[k].flag} {PAISES[k].label}
                  </option>
                ))}
              </select>
              <span className="text-xs text-content-muted text-right break-words">
                Fuente · {PAISES[pais].inst}
              </span>
            </div>
            <p className="px-3 pt-2 text-xs text-content-muted">
              {pais === "CL"
                ? "Busca por nombre, rol, titular, RUT, comuna o CVE."
                : "Busca por titular o código."}
            </p>
            {/* Búsqueda */}
            <div className="p-2.5 flex items-center gap-2">
              <form
                className="relative min-w-0 flex-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (q.trim().length >= 2) {
                    if (pais === "CL") {
                      const id = bulletinId(q);
                      if (id) {
                        submit("");
                        setCve(id);
                        bump((n) => n + 1);
                        setShowBulletin(true);
                        setShowFilters(false);
                      } else {
                        setShowBulletin(false);
                        setCve("");
                        if (term === q.trim()) void searchResult.refetch();
                        else submit(q.trim());
                      }
                    } else globalMutation.mutate(q.trim());
                    setPanelOpen(true);
                  }
                }}
              >
                <button
                  aria-label="Buscar"
                  className="absolute left-0 inset-y-0 w-11 grid place-items-center"
                  type="submit"
                >
                  <Search className="size-4" />
                </button>
                <input
                  ref={searchInput}
                  value={q}
                  maxLength={120}
                  minLength={2}
                  required
                  onChange={(e) => {
                    setQ(e.target.value);
                    setLiveOnly(false);
                    if (cve) {
                      setShowBulletin(false);
                      setCve("");
                    }
                    submit("");
                    globalMutation.reset();
                  }}
                  aria-label="Buscar por nombre, rol, titular, RUT, comuna o CVE"
                  placeholder={
                    pais === "CL"
                      ? "Nombre, rol, comuna, CVE…"
                      : `Titular o código · ${PAISES[pais].inst}`
                  }
                  className="w-full h-11 pl-11 pr-11 rounded-md border border-hairline bg-surface text-base sm:text-sm focus:border-im-cobalt-deep"
                />
                {q && (
                  <button
                    type="button"
                    onClick={() => {
                      setQ("");
                      setLiveOnly(false);
                      setShowBulletin(false);
                      submit("");
                      setCve("");
                      globalMutation.reset();
                    }}
                    aria-label="Limpiar búsqueda de concesiones"
                    className="absolute right-0 inset-y-0 w-11 grid place-items-center text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </form>
              {pais === "CL" && (
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  aria-expanded={showFilters}
                  aria-label="Filtros"
                  title="Filtros"
                  className={`grid size-11 shrink-0 place-items-center rounded-md border ${showFilters || filtersActive ? "border-im-cobalt-deep text-im-cobalt-deep bg-accent-brand-subtle/25" : "border-hairline text-content"}`}
                >
                  <SlidersHorizontal className="size-4" />
                </button>
              )}
            </div>
            {pais === "CL" && (
              <BulletinLayer
                key={cve + ":" + revision}
                initialCve={cve}
                map={mapReady ? mapObjRef.current : null}
                active={showBulletin}
                onPick={revealBulletin}
                onLocate={() => {
                  if (mapObjRef.current && mapObjRef.current.getContainer().clientWidth <= 700)
                    dismissPanel();
                }}
                toggle={() => {
                  setShowBulletin((v) => !v);
                }}
              />
            )}

            {pais === "CL" && (
              <div className="px-3 pb-2">
                <BulletinCoveragePanel compact />
              </div>
            )}

            {/* Filtros */}
            {showFilters && pais === "CL" && (
              <div className="px-2.5 pb-2.5 space-y-2 border-t border-border pt-2.5">
                <p className="text-xs">Filtrar resultados de búsqueda</p>
                <div className="flex gap-2">
                  <input
                    className="w-1/2 border rounded p-2 text-xs"
                    maxLength={80}
                    placeholder="Región"
                    aria-label="Región"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                  />
                  <input
                    className="w-1/2 border rounded p-2 text-xs"
                    maxLength={80}
                    placeholder="Comuna"
                    aria-label="Comuna"
                    value={commune}
                    onChange={(e) => setCommune(e.target.value)}
                  />
                </div>
                <p className="text-xs">Mapa y resultados</p>
                <FilterRow label="Tipo">
                  {(
                    [
                      ["all", "Todos"],
                      ["exploracion", "Exploración"],
                      ["explotacion", "Explotación"],
                    ] as [TipoFilter, string][]
                  ).map(([v, l]) => (
                    <Chip key={v} active={tipo === v} onClick={() => setTipo(v)}>
                      {l}
                    </Chip>
                  ))}
                </FilterRow>
                <FilterRow label="Situación">
                  {(
                    [
                      ["all", "Todas"],
                      ["constituida", "Constituida"],
                      ["tramite", "En trámite"],
                      ["eliminada", "Eliminada"],
                    ] as [SituacionFilter, string][]
                  ).map(([v, l]) => (
                    <Chip key={v} active={situacion === v} onClick={() => setSituacion(v)}>
                      {l}
                    </Chip>
                  ))}
                </FilterRow>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground">
                    Capa eliminadas
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowEliminadas((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[10px] font-mono border transition-colors ${
                      showEliminadas
                        ? "border-primary text-primary bg-primary/10"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Ghost className="w-3 h-3" /> {showEliminadas ? "Ocultar" : "Mostrar"}
                  </button>
                </div>
                <div className="flex items-center gap-1.5 pt-1 [&_button:disabled]:opacity-40">
                  <button
                    type="button"
                    disabled={!canExport}
                    onClick={() => exportData("geojson")}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-[10px] font-mono border border-border text-muted-foreground hover:text-foreground hover:border-primary/50"
                  >
                    <Download className="w-3 h-3" /> GeoJSON
                  </button>
                  <button
                    type="button"
                    disabled={!canExport}
                    onClick={() => exportData("csv")}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-[10px] font-mono border border-border text-muted-foreground hover:text-foreground hover:border-primary/50"
                  >
                    <Download className="w-3 h-3" /> CSV
                  </button>
                  <button
                    type="button"
                    disabled={!canExport}
                    onClick={() => window.print()}
                    title="Imprimir / PDF"
                    className="px-2 py-1.5 rounded text-[10px] font-mono border border-border text-muted-foreground hover:text-foreground hover:border-primary/50"
                  >
                    <Printer className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Resultados otros países */}
          {pais !== "CL" && (globalMutation.isPending || globalMutation.data) && (
            <div className="rounded-lg border border-border bg-background/95 backdrop-blur shadow-lg overflow-y-auto p-2 max-h-[38vh] sm:max-h-[50vh]">
              <div className="px-1 pb-2 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                {PAISES[pais].inst} · {globalMutation.data?.results.length ?? 0} resultados
              </div>
              {globalMutation.isPending && (
                <div className="text-xs font-mono text-muted-foreground p-2">
                  Consultando fuente oficial…
                </div>
              )}
              <ul className="space-y-1">
                {globalMutation.data?.results.map((r) => (
                  <li key={r.code} className="p-2.5 rounded border border-border">
                    <div className="text-xs font-mono font-semibold truncate">
                      {r.name ?? r.code}
                    </div>
                    <div className="text-[10px] font-mono text-muted-foreground truncate">
                      {r.holder ?? "—"}
                    </div>
                    <div className="text-[10px] font-mono text-muted-foreground flex justify-between gap-2">
                      <span className="truncate">{r.status ?? "—"}</span>
                      <span>
                        {r.areaHa ? `${Math.round(r.areaHa).toLocaleString("es-CL")} ha` : "—"}
                      </span>
                    </div>
                    {r.sourceUrl && (
                      <a
                        href={r.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono text-primary"
                      >
                        Verificar en {r.source} <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Resultados */}
          {pais === "CL" && term && (
            <div className="rounded-lg border border-border bg-background/95 backdrop-blur shadow-lg overflow-hidden flex flex-col min-h-0">
              <button
                type="button"
                aria-expanded={panelOpen}
                onClick={() => setPanelOpen((v) => !v)}
                className="min-h-11 w-full px-3 py-2 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-muted-foreground border-b border-border"
              >
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3 h-3" /> Resultados
                  {hasResults && ` · ${uniqueRows.length}`}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${panelOpen ? "" : "-rotate-90"}`}
                />
              </button>
              {panelOpen && (
                <div className="overflow-y-auto p-2 max-h-[38vh] sm:max-h-[50vh]">
                  <label className="flex items-center gap-2 px-2 py-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={liveOnly}
                      onChange={(e) => setLiveOnly(e.target.checked)}
                    />
                    Consultar directamente en SERNAGEOMIN
                  </label>
                  {searchResult.isPending && (
                    <div className="text-xs font-mono text-muted-foreground p-2">Buscando…</div>
                  )}
                  {firstFailed ? (
                    <p role="alert" className="p-2 text-xs">
                      No se pudo verificar la búsqueda.{" "}
                      <button onClick={() => void searchResult.refetch()} className="underline">
                        Reintentar
                      </button>
                    </p>
                  ) : searchResult.data && !hasResults && !searchResult.hasNextPage ? (
                    <p role="status" className="p-2 text-xs">
                      Sin coincidencias con estos filtros. Esto no indica terreno libre.
                    </p>
                  ) : null}
                  {searchResult.data && !firstFailed && (
                    <p className="text-xs text-muted-foreground px-2">
                      {searchResult.data.pages[0].source === "sernageomin"
                        ? "SERNAGEOMIN"
                        : "Catastro Geocapitals"}
                      {searchResult.hasNextPage ? " · Hay más coincidencias" : ""}
                    </p>
                  )}
                  <ul className="divide-y">
                    {!firstFailed &&
                      uniqueRows.map((r) => (
                        <li key={r.code} className="p-2 text-xs space-y-1.5">
                          <div className="flex justify-between gap-2 items-start">
                            <strong className="break-words min-w-0">{r.name || r.code}</strong>
                            <span
                              className={`shrink-0 text-[10px] rounded px-1.5 py-1 ${statusClass(r.status)}`}
                            >
                              {r.status || "Sin estado"}
                            </span>
                          </div>
                          <p>
                            Rol {r.code} ·{" "}
                            {r.area_ha == null ? "—" : r.area_ha.toLocaleString("es-CL") + " ha"}
                          </p>
                          <p className="text-muted-foreground">
                            {r.holder || "—"} · {r.commune || r.region}
                          </p>
                          <div className="grid grid-cols-3 gap-1">
                            {(["locate", "detail", "analyze"] as const).map((mode) => (
                              <button
                                key={mode}
                                className="border rounded min-h-11 hover:bg-muted disabled:opacity-40"
                                disabled={mode === "locate" && !mapReady}
                                onClick={(e) => {
                                  trigger.current = e.currentTarget;
                                  setPanel({ kind: "card", code: r.code, mode });
                                }}
                              >
                                {
                                  { locate: "Ubicar", detail: "Ver ficha", analyze: "Analizar" }[
                                    mode
                                  ]
                                }
                              </button>
                            ))}
                          </div>
                        </li>
                      ))}
                  </ul>
                  {searchResult.hasNextPage && !firstFailed && (
                    <div className="p-2 text-xs">
                      {searchResult.isFetchNextPageError && (
                        <p role="alert">
                          No se pudo cargar el siguiente grupo. Conservamos los resultados
                          anteriores.
                        </p>
                      )}
                      <button
                        type="button"
                        className="w-full min-h-11 border rounded-lg font-medium hover:bg-muted disabled:opacity-60"
                        disabled={searchResult.isFetching}
                        onClick={() => void searchResult.fetchNextPage()}
                      >
                        {searchResult.isFetchingNextPage
                          ? "Cargando…"
                          : searchResult.isFetchNextPageError
                            ? "Reintentar carga"
                            : "Mostrar más resultados"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {mapError && !searchOpen && (
          <div
            role="alert"
            className="absolute left-2 top-16 z-[400] max-w-[min(22rem,calc(100%-1rem))] rounded-lg bg-amber-100 text-amber-950 p-3 text-xs shadow print:hidden"
          >
            {mapError}{" "}
            {mapReady && (
              <button type="button" className="underline" onClick={() => void refreshRef.current()}>
                Reintentar
              </button>
            )}
          </div>
        )}
        {panel.kind === "card" && (
          <MapConcession
            key={panel.code}
            code={panel.code}
            mode={panel.mode}
            map={mapReady ? mapObjRef.current : null}
            close={() => {
              setPanel({ kind: "search" });
              requestAnimationFrame(() =>
                (trigger.current?.isConnected ? trigger.current : searchInput.current)?.focus({
                  preventScroll: true,
                }),
              );
            }}
          />
        )}
        {panel.kind === "tools" && (
          <div
            role="region"
            hidden={!!selected}
            aria-label="Mesa catastral"
            className="absolute bottom-9 inset-x-2 h-[min(58%,calc(100%-7rem))] min-[900px]:left-auto min-[900px]:right-14 min-[900px]:w-[390px] min-[900px]:top-16 min-[900px]:h-auto z-[600] print:hidden"
          >
            <CatastroWorkbench
              map={mapReady ? mapObjRef.current : null}
              onClose={closeTools}
              editing={editing}
              seed={panel.seed ?? null}
            />
          </div>
        )}

        {selected && (
          <div
            role="region"
            aria-label="Resumen de concesión"
            className="absolute bottom-9 inset-x-2 min-[900px]:left-auto min-[900px]:right-14 min-[900px]:w-[350px] z-[500] max-h-[min(50%,calc(100%-7rem))] min-[900px]:max-h-[calc(100%-7rem)] overflow-y-auto overscroll-contain rounded-xl border border-hairline bg-surface shadow-lg p-4 print:hidden"
          >
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="min-w-0">
                <div className="font-serif text-xl break-words">
                  {(selected.NOMBRE as string) ?? rolOf(selected)}
                </div>
                <div className="text-[10px] font-mono text-muted-foreground">
                  ROL {rolOf(selected) || "—"} · {PAISES[pais].inst}
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar ficha de concesión"
                onClick={dismissPanel}
                className="size-11 grid place-items-center text-content-muted shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <dl className="space-y-2 text-sm">
              <SelRow k="Titular" v={selected.TITULAR_NOMBRE} />
              <SelRow k="Comuna" v={selected.COMUNA} />
              <SelRow k="Hectáreas" v={selected.HECTAREAS} />
              <SelRow k="Vencimiento" v={expiryLabel(selected.FECHA_VENCIMIENTO)} />
              <SelRow k="Tipo" v={selected.TIPO_CONCESION} />
              <SelRow
                k="Situación"
                v={selected.SITUACION_CONCESION}
                color={colorForSituacion(selected.SITUACION_CONCESION, selected.TIPO_CONCESION)}
              />
            </dl>
            {Array.isArray(selected.__bbox) && (
              <button
                type="button"
                onClick={() => {
                  const dead = /ELIMIN|CADUC|EXTING/i.test(
                    String(selected.SITUACION_CONCESION ?? ""),
                  );
                  setPanel({
                    kind: "tools",
                    seed: {
                      bbox: selected.__bbox as DesignSeed["bbox"],
                      label: `${dead ? "Caducada" : "Huella de"} ROL ${rolOf(selected) || "s/r"}`,
                    },
                  });
                }}
                className="mt-4 min-h-11 w-full rounded-md bg-im-cobalt-deep px-2 text-sm text-white"
              >
                {/ELIMIN|CADUC|EXTING/i.test(String(selected.SITUACION_CONCESION ?? ""))
                  ? "Diseñar sobre esta caducada"
                  : "Diseñar sobre esta huella"}
              </button>
            )}
            {rolOf(selected) && (
              <button
                onClick={() => {
                  trigger.current = null;
                  setPanel({ kind: "card", code: rolOf(selected), mode: "detail" });
                }}
                className="mt-1 min-h-11 w-full text-sm font-medium text-im-cobalt-deep hover:underline"
              >
                Ver ficha y analizar
              </button>
            )}
          </div>
        )}

        <div
          className={`absolute bottom-9 left-2 z-[400] max-w-[calc(100%-4rem)] rounded-lg border border-hairline bg-surface text-xs text-content shadow-md print:block ${panel.kind === "search" || panel.kind === "map" || panel.kind === "legend" ? "block" : "hidden min-[900px]:block"}`}
        >
          <div className="flex items-center gap-3 px-3 min-h-11 print:hidden">
            {!toolsOpen && (
              <button
                type="button"
                className="flex items-center gap-1.5 min-h-11 font-medium text-im-cobalt-deep"
                aria-expanded={panel.kind === "legend"}
                aria-controls="map-legend"
                onClick={() => setPanel({ kind: panel.kind === "legend" ? "map" : "legend" })}
              >
                <Layers className="size-4" /> Leyenda
              </button>
            )}
            <span role="status" className="text-content-muted">
              {mapError
                ? "Vista incompleta"
                : pais !== "CL"
                  ? PAISES[pais].inst
                  : needsZoom
                    ? `Acércate a zoom ${LAYER_MIN_ZOOM}+`
                    : layerLoading
                      ? "Cargando concesiones…"
                      : featureCount != null
                        ? `${featureCount.toLocaleString("es-CL")} concesiones en vista`
                        : "SERNAGEOMIN"}
            </span>
          </div>
          <div
            id="map-legend"
            className={`max-h-[calc(100dvh-14rem)] overflow-auto border-t border-hairline p-3 space-y-2 print:block print:max-h-none ${panel.kind === "legend" ? "block" : "hidden"}`}
          >
            {pais === "CL" ? (
              <>
                <LegendRow color={MAP_COLORS.explotacionConst} label="Explotación constituida" />
                <LegendRow color={MAP_COLORS.exploracionConst} label="Exploración constituida" />
                <LegendRow
                  color={MAP_COLORS.explotacionTram}
                  label="Explotación en trámite (manifestación)"
                  dashed
                />
                <LegendRow
                  color={MAP_COLORS.exploracionTram}
                  label="Exploración en trámite (pedimento)"
                  dashed
                />
                <LegendRow color={MAP_COLORS.eliminada} label="Caducada / eliminada" dashed />
                {showBulletin && <LegendRow color="#fb923c" label="Boletín · en revisión" dashed />}
              </>
            ) : (
              <div className="text-foreground">Simbología oficial de {PAISES[pais].inst}</div>
            )}
            <div className="border-t border-hairline pt-2 text-content-muted">
              Fuente · {PAISES[pais].inst} · Base Esri
            </div>
          </div>
        </div>
      </div>
    </PublicCatastroShell>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground mb-1">
        {label}
      </div>
      <div className="flex flex-wrap gap-1">{children}</div>
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-11 px-2 py-1 rounded text-xs border transition-colors ${
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border text-muted-foreground hover:text-foreground hover:border-primary/50"
      }`}
    >
      {children}
    </button>
  );
}

function geomBbox(g: GeoJSON.Geometry): [number, number, number, number] | null {
  const pts: number[][] = [];
  const walk = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === "number") pts.push(c as number[]);
    else if (Array.isArray(c)) c.forEach(walk);
  };
  if ("coordinates" in g) walk(g.coordinates);
  if (!pts.length) return null;
  return [
    Math.min(...pts.map((p) => p[0])),
    Math.min(...pts.map((p) => p[1])),
    Math.max(...pts.map((p) => p[0])),
    Math.max(...pts.map((p) => p[1])),
  ];
}

function LegendRow({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <div className="flex items-center gap-1.5">
      <span
        className={`inline-block w-3 h-2.5 rounded-sm border-2 ${dashed ? "border-dashed" : ""}`}
        style={{ borderColor: color, backgroundColor: `${color}40` }}
      />
      {label}
    </div>
  );
}

function SelRow({ k, v, color }: { k: string; v: unknown; color?: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="min-w-0 break-words text-right font-medium">
        {color && (
          <span
            aria-hidden="true"
            className="mr-1 inline-block size-2 rounded-full"
            style={{ backgroundColor: color }}
          />
        )}
        {v == null || v === "" ? "—" : String(v)}
      </dd>
    </div>
  );
}
