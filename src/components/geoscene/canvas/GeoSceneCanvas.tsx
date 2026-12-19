// GeoSceneCanvas — canvas unificado MapLibre + deck.gl con terreno 3D.
// Consume ids del Canonical Geospatial Layer Registry y separa evidencia medida,
// derivada, interpretada y propuesta antes de renderizar.
import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { Map as MapLibreMap } from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { GeoJsonLayer, PolygonLayer } from "@deck.gl/layers";
import { SimpleMeshLayer } from "@deck.gl/mesh-layers";
import { COORDINATE_SYSTEM, type Layer } from "@deck.gl/core";
import { buildCadTerrainMesh } from "../cadTerrainMesh";
import {
  cadElevationSampler,
  drapeFeatureCollection,
  hybridElevationSampler,
  type ElevationSampler,
} from "../terrainDrape";
import { discRing, planeFromProperties } from "../structuralPlanes";
import {
  sectionAzimuth,
  sectionLength,
  structuresInSection,
  terrainProfile,
  type LngLat,
} from "../sectionProfile";
import { SectionProfilePanel } from "../controls/SectionProfilePanel";
import { FeatureInspector } from "../controls/FeatureInspector";
import { AnalysisDock } from "../controls/AnalysisDock";
import { PropertyAnalysisPanel } from "../controls/PropertyAnalysisPanel";
import { filterSpectral, unitColor, type SpectralTop, sectionGeology } from "../analysisTools";
import { summarizeProjectGeology } from "../geologyMapSummary";
import { SPECTRAL_LAYER_IDS, spectralFill } from "../spectralStyle";
import { indexRange, rampColor, type ProcessedIndex } from "../processedSceneStyle";
import { gradeColorFor, gradeValue, type GradeCommodity } from "../sampleGradeStyle";
import {
  axialMeanDeg,
  bboxWithinClipCorridor,
  CLIP_THICKNESS_DEFAULT_M,
  geometryWithinClipCorridor,
  withinClipCorridor,
  type ClipAxis,
  type LngLatBBox,
} from "../clipPlane";
import { ClipPlanePanel } from "../controls/ClipPlanePanel";
import {
  PRIORITIES,
  filterByPriority,
  normalizePriority,
  type ExplorationPriority,
} from "../priority";

const DEFAULT_ACTIVE_PRIORITIES = new Set(PRIORITIES);
import type { FeatureCollection } from "geojson";
import { Loader2 } from "lucide-react";
import type { ProjectView } from "@/lib/projects/navigation";
import { miningViewCamera, projectCamera, type MiningViewPreset } from "../cameraPolicy";
import { useAuth } from "@/hooks/useAuth";
import "maplibre-gl/dist/maplibre-gl.css";

import { useProjects } from "@/hooks/useProjects";
import { useDrillHoles } from "@/hooks/useDrilling";
import { useProjectCoreLogs } from "@/hooks/useProjectCoreLogs";
import { buildSectionLine, projectHolesToSection } from "@/lib/section/projection";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { GeoSnapshotViewState } from "@/lib/geospatial/snapshotManifest";
import { useTargetsLayer } from "./useTargetsLayer";
import { useDrillHolesLayer } from "./useDrillHolesLayer";
import { useDrillTrajectoriesLayer } from "./useDrillTrajectoriesLayer";
import { useGeophysAnomaliesLayer } from "./useGeophysAnomaliesLayer";
import { useSatAnomaliesLayer } from "./useSatAnomaliesLayer";
import { useWireframesLayer } from "./useWireframesLayer";
import { findAnchor } from "./anchorRegistry";
import { SCENE_FOCUS_EVENT, type SceneFocusDetail } from "../anchors";
import { sceneBindingsForMode, sceneLayerEnabled } from "../layerPolicy";
import { REGIONAL_GEOPHYSICS_SOURCES } from "../regionalGeophysics";
import type { GeoSceneFilters, GeoSceneMode } from "../types";
import { sceneFilterManifest } from "../filterPolicy";
import {
  evidenceColor,
  isDashedEvidence,
  featureLabel,
  resolveProjectLayers,
  type GeoSceneProject,
  type GeoSceneProjectLayer,
  type ResolvedProjectLayer,
} from "../projectLayers";

export interface ProcessedSceneOverlay {
  data: FeatureCollection;
  index: ProcessedIndex;
  opacity: number;
}

interface Props {
  view?: ProjectView;
  mode: GeoSceneMode;
  visibleLayerIds: ReadonlySet<string>;
  filters?: GeoSceneFilters;
  project?: GeoSceneProject;
  projectLayers?: GeoSceneProjectLayer[];
  layerOpacity?: Readonly<Record<string, number>>;
  processedScene?: ProcessedSceneOverlay | null;
  sampleGradeFilter?: { commodity: GradeCommodity; cutoff: number } | null;
  /** Selector Cu%/Au de Tesis, independiente de si la capa de muestras de
   * superficie está encendida — así ocultar esa capa para aislar los
   * sondajes no revierte silenciosamente su color/filtro a Au. */
  commodity?: GradeCommodity;
  /** Filtro P1/P2/P3 — vive en GeoScene3D para poder mostrarse dentro del
   * árbol de capas en vez de en una tarjeta flotante aparte. */
  activePriorities?: ReadonlySet<ExplorationPriority>;
}

// Base MapLibre + DEM Terrarium servido por proxy propio.
const MAP_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {
    basemap: {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      attribution: "© Esri World Imagery",
      maxzoom: 19,
    },
    terrainDEM: {
      type: "raster-dem",
      tiles: ["/api/terrain/{z}/{x}/{y}"],
      tileSize: 256,
      encoding: "terrarium",
      maxzoom: 15,
      attribution: "© AWS Terrain Tiles",
    },
  },
  layers: [{ id: "basemap", type: "raster", source: "basemap" }],
  sky: {
    "sky-color": "#0a1224",
    "sky-horizon-blend": 0.5,
    "horizon-color": "#1a2a4a",
    "horizon-fog-blend": 0.5,
    "fog-color": "#0a1224",
    "fog-ground-blend": 0.1,
  },
};

/** Halo por prioridad de reconocimiento (A cobre intenso, B oro, C tenue). */
function priorityHalo(raw: unknown, fill: 0 | 1): [number, number, number, number] {
  const p = normalizePriority({ prioridad: raw });
  if (p === "P1") return fill ? [196, 106, 52, 95] : [196, 106, 52, 255];
  if (p === "P2") return fill ? [201, 162, 74, 60] : [201, 162, 74, 220];
  return fill ? [120, 130, 150, 14] : [120, 130, 150, 120];
}

function mapSnapshotViewState(map: MapLibreMap): GeoSnapshotViewState {
  const center = map.getCenter();
  const bounds = map.getBounds();
  return {
    center: { lng: center.lng, lat: center.lat },
    bounds: {
      west: bounds.getWest(),
      south: bounds.getSouth(),
      east: bounds.getEast(),
      north: bounds.getNorth(),
    },
    zoom: map.getZoom(),
    pitch: map.getPitch(),
    bearing: map.getBearing(),
  };
}

export function GeoSceneCanvas({
  view = "3d",
  mode,
  visibleLayerIds,
  filters,
  project,
  projectLayers,
  layerOpacity,
  processedScene,
  sampleGradeFilter,
  commodity,
  activePriorities: activePrioritiesProp,
}: Props) {
  const { active: activeProject } = useProjects();
  const { user } = useAuth();
  const active = project
    ? { id: project.id, center_lng: project.center[0], center_lat: project.center[1] }
    : activeProject;
  const mapDiv = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const [ready, setReady] = useState(false);
  const [snapshotViewState, setSnapshotViewState] = useState<GeoSnapshotViewState | null>(null);

  const surfaceMode = mode === "surface";
  const subsurfaceMode = mode === "subsurface";
  const centerLng = Number(active?.center_lng ?? -70.5);
  const centerLat = Number(active?.center_lat ?? -30);

  const terrainVisible = sceneLayerEnabled(visibleLayerIds, "terrain");
  const targetsVisible =
    (surfaceMode || subsurfaceMode) && sceneLayerEnabled(visibleLayerIds, "targets");
  const satelliteVisible = surfaceMode && sceneLayerEnabled(visibleLayerIds, "satellite_anomalies");
  const completedDrillingVisible =
    subsurfaceMode && sceneLayerEnabled(visibleLayerIds, "drillholes_completed");
  const proposedDrillingVisible =
    subsurfaceMode && sceneLayerEnabled(visibleLayerIds, "drillholes_proposed");
  const interceptsVisible =
    subsurfaceMode && sceneLayerEnabled(visibleLayerIds, "drill_intercepts");
  const geophysicsVisible =
    subsurfaceMode && sceneLayerEnabled(visibleLayerIds, "geophysics_anomalies");
  const wireframesVisible =
    subsurfaceMode && sceneLayerEnabled(visibleLayerIds, "geology_wireframes");
  const emag2Visible = sceneLayerEnabled(visibleLayerIds, "geophysics_emag2");
  const wgm2012Visible = sceneLayerEnabled(visibleLayerIds, "geophysics_wgm2012");
  // Public bundles supply public evidence; private scene hooks stay session-scoped.
  const privateProjectId = user ? (active?.id ?? null) : null;
  const hasProjectLayer = (id: string) => projectLayers?.some((layer) => layer.id === id) ?? false;

  const { layer: targetsLayer } = useTargetsLayer(
    privateProjectId,
    targetsVisible && !hasProjectLayer("targets.exploration"),
    filters,
  );
  const {
    layers: holeColumnLayers,
    completedCount: completedCollarCount,
    proposedCount: proposedCollarCount,
  } = useDrillHolesLayer(
    privateProjectId,
    centerLng,
    centerLat,
    {
      completed: completedDrillingVisible,
      proposed: proposedDrillingVisible,
    },
    filters,
  );

  const {
    layers: trajectoryLayers,
    completedCount: completedTrajectoryCount,
    proposedCount: proposedTrajectoryCount,
    interceptCount,
  } = useDrillTrajectoriesLayer(
    privateProjectId,
    centerLng,
    centerLat,
    {
      completed: completedDrillingVisible,
      proposed: proposedDrillingVisible,
      intercepts: interceptsVisible,
    },
    filters,
    // Sigue el mismo selector Cu%/Mo ppm de Tesis (Fase 1), independiente de
    // si la capa de muestras de superficie está encendida. Mo no tiene
    // columna en drill_core_logs todavía, así que para Mo se mantiene Au.
    commodity === "cu_pct" ? "cu_pct" : "au_gpt",
  );

  const { layer: anomaliesLayer, count: anomaliesCount } = useGeophysAnomaliesLayer(
    privateProjectId,
    geophysicsVisible && !hasProjectLayer("geophysics.anomalies"),
  );
  const { layer: satAnomaliesLayer, count: satAnomaliesCount } = useSatAnomaliesLayer(
    privateProjectId,
    satelliteVisible && !hasProjectLayer("remote_sensing.sentinel2_alteration"),
  );
  const { layers: wireframeLayers, count: wireframeCount } = useWireframesLayer(
    privateProjectId,
    centerLng,
    centerLat,
    wireframesVisible,
  );

  const [spectralTop, setSpectralTop] = useState<SpectralTop>("p90");
  const [includeOxides, setIncludeOxides] = useState(false);
  const [terrainOpacity, setTerrainOpacity] = useState(() => (mode === "subsurface" ? 0.35 : 0.92));
  const [measuring, setMeasuring] = useState(false);
  const [measurePts, setMeasurePts] = useState<LngLat[]>([]);
  const [stereoOpen, setStereoOpen] = useState(false);
  const measureRef = useRef(measuring);
  measureRef.current = measuring;
  const cadTerrain = project?.cadTerrain ?? null;
  const cadMesh = useMemo(
    () => (cadTerrain ? buildCadTerrainMesh(cadTerrain.tile, cadTerrain.imagery?.bbox) : null),
    [cadTerrain],
  );
  // Subsurface: el relieve CAD se aclara para dejar ver sondajes y modelos
  // implícitos por debajo, como el corte de referencia. El usuario puede
  // seguir ajustando la opacidad manualmente desde el dock.
  const lastModeForOpacity = useRef(mode);
  useEffect(() => {
    if (!cadMesh || mode === lastModeForOpacity.current) return;
    if (mode === "subsurface") setTerrainOpacity(0.35);
    else if (lastModeForOpacity.current === "subsurface" && mode === "surface") {
      setTerrainOpacity(0.92);
    }
    lastModeForOpacity.current = mode;
  }, [mode, cadMesh]);
  const cadTerrainLayer = useMemo(() => {
    if (!cadTerrain || !cadMesh || !terrainVisible || mode === "resource") return null;
    const { tile } = cadTerrain;
    return new SimpleMeshLayer({
      id: "project:cad-terrain",
      data: [{ position: [0, 0, 0] }],
      coordinateSystem: COORDINATE_SYSTEM.METER_OFFSETS,
      coordinateOrigin: [Number(tile.centerLng), Number(tile.centerLat), 0],
      mesh: {
        attributes: {
          positions: { value: cadMesh.positions, size: 3 },
          normals: { value: cadMesh.normals, size: 3 },
          ...(cadTerrain.imagery
            ? { texCoords: { value: cadMesh.texCoords, size: 2 } }
            : { colors: { value: cadMesh.colors, size: 4 } }),
        },
        indices: { value: cadMesh.indices, size: 1 },
      } as never,
      getPosition: (d: { position: [number, number, number] }) => d.position,
      texture: cadTerrain.imagery?.url,
      getColor: [255, 255, 255, 235],
      opacity: terrainOpacity,
      material: { ambient: 0.45, diffuse: 0.6, shininess: 8, specularColor: [40, 40, 40] },
      // Subsurface: el terreno no escribe profundidad, así las capas de
      // subsuelo (sondajes, wireframes) dibujadas después no quedan
      // ocluidas por él aunque geométricamente estén "detrás".
      parameters: { depthMask: mode !== "subsurface" } as never,
    });
  }, [cadTerrain, cadMesh, terrainVisible, mode, terrainOpacity]);

  // Elevation used to drape 2D layers onto the relief actually rendered.
  // CAD tile when present (absolute heights), MapLibre DEM otherwise; none in Planta.
  const [terrainEpoch, setTerrainEpoch] = useState(0);
  // Regional DEM stays on around CAD surveys so concessions beyond the survey
  // never drop to sea level. CAD wins inside its coverage (selection, not blend).
  const demActive = terrainVisible && view === "3d";
  const drape = useMemo((): { sample: ElevationSampler; fallback: number } | null => {
    if (view !== "3d" || !terrainVisible) return null;
    const map = mapRef.current as unknown as {
      terrain?: { getElevationForLngLatZoom?: (ll: maplibregl.LngLat, z: number) => number };
    } | null;
    const terrain = map?.terrain;
    const zoom = Math.min(14, Math.max(8, Math.round(mapRef.current?.getZoom() ?? 12)));
    const dem: ElevationSampler | null =
      terrain?.getElevationForLngLatZoom && terrainEpoch > 0
        ? (lng, lat) => {
            const h = terrain.getElevationForLngLatZoom!(new maplibregl.LngLat(lng, lat), zoom);
            return Number.isFinite(h) && h !== 0 ? h : null;
          }
        : null;
    if (cadTerrain) {
      const cad = cadElevationSampler(cadTerrain.tile);
      const sample = dem ? hybridElevationSampler(cad, dem) : cad;
      return {
        sample,
        fallback: sample(centerLng, centerLat) ?? cadTerrain.tile.referenceElevationM,
      };
    }
    if (!dem) return null;
    return { sample: dem, fallback: dem(centerLng, centerLat) ?? 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, terrainVisible, cadTerrain, terrainEpoch, demActive]);

  const resolvedProjectLayers = useMemo(() => resolveProjectLayers(projectLayers), [projectLayers]);

  // Corte transversal A-A' (estándar global: cualquier proyecto con relieve).
  const [sectionOn, setSectionOn] = useState(false);
  const [selected, setSelected] = useState<{
    layer: ResolvedProjectLayer;
    properties: Record<string, unknown>;
  } | null>(null);
  const [sectionPts, setSectionPts] = useState<LngLat[]>([]);
  const [propertyOpen, setPropertyOpen] = useState(false);
  const captureView = async (): Promise<string | null> => {
    const map = mapRef.current;
    const root = mapDiv.current;
    if (!map || !root) return null;
    await new Promise<void>((r) => {
      map.once("idle", () => r());
      map.triggerRepaint();
      setTimeout(r, 2500);
    });
    const canvases = Array.from(root.querySelectorAll("canvas"));
    const base = map.getCanvas();
    const out = document.createElement("canvas");
    out.width = base.width;
    out.height = base.height;
    const ctx = out.getContext("2d");
    if (!ctx) return null;
    try {
      for (const c of canvases)
        if (c.width && c.height) ctx.drawImage(c, 0, 0, out.width, out.height);
      return out.toDataURL("image/jpeg", 0.88);
    } catch {
      return null;
    }
  };
  const [geologyMapBusy, setGeologyMapBusy] = useState(false);
  const exportGeologyMap = async () => {
    if (geologyMapBusy) return;
    setGeologyMapBusy(true);
    try {
      const image = await captureView();
      if (!image) toast.message("No se pudo capturar la vista; el mapa sale sin imagen.");
      const mapCanvas = mapRef.current?.getCanvas();
      const imageAspect =
        mapCanvas && mapCanvas.width ? mapCanvas.height / mapCanvas.width : undefined;
      const visibleOnly = resolvedProjectLayers.filter((l) => visibleLayerIds.has(l.id));
      const summary = summarizeProjectGeology(visibleOnly, resolvedProjectLayers);
      const { buildGeologicalMapPdf } = await import("@/lib/pdf/geologicalMapPdf");
      const blob = await buildGeologicalMapPdf({
        projectName: project?.name ?? "Proyecto",
        image,
        imageAspect,
        viewNote: `Vista ${view === "3d" ? "Perspectiva" : "Planta"} capturada del visor GeoScene3D el ${new Date().toISOString().slice(0, 10)}. Imagen base: Esri World Imagery.`,
        summary,
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `Mapa-geologico-${(project?.name ?? "proyecto").replace(/[^\w-]+/g, "_")}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) {
      toast.error("Error al generar el mapa: " + (e as Error).message);
    } finally {
      setGeologyMapBusy(false);
    }
  };
  const [corridor, setCorridor] = useState(50);
  const sectionRef = useRef(sectionOn);
  sectionRef.current = sectionOn;

  // Corte 3D (franja perpendicular a un eje): Los Verdes no tiene malla de
  // terreno CAD, así que no hay geometría deck.gl que recortar por shader;
  // en vez de eso se oculta la evidencia vectorial fuera de la franja.
  const [clipOn, setClipOn] = useState(false);
  const [clipAxis, setClipAxis] = useState<ClipAxis>("ns");
  const [clipCenter, setClipCenter] = useState<[number, number] | null>(null);
  const [clipThicknessM, setClipThicknessM] = useState(CLIP_THICKNESS_DEFAULT_M);
  const clipRef = useRef(clipOn);
  clipRef.current = clipOn;
  const dominantStrikeAzimuth = useMemo(() => {
    const structures = resolvedProjectLayers.find((l) => l.id === "geology.structures")?.data as
      | FeatureCollection
      | undefined;
    const azimuths = (structures?.features ?? [])
      .map((f) => planeFromProperties(f.properties as Record<string, unknown>)?.strikeDeg)
      .filter((v): v is number => typeof v === "number");
    return axialMeanDeg(azimuths);
  }, [resolvedProjectLayers]);
  const clipState = useMemo(
    () => ({
      axis: clipAxis,
      center: clipOn ? clipCenter : null,
      azimuthDeg: dominantStrikeAzimuth,
      thicknessM: clipThicknessM,
    }),
    [clipAxis, clipOn, clipCenter, dominantStrikeAzimuth, clipThicknessM],
  );
  // targets/anomalías privadas (sondajes activos) no pasan por projectGeoLayers,
  // así que el corte 3D se les aplica aparte, clonando la capa ya construida
  // con sus puntos filtrados por el mismo corredor.
  const clippedTargetsLayer = useMemo(() => {
    if (!targetsLayer || !clipState.center) return targetsLayer;
    type P = { lng: number; lat: number };
    const data = ((targetsLayer as Layer).props.data as P[]).filter((p) =>
      withinClipCorridor(clipState, [p.lng, p.lat]),
    );
    return (targetsLayer as Layer).clone({ data } as never);
  }, [targetsLayer, clipState]);
  const clippedAnomaliesLayer = useMemo(() => {
    if (!anomaliesLayer || !clipState.center) return anomaliesLayer;
    type P = { lng: number; lat: number };
    const data = ((anomaliesLayer as Layer).props.data as P[]).filter((p) =>
      withinClipCorridor(clipState, [p.lng, p.lat]),
    );
    return (anomaliesLayer as Layer).clone({ data } as never);
  }, [anomaliesLayer, clipState]);
  const clippedSatAnomaliesLayer = useMemo(() => {
    if (!satAnomaliesLayer || !clipState.center) return satAnomaliesLayer;
    type P = { centroidLng: number; centroidLat: number };
    const data = ((satAnomaliesLayer as Layer).props.data as P[]).filter((p) =>
      withinClipCorridor(clipState, [p.centroidLng, p.centroidLat]),
    );
    return (satAnomaliesLayer as Layer).clone({ data } as never);
  }, [satAnomaliesLayer, clipState]);
  // Modelo 3D (wireframes RBF): cada malla se filtra por el centroide que
  // useWireframesLayer calculó, no por el corredor de projectGeoLayers (son
  // mallas de sesión privada, no FeatureCollections).
  // Se filtra por el bounding box que useWireframesLayer calculó (no un solo
  // centroide, para no descartar un cuerpo extendido que cruza el corredor
  // sin tener su centroide adentro).
  const clippedWireframeLayers = useMemo(() => {
    if (!clipState.center) return wireframeLayers;
    return wireframeLayers.filter((l) => {
      const bbox = (l.props as Record<string, unknown>).geoMeshBBox as LngLatBBox | undefined;
      return !bbox || bboxWithinClipCorridor(clipState, bbox);
    });
  }, [wireframeLayers, clipState]);
  const section = useMemo(() => {
    if (sectionPts.length < 2) return null;
    const [a, b] = sectionPts;
    const structures = resolvedProjectLayers.find((l) => l.id === "geology.structures")?.data as
      | FeatureCollection
      | undefined;
    return {
      length: sectionLength(a, b),
      azimuth: sectionAzimuth(a, b),
      profile: drape
        ? terrainProfile(a, b, drape.sample)
        : cadTerrain
          ? terrainProfile(a, b, cadElevationSampler(cadTerrain.tile))
          : [],
      structures: structuresInSection(a, b, structures, corridor),
      geology: sectionGeology(
        a,
        b,
        resolvedProjectLayers.find((l) => l.id === "geology.official_map_units")?.data as
          | FeatureCollection
          | undefined,
        resolvedProjectLayers.find((l) => l.id === "geology.official_faults")?.data as
          | FeatureCollection
          | undefined,
      ),
    };
  }, [sectionPts, drape, cadTerrain, resolvedProjectLayers, corridor]);

  // Sondajes proyectados sobre el corte, para interpretación IA (geólogo senior
  // razonando continuidad de mineralización a partir de intercepts reales).
  const { data: sectionHoles } = useDrillHoles(privateProjectId);
  const { byHole: sectionLogsByHole } = useProjectCoreLogs(privateProjectId);
  const sectionProjectedHoles = useMemo(() => {
    if (sectionPts.length < 2 || !sectionHoles.length) return [];
    const [a, b] = sectionPts;
    const line = buildSectionLine([a[1], a[0]], [b[1], b[0]]);
    return projectHolesToSection(sectionHoles, sectionLogsByHole, line, corridor);
  }, [sectionPts, sectionHoles, sectionLogsByHole, corridor]);
  const [sectionInterpretation, setSectionInterpretation] = useState<string | null>(null);
  const [sectionInterpreting, setSectionInterpreting] = useState(false);
  useEffect(() => {
    setSectionInterpretation(null);
  }, [sectionPts]);
  const interpretSection = async () => {
    if (sectionInterpreting || !section || sectionPts.length < 2) return;
    setSectionInterpreting(true);
    try {
      const { data, error } = await supabase.functions.invoke("section-interpret", {
        body: {
          line: {
            lengthM: section.length,
            bearingDeg: section.azimuth,
            start: sectionPts[0],
            end: sectionPts[1],
          },
          maxOffsetM: corridor,
          projectName: project?.name,
          holes: sectionProjectedHoles.map((ph) => ({
            hole_id: ph.hole.hole_id,
            alongM: ph.alongM,
            signedOffsetM: ph.signedOffsetM,
            azimuth: ph.hole.azimuth,
            dip: ph.hole.dip,
            depth: ph.hole.actual_depth ?? ph.hole.planned_depth,
            intercepts: ph.logs.map((l) => ({
              from: l.depth_from,
              to: l.depth_to,
              au: l.au_gpt,
              cu: l.cu_pct,
              lithology: l.lithology,
              alteration: l.alteration,
            })),
          })),
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setSectionInterpretation(data.interpretation as string);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error generando interpretación");
    } finally {
      setSectionInterpreting(false);
    }
  };
  const sectionLayer = useMemo(() => {
    if (!sectionOn || !sectionPts.length) return null;
    const z = (p: LngLat) => (drape?.sample(p[0], p[1]) ?? drape?.fallback ?? 0) + 6;
    return new GeoJsonLayer({
      id: "tool.section",
      data: {
        type: "FeatureCollection",
        features: [
          ...sectionPts.map((p, i) => ({
            type: "Feature" as const,
            properties: { label: i ? "A′" : "A" },
            geometry: { type: "Point" as const, coordinates: [p[0], p[1], z(p)] },
          })),
          ...(sectionPts.length === 2
            ? [
                {
                  type: "Feature" as const,
                  properties: {},
                  geometry: {
                    type: "LineString" as const,
                    coordinates: sectionPts.map((p) => [p[0], p[1], z(p)]),
                  },
                },
              ]
            : []),
        ],
      } as never,
      getLineColor: [43, 74, 203, 255],
      getFillColor: [247, 245, 240, 255],
      getLineWidth: 3,
      lineWidthUnits: "pixels",
      pointRadiusUnits: "pixels",
      getPointRadius: 6,
      stroked: true,
      parameters: { depthTest: false } as never,
    });
  }, [sectionOn, sectionPts, drape]);
  const activePriorities = activePrioritiesProp ?? DEFAULT_ACTIVE_PRIORITIES;
  const projectGeoLayers = useMemo(() => {
    if (mode === "resource") return [];
    return resolvedProjectLayers
      .filter((layer) => visibleLayerIds.has(layer.id))
      .map((layer) => {
        const color = evidenceColor(layer.definition.evidence);
        const dashed = isDashedEvidence(layer.definition.evidence);
        const spectral = SPECTRAL_LAYER_IDS.has(layer.id);
        const rgb: [number, number, number] = [color[0], color[1], color[2]];
        const source = filterByPriority(
          layer.id === "remote_sensing.hyperspectral"
            ? filterSpectral(layer.data as FeatureCollection, spectralTop, includeOxides)
            : (layer.data as FeatureCollection),
          activePriorities,
        );
        const units = layer.id === "geology.official_map_units";
        const grades = layer.id === "sampling.results" && sampleGradeFilter;
        const graded = grades
          ? {
              ...source,
              features: source.features.filter((f) => {
                const v = gradeValue(f.properties, sampleGradeFilter.commodity);
                return sampleGradeFilter.cutoff <= 0
                  ? true
                  : v != null && v >= sampleGradeFilter.cutoff;
              }),
            }
          : source;
        // El corte 3D no recorta la malla de terreno (no existe para Los Verdes),
        // oculta en cambio la evidencia fuera de la franja. La tenencia se deja
        // completa como referencia geográfica.
        const clipped =
          clipState.center && layer.id !== "territory.cadastre"
            ? {
                ...graded,
                features: graded.features.filter((f) =>
                  geometryWithinClipCorridor(clipState, f.geometry),
                ),
              }
            : graded;
        const data = drape
          ? drapeFeatureCollection(clipped, drape.sample, {
              fallback: drape.fallback,
              offsetM: 8,
            })
          : clipped;
        return new GeoJsonLayer({
          id: `project:${layer.id}`,
          data: data as never,
          pickable: true,
          stroked: true,
          filled: true,
          opacity: layerOpacity?.[layer.id] ?? 1,
          getFillColor: units
            ? (f: { properties?: Record<string, unknown> }) => [
                ...unitColor(f.properties?.codigo ?? f.properties?.nombre),
                110,
              ]
            : grades
              ? (f: { properties?: Record<string, unknown> }) => [
                  ...gradeColorFor(
                    gradeValue(f.properties, sampleGradeFilter.commodity),
                    sampleGradeFilter.commodity,
                  ),
                  220,
                ]
              : layer.id === "territory.cadastre"
                ? [color[0], color[1], color[2], 0]
                : layer.id === "targets.exploration"
                  ? (f: { properties?: Record<string, unknown> }) =>
                      priorityHalo(f.properties?.prioridad, 1)
                  : spectral
                    ? (f: { properties?: Record<string, unknown> }) =>
                        spectralFill(f.properties, rgb)
                    : [color[0], color[1], color[2], dashed ? 6 : 12],
          getLineColor: grades
            ? (f: { properties?: Record<string, unknown> }) => [
                ...gradeColorFor(
                  gradeValue(f.properties, sampleGradeFilter.commodity),
                  sampleGradeFilter.commodity,
                ),
                255,
              ]
            : spectral
              ? (f: { properties?: Record<string, unknown> }) => {
                  const c = spectralFill(f.properties, rgb);
                  return [c[0], c[1], c[2], 230];
                }
              : layer.id === "territory.cadastre"
                ? [color[0], color[1], color[2], 150]
                : layer.id === "targets.exploration"
                  ? (f: { properties?: Record<string, unknown> }) =>
                      priorityHalo(f.properties?.prioridad, 0)
                  : color,
          getLineWidth: layer.id === "territory.cadastre" ? 1 : dashed ? 1.25 : 1.75,
          lineWidthUnits: "pixels",
          pointType: "circle",
          // Píxel satelital a escala real (EMIT ~60 m, ASTER ~90 m) en 3D;
          // muestras: símbolo compacto a escala real que se clampa en píxeles
          // al alejar, en vez de un disco gigante fijo.
          getPointRadius: grades
            ? 18
            : spectral && view === "3d"
              ? layer.id.includes("aster")
                ? 45
                : 30
              : 6,
          pointRadiusUnits: grades || (spectral && view === "3d") ? "meters" : "pixels",
          pointRadiusMinPixels: grades ? 2.5 : spectral && view === "3d" ? 1 : 4,
          pointRadiusMaxPixels: grades ? 7 : 14,
          // El relieve del primer plano oculta lo que está detrás.
          parameters: { depthTest: view === "3d" } as never,
          updateTriggers: {
            getLineColor: [layer.definition.evidence, sampleGradeFilter?.commodity],
            getFillColor: [sampleGradeFilter?.commodity],
          },
          // keep a reference for tooltips
          ...({ geoProjectLayer: layer } as Record<string, unknown>),
        });
      });
  }, [
    mode,
    view,
    resolvedProjectLayers,
    visibleLayerIds,
    layerOpacity,
    drape,
    spectralTop,
    includeOxides,
    sampleGradeFilter,
    clipState,
    activePriorities,
  ]);
  const planes = useMemo(() => {
    const fc = resolvedProjectLayers.find((l) => l.id === "geology.structures")?.data;
    return (fc?.features ?? [])
      .map((f) => planeFromProperties(f.properties as Record<string, unknown>))
      .filter((p): p is NonNullable<typeof p> => p != null);
  }, [resolvedProjectLayers]);
  const measureLayer = useMemo(() => {
    if (!measuring || !measurePts.length) return null;
    const z = (p: LngLat) => (drape?.sample(p[0], p[1]) ?? drape?.fallback ?? 0) + 6;
    const pts = measurePts.map((p) => [p[0], p[1], z(p)]);
    return new GeoJsonLayer({
      id: "tool:measure",
      data: {
        type: "FeatureCollection",
        features: [
          ...(pts.length > 1
            ? [
                {
                  type: "Feature",
                  properties: {},
                  geometry: { type: "LineString", coordinates: pts },
                },
              ]
            : []),
          ...pts.map((c) => ({
            type: "Feature",
            properties: {},
            geometry: { type: "Point", coordinates: c },
          })),
        ],
      } as never,
      stroked: true,
      getLineColor: [230, 120, 30, 255],
      getFillColor: [230, 120, 30, 255],
      getLineWidth: 2,
      lineWidthUnits: "pixels",
      pointRadiusUnits: "pixels",
      getPointRadius: 4,
      parameters: { depthTest: false } as never,
    });
  }, [measuring, measurePts, drape]);

  // Discos estructurales: rumbo/manteo de terreno como planos orientados.
  const structurePlaneLayer = useMemo(() => {
    if (mode === "resource" || view !== "3d" || !visibleLayerIds.has("geology.structures"))
      return null;
    const source = resolvedProjectLayers.find((l) => l.id === "geology.structures");
    if (!source) return null;
    const discs: { code: string; ring: [number, number, number][]; label: string }[] = [];
    for (const f of (source.data as FeatureCollection).features) {
      const plane = planeFromProperties(f.properties as Record<string, unknown>);
      if (!plane || f.geometry?.type !== "LineString") continue;
      const c = f.geometry.coordinates;
      const lng = (c[0][0] + c[c.length - 1][0]) / 2;
      const lat = (c[0][1] + c[c.length - 1][1]) / 2;
      if (clipState.center && !withinClipCorridor(clipState, [lng, lat])) continue;
      const z = (drape?.sample(lng, lat) ?? drape?.fallback ?? 0) + 4;
      discs.push({
        code: plane.code,
        ring: discRing([lng, lat, z], plane, 38),
        label: `${plane.code} · rumbo ${Math.round(plane.strikeDeg)}° · manteo ${plane.dipDeg}° → ${Math.round(plane.dipDirectionDeg)}°`,
      });
    }
    if (!discs.length) return null;
    const color = evidenceColor(source.definition.evidence);
    return new PolygonLayer({
      id: "geology.structure_planes",
      data: discs,
      getPolygon: (d: (typeof discs)[number]) => d.ring,
      filled: true,
      stroked: true,
      getFillColor: [color[0], color[1], color[2], 60],
      getLineColor: [color[0], color[1], color[2], 255],
      getLineWidth: 2,
      lineWidthUnits: "pixels",
      pickable: true,
      parameters: { depthTest: false } as never,
    });
  }, [mode, view, visibleLayerIds, resolvedProjectLayers, drape, clipState]);

  // Anomalías extruidas: la base se apoya en el relieve, no en cota 0.
  const drapedSatLayer = useMemo(() => {
    if (!clippedSatAnomaliesLayer || !drape) return clippedSatAnomaliesLayer;
    type P = { rings: number[][][]; centroidLng: number; centroidLat: number };
    return (clippedSatAnomaliesLayer as Layer).clone({
      getPolygon: (d: P) => {
        const z = drape.sample(d.centroidLng, d.centroidLat) ?? drape.fallback;
        return d.rings.map((r) => r.map((p) => [p[0], p[1], z]));
      },
      updateTriggers: { getPolygon: [drape] },
    } as never);
  }, [clippedSatAnomaliesLayer, drape]);

  // Escena Sentinel-2 procesada por el pipeline del proyecto (índices reales,
  // malla de visualización). Se drapea sobre DEM/CAD sin test de profundidad.
  const processedLayer = useMemo(() => {
    if (!processedScene || mode === "resource") return null;
    const { data, index, opacity } = processedScene;
    const range = indexRange(data, index);
    return new GeoJsonLayer({
      id: "project:sentinel2-processed",
      data: (drape
        ? drapeFeatureCollection(data, drape.sample, { fallback: drape.fallback, offsetM: 3 })
        : data) as never,
      pickable: true,
      stroked: false,
      filled: true,
      opacity,
      getFillColor: (f: { properties?: Record<string, unknown> }) => {
        const v = Number(f.properties?.[index]);
        if (!Number.isFinite(v) || v === -9999) return [0, 0, 0, 0];
        const c = rampColor(v, range);
        return [c[0], c[1], c[2], 210];
      },
      parameters: { depthTest: false } as never,
      updateTriggers: { getFillColor: [index, range[0], range[1]] },
    });
  }, [processedScene, mode, drape]);

  useEffect(() => {
    if (!mapDiv.current || mapRef.current) return;

    const center: [number, number] = [
      Number(active?.center_lng ?? -70.5),
      Number(active?.center_lat ?? -30),
    ];
    const map = new maplibregl.Map({
      container: mapDiv.current,
      style: MAP_STYLE,
      center,
      zoom: 11,
      ...projectCamera(view),
      maxPitch: 80,
      attributionControl: { compact: true },
      // Permite capturar la vista exacta para la ficha PDF.
      canvasContextAttributes: { preserveDrawingBuffer: true },
    } as maplibregl.MapOptions);

    const syncSnapshotViewState = () => setSnapshotViewState(mapSnapshotViewState(map));

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-left");
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }), "bottom-left");
    map.on("load", () => {
      const overlay = new MapboxOverlay({
        interleaved: false,
        layers: [],
        deviceProps: { webgl: { preserveDrawingBuffer: true } },
        getTooltip: (info: {
          layer?: { props?: Record<string, unknown> } | null;
          object?: { properties?: Record<string, unknown> } | null;
        }) => {
          const projectLayer = info.layer?.props?.geoProjectLayer as
            | ResolvedProjectLayer
            | undefined;
          if (!projectLayer || !info.object) return null;
          return featureLabel(info.object.properties) + " · clic para ficha";
        },
        onClick: (info: {
          layer?: { props?: Record<string, unknown> } | null;
          object?: { properties?: Record<string, unknown> } | null;
        }) => {
          if (sectionRef.current || measureRef.current || clipRef.current) return false;
          const projectLayer = info.layer?.props?.geoProjectLayer as
            | ResolvedProjectLayer
            | undefined;
          if (!projectLayer || !info.object) return false;
          setSelected({ layer: projectLayer, properties: info.object.properties ?? {} });
          return true;
        },
      } as never);
      map.addControl(overlay as unknown as maplibregl.IControl);
      overlayRef.current = overlay;
      if (project?.bbox) {
        const [w, so, e, n] = project.bbox;
        map.fitBounds(
          [
            [w, so],
            [e, n],
          ],
          { padding: 45, ...projectCamera(view), duration: 0 },
        );
      }
      syncSnapshotViewState();
      setReady(true);
    });
    map.on("moveend", syncSnapshotViewState);
    map.on("click", (e) => {
      if (measureRef.current) {
        setMeasurePts((prev) => [...prev, [e.lngLat.lng, e.lngLat.lat]]);
        return;
      }
      if (clipRef.current) {
        setClipCenter([e.lngLat.lng, e.lngLat.lat]);
        return;
      }
      if (!sectionRef.current) return;
      const p: LngLat = [e.lngLat.lng, e.lngLat.lat];
      setSectionPts((prev) => (prev.length >= 2 ? [p] : [...prev, p]));
    });
    // Re-drape once DEM tiles for the current view have loaded.
    let lastDrapeKey = "";
    map.on("idle", () => {
      if (!map.getTerrain()) return;
      const c = map.getCenter();
      const key = `${c.lng.toFixed(4)},${c.lat.toFixed(4)},${Math.round(map.getZoom())}`;
      if (key === lastDrapeKey) return; // avoid idle → re-render → idle loops
      lastDrapeKey = key;
      setTerrainEpoch((n) => n + 1);
    });

    map.on("error", (event: { error?: { message?: string } }) => {
      const message = event?.error?.message ?? "";
      if (/terrain|raster-dem|terrainDEM/i.test(message)) {
        try {
          map.setTerrain(null);
        } catch {
          // El basemap con pitch sigue disponible si falla el DEM.
        }
      }
    });

    mapRef.current = map;
    return () => {
      map.off("moveend", syncSnapshotViewState);
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    // Planta locks the camera to nadir so mouse/touch gestures cannot drift
    // the view into perspective while the selector says "Planta".
    const plan = view === "2d";
    map.setMaxPitch(plan ? 0 : 80);
    if (plan) {
      map.dragRotate.disable();
      map.touchZoomRotate.disableRotation();
      map.touchPitch.disable();
      map.keyboard.disableRotation();
    } else {
      map.dragRotate.enable();
      map.touchZoomRotate.enableRotation();
      map.touchPitch.enable();
      map.keyboard.enableRotation();
    }
    map.easeTo({
      ...projectCamera(view),
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 500,
    });
  }, [ready, view]);

  useEffect(() => {
    const element = mapDiv.current;
    if (!element) return;
    const observer = new ResizeObserver(() => mapRef.current?.resize());
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!ready || !mapRef.current) return;
    try {
      mapRef.current.setTerrain(
        // Regional DEM is the continuous base in Perspectiva. With a CAD survey it
        // runs at true scale so the CAD mesh (absolute heights) sits on it.
        terrainVisible && view === "3d"
          ? { source: "terrainDEM", exaggeration: cadTerrain ? 1 : 1.5 }
          : null,
      );
    } catch {
      try {
        mapRef.current.setTerrain(null);
      } catch {
        // Fail-safe: canvas 2D con pitch.
      }
    }
  }, [ready, terrainVisible, cadTerrain, view]);

  // Geofísica regional pública (EMAG2/WGM2012): fuentes raster WMS que se
  // agregan/quitan del estilo de MapLibre según su toggle, igual que el
  // terreno. Contexto regional, no reemplaza geofísica de detalle del
  // prospecto — ver caution en el registro de capas.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const visibility: Record<string, boolean> = {
      "geophysics.emag2": emag2Visible,
      "geophysics.wgm2012": wgm2012Visible,
    };
    for (const source of REGIONAL_GEOPHYSICS_SOURCES) {
      const layerId = source.sourceId;
      const wantsVisible = visibility[source.id];
      const hasLayer = map.getLayer(layerId);
      if (wantsVisible && !hasLayer) {
        if (!map.getSource(source.sourceId)) {
          map.addSource(source.sourceId, {
            type: "raster",
            tiles: source.tiles,
            tileSize: 256,
            attribution: source.attribution,
          });
        }
        map.addLayer({
          id: layerId,
          type: "raster",
          source: source.sourceId,
          paint: { "raster-opacity": 0.55 },
        });
      } else if (!wantsVisible && hasLayer) {
        map.removeLayer(layerId);
        if (map.getSource(source.sourceId)) map.removeSource(source.sourceId);
      }
    }
  }, [ready, emag2Visible, wgm2012Visible]);

  useEffect(() => {
    if (project?.bbox) return;
    if (!mapRef.current || !active?.center_lat || !active?.center_lng) return;
    mapRef.current.flyTo({
      center: [Number(active.center_lng), Number(active.center_lat)],
      zoom: 11,
      ...projectCamera(view),
      duration: 1200,
    });
  }, [active?.id, active?.center_lat, active?.center_lng]);

  useEffect(() => {
    if (!ready || !overlayRef.current) return;
    const layers = [
      cadTerrainLayer,
      processedLayer,
      ...projectGeoLayers,
      structurePlaneLayer,
      clippedTargetsLayer,
      drapedSatLayer,
      ...holeColumnLayers,
      ...trajectoryLayers,
      ...clippedWireframeLayers,
      clippedAnomaliesLayer,
      sectionLayer,
      measureLayer,
    ].filter(Boolean);
    overlayRef.current.setProps({ layers });
  }, [
    ready,
    cadTerrainLayer,
    processedLayer,
    projectGeoLayers,
    structurePlaneLayer,
    clippedTargetsLayer,
    drapedSatLayer,
    holeColumnLayers,
    trajectoryLayers,
    clippedWireframeLayers,
    clippedAnomaliesLayer,
    sectionLayer,
    measureLayer,
  ]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<SceneFocusDetail>).detail;
      if (!detail || !mapRef.current) return;
      const anchor = findAnchor(detail.kind, detail.code);
      if (!anchor) return;

      mapRef.current.flyTo({
        center: [anchor.lng, anchor.lat],
        zoom: 14.5,
        ...projectCamera(view),
        speed: 1.4,
        essential: true,
      });
    };
    window.addEventListener(SCENE_FOCUS_EVENT, handler);
    return () => window.removeEventListener(SCENE_FOCUS_EVENT, handler);
  }, [view]);

  const layerCount = useMemo(
    () =>
      [
        cadTerrainLayer,
        ...projectGeoLayers,
        targetsLayer,
        satAnomaliesLayer,
        ...holeColumnLayers,
        ...trajectoryLayers,
        ...wireframeLayers,
        anomaliesLayer,
      ].filter(Boolean).length,
    [
      cadTerrainLayer,
      projectGeoLayers,
      targetsLayer,
      satAnomaliesLayer,
      holeColumnLayers,
      trajectoryLayers,
      wireframeLayers,
      anomaliesLayer,
    ],
  );

  const canonicalManifest = useMemo(() => {
    const availableBindings: Record<string, boolean> = {
      terrain: terrainVisible,
      targets: Boolean(targetsLayer),
      satellite_anomalies: Boolean(satAnomaliesLayer),
      drillholes_completed: completedCollarCount + completedTrajectoryCount > 0,
      drillholes_proposed: proposedCollarCount + proposedTrajectoryCount > 0,
      drill_intercepts: interceptCount > 0,
      geophysics_anomalies: Boolean(anomaliesLayer),
      geology_wireframes: wireframeCount > 0,
      geophysics_emag2: emag2Visible,
      geophysics_wgm2012: wgm2012Visible,
    };
    const rendered = sceneBindingsForMode(mode)
      .filter(
        (binding) => visibleLayerIds.has(binding.canonicalId) && availableBindings[binding.key],
      )
      .map((binding) => binding.canonicalId as string);
    const projectIds =
      mode === "resource"
        ? []
        : resolvedProjectLayers.filter((l) => visibleLayerIds.has(l.id)).map((l) => l.id as string);
    return Array.from(new Set(["basemap.esri_imagery", ...rendered, ...projectIds]))
      .sort()
      .join(",");
  }, [
    mode,
    visibleLayerIds,
    resolvedProjectLayers,
    terrainVisible,
    targetsLayer,
    satAnomaliesLayer,
    completedCollarCount,
    completedTrajectoryCount,
    proposedCollarCount,
    proposedTrajectoryCount,
    interceptCount,
    anomaliesLayer,
    wireframeCount,
    emag2Visible,
    wgm2012Visible,
  ]);
  const filterManifest = useMemo(
    () => sceneFilterManifest(filters),
    [filters?.campaignId, filters?.highGradeOnly, filters?.timeCursor],
  );

  return (
    <div
      className="relative h-full w-full"
      data-geo-engine="deckgl"
      data-geo-mode={view}
      data-geo-project-id={active?.id ?? undefined}
      data-geo-crs="EPSG:4326"
      data-geo-layer-ids={canonicalManifest}
      data-geo-filters={filterManifest}
      data-geo-view-state={snapshotViewState ? JSON.stringify(snapshotViewState) : undefined}
      data-geo-scene-mode={mode}
      data-geo-terrain-source={
        cadTerrain && terrainVisible
          ? "cad_contours+aws_terrarium"
          : terrainVisible
            ? "aws_terrarium"
            : "none"
      }
    >
      <div className="absolute inset-0">
        <div ref={mapDiv} className="h-full w-full" />
      </div>
      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center bg-bg-panel/80 backdrop-blur">
          <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-gold" />
            Inicializando canvas 3D…
          </div>
        </div>
      )}
      <AnalysisDock
        spectralTop={spectralTop}
        onSpectralTop={setSpectralTop}
        includeOxides={includeOxides}
        onIncludeOxides={setIncludeOxides}
        hasSpectral={
          visibleLayerIds.has("remote_sensing.hyperspectral") &&
          resolvedProjectLayers.some((l) => l.id === "remote_sensing.hyperspectral")
        }
        terrainOpacity={terrainOpacity}
        onTerrainOpacity={setTerrainOpacity}
        hasTerrain={Boolean(cadTerrainLayer)}
        measuring={measuring}
        onMeasuring={(v) => {
          setMeasuring(v);
          setMeasurePts([]);
          if (v) {
            setSectionOn(false);
            setClipOn(false);
          }
        }}
        measurePts={measurePts}
        elevations={measurePts.map((p) => drape?.sample(p[0], p[1]) ?? null)}
        onViewPreset={
          view === "3d"
            ? (preset: MiningViewPreset) => {
                mapRef.current?.easeTo({ ...miningViewCamera(preset), duration: 700 });
              }
            : undefined
        }
        stereoOpen={stereoOpen}
        onStereo={setStereoOpen}
        planes={planes}
        sectionOn={sectionOn}
        sectionLabel={
          sectionOn
            ? sectionPts.length < 2
              ? `Corte: toca ${sectionPts.length ? "A′" : "A"}`
              : "Corte activo"
            : "Corte A–A′"
        }
        onSection={() => {
          setSectionOn((v) => !v);
          setSectionPts([]);
          setMeasuring(false);
          setClipOn(false);
        }}
        clipOn={clipOn}
        clipLabel={
          clipOn ? (clipCenter ? "Corte 3D activo" : "Corte 3D: toca el mapa") : "Corte 3D"
        }
        onClip={() => {
          setClipOn((v) => !v);
          setSectionOn(false);
          setMeasuring(false);
        }}
        propertyOn={propertyOpen}
        onProperty={() => setPropertyOpen((v) => !v)}
        onGeologyMap={exportGeologyMap}
        geologyMapBusy={geologyMapBusy}
      />
      {propertyOpen && (
        <PropertyAnalysisPanel
          projectName={project?.name ?? "Proyecto"}
          layers={resolvedProjectLayers}
          onFocus={([w, so, e, n]) =>
            mapRef.current?.fitBounds(
              [
                [w, so],
                [e, n],
              ],
              { padding: 80, duration: 900, maxZoom: 14.5 },
            )
          }
          captureView={captureView}
          viewNote={`Vista ${view === "3d" ? "Perspectiva" : "Planta"} capturada del visor GeoScene3D el ${new Date().toISOString().slice(0, 10)}. Capas encendidas: ${
            resolvedProjectLayers
              .filter((l) => visibleLayerIds.has(l.id))
              .map((l) => l.definition.label ?? l.id)
              .join(", ") || "ninguna"
          }. Imagen base: Esri World Imagery.`}
          onClose={() => setPropertyOpen(false)}
        />
      )}
      {(() => {
        const on = resolvedProjectLayers.filter((l) => visibleLayerIds.has(l.id));
        if (!on.length) return null;
        return (
          <div
            data-theme="im-light"
            className="pointer-events-none absolute bottom-3 right-3 z-20 hidden max-w-[16rem] rounded border border-hairline bg-surface/95 p-2 font-mono text-[9px] text-content shadow md:block"
            aria-label="Leyenda de capas encendidas"
          >
            <p className="mb-1 uppercase tracking-wider text-muted-foreground">
              Leyenda · encendido
            </p>
            {on.map((l) => {
              const c = evidenceColor(l.definition.evidence);
              const n = (l.data as FeatureCollection | undefined)?.features?.length;
              return (
                <p key={l.id} className="flex items-center gap-1.5 leading-tight">
                  <span
                    className="inline-block h-2 w-3 shrink-0 rounded-sm"
                    style={{
                      background: `rgb(${c[0]},${c[1]},${c[2]})`,
                      borderStyle: isDashedEvidence(l.definition.evidence) ? "dashed" : "solid",
                      borderWidth: 1,
                    }}
                  />
                  <span className="truncate">{l.definition.label ?? l.id}</span>
                  {n != null && <span className="ml-auto text-muted-foreground">{n}</span>}
                  <span className="text-muted-foreground">
                    · {String(l.definition.evidence).toUpperCase()}
                  </span>
                </p>
              );
            })}
          </div>
        );
      })()}
      {selected && (
        <FeatureInspector
          layer={selected.layer}
          properties={selected.properties}
          onClose={() => setSelected(null)}
        />
      )}
      {sectionOn && section && (
        <SectionProfilePanel
          {...section}
          corridor={corridor}
          onCorridor={setCorridor}
          holeCount={sectionProjectedHoles.length}
          onInterpret={interpretSection}
          interpreting={sectionInterpreting}
          interpretation={sectionInterpretation}
          onClose={() => {
            setSectionOn(false);
            setSectionPts([]);
          }}
        />
      )}
      {clipOn && (
        <ClipPlanePanel
          axis={clipAxis}
          onAxis={setClipAxis}
          strikeAzimuth={dominantStrikeAzimuth}
          thicknessM={clipThicknessM}
          onThickness={setClipThicknessM}
          hasCenter={Boolean(clipCenter)}
          onClearCenter={() => setClipCenter(null)}
          onClose={() => {
            setClipOn(false);
            setClipCenter(null);
          }}
        />
      )}
      {cadTerrainLayer && cadTerrain && (
        <details className="absolute bottom-12 right-3 z-10 max-w-[min(24rem,calc(100%-1.5rem))] max-h-[35%] overflow-auto rounded border border-border bg-bg-secondary/90 px-2 py-1.5 font-mono text-[9px] leading-snug text-muted-foreground backdrop-blur">
          <summary className="cursor-pointer font-semibold text-foreground">
            Relieve CAD · DERIVADO de curvas DECLARADAS
          </summary>
          <span className="block">{cadTerrain.notice}</span>
          {cadTerrain.imagery && (
            <span className="block mt-1">
              {cadTerrain.imagery.attribution} · {cadTerrain.imagery.notice}
            </span>
          )}
        </details>
      )}
      <div className="absolute bottom-3 right-3 z-10 rounded border border-border bg-bg-secondary/90 px-2 py-1 font-mono text-[10px] text-muted-foreground backdrop-blur">
        deck.gl · {layerCount} capa{layerCount === 1 ? "" : "s"} · modo {mode}
        {surfaceMode && satAnomaliesCount > 0 && (
          <span className="ml-1 text-gold">· {satAnomaliesCount} anomalías sat</span>
        )}
        {subsurfaceMode && (completedTrajectoryCount > 0 || completedCollarCount > 0) && (
          <span className="ml-1 text-gold">· {completedTrajectoryCount} sondajes ejecutados</span>
        )}
        {subsurfaceMode && (proposedTrajectoryCount > 0 || proposedCollarCount > 0) && (
          <span className="ml-1 text-amber-500">· {proposedTrajectoryCount} propuestos</span>
        )}
        {subsurfaceMode && interceptCount > 0 && (
          <span className="ml-1 text-gold">· {interceptCount} interceptos</span>
        )}
        {subsurfaceMode && wireframeCount > 0 && (
          <span className="ml-1 text-gold">· {wireframeCount} wireframes</span>
        )}
        {subsurfaceMode && anomaliesCount > 0 && (
          <span className="ml-1 text-gold">· {anomaliesCount} anomalías geofísicas</span>
        )}
      </div>
    </div>
  );
}
