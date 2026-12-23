import { ClientOnly, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Layers,
  Satellite,
  BarChart3,
  ClipboardCheck,
  Map as MapIcon,
  LocateFixed,
  ChevronDown,
} from "lucide-react";
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { PUBLIC_INTELLIGENCE_PATHS } from "./landingNavigation";
import cholquiPreview from "@/assets/cholqui-cadastre-thumbnail.svg";
import verdesPreview from "@/assets/losverdes-cadastre-thumbnail.svg";

const HeroCadastreMap = lazy(() => import("./HeroCadastreMap"));

const AREAS = {
  cholqui: { name: "Cholqui · Melipilla", image: cholquiPreview, lat: -33.84, lng: -71.03 },
  losverdes: { name: "Los Verdes · Los Vilos", image: verdesPreview, lat: -32.032, lng: -71.114 },
} as const;
export type PreviewArea = keyof typeof AREAS;

const INTEL = [
  { icon: Layers, label: "Capas geológicas", to: PUBLIC_INTELLIGENCE_PATHS.geologicalLayers },
  {
    icon: Satellite,
    label: "Imágenes satelitales",
    to: PUBLIC_INTELLIGENCE_PATHS.satelliteImagery,
  },
  { icon: BarChart3, label: "Análisis de datos", to: PUBLIC_INTELLIGENCE_PATHS.dataAnalysis },
  {
    icon: ClipboardCheck,
    label: "Evaluación de proyectos",
    to: PUBLIC_INTELLIGENCE_PATHS.projectEvaluation,
  },
];

/** WebGL is optional; the local source-derived preview and public map route always remain. */
class PreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function HeroGeospatial() {
  const [area, setArea] = useState<PreviewArea>("cholqui");
  const [interactive, setInteractive] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
    // No expensive preview on phones or reduced-motion clients
    // unless explicitly requested. The archive image is immediately available.
    const media = window.matchMedia(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
    );
    if (media.matches) setInteractive(true);
  }, []);
  const selected = AREAS[area];
  return (
    <section
      aria-label="Catastro minero e inversiones"
      className="border-b border-[#263444] bg-[#080e17] text-slate-100"
    >
      <div className="mx-auto max-w-[100rem] px-4 pb-5 pt-5 sm:px-8 sm:pb-8 sm:pt-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.19em] text-[#e0aa82]">
              GeoCapitals · Plataforma de inteligencia minera
            </p>
            <h1 className="mt-2 font-serif text-[clamp(2rem,4.5vw,4.5rem)] leading-[1.04] tracking-tight">
              Catastro minero <span className="text-[#edb68e]">e inversión.</span>
            </h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-300 sm:text-base">
              Consulta concesiones, explora el territorio y evalúa proyectos mineros desde el mapa.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Link
              to="/catastro/mapa"
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-sm bg-[#e4a77c] px-4 py-3 text-xs font-semibold text-[#080e17] hover:bg-[#f8c9a9] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:text-sm"
            >
              Explorar catastro en vivo{" "}
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </Link>
            <a
              href="#invertir"
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-sm border border-[#e4a77c] px-4 py-3 text-xs font-semibold text-[#edb68e] hover:bg-[#203244] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:text-sm"
            >
              Ver proyectos en explotación{" "}
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </a>
          </div>
        </div>

        <div className="mt-5 grid overflow-hidden border border-[#425264] bg-[#101c29] lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0">
            <figure aria-label="Vista previa cartográfica del catastro" className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#425264] px-3 py-2 sm:px-5">
                <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.11em] text-slate-300">
                  <MapIcon className="size-4 text-[#e4a77c]" aria-hidden="true" /> Catastro ·
                  SERNAGEOMIN / SIGEX
                </span>
                <div
                  className="flex items-center gap-1"
                  role="group"
                  aria-label="Área de vista previa"
                >
                  {(Object.keys(AREAS) as PreviewArea[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={area === key}
                      disabled={!hydrated}
                      onClick={() => setArea(key)}
                      className={`min-h-10 px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-white disabled:opacity-60 ${area === key ? "bg-[#e4a77c] text-[#080e17]" : "text-slate-300 hover:bg-[#24394b]"}`}
                    >
                      {key === "cholqui" ? "Cholqui" : "Los Verdes"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative h-64 overflow-hidden bg-[#0d1824] sm:h-[26rem] lg:h-[28rem]">
                <img
                  src={selected.image}
                  alt={`Contornos catastrales archivados de ${selected.name}`}
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover sm:object-contain"
                />
                {interactive && (
                  <ClientOnly fallback={null}>
                    <PreviewBoundary key={area}>
                      <Suspense fallback={null}>
                        <HeroCadastreMap area={area} />
                      </Suspense>
                    </PreviewBoundary>
                  </ClientOnly>
                )}
                <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[70%] border border-[#526476] bg-[#080e17]/95 px-2.5 py-1.5">
                  <p className="font-mono text-[10px] tracking-wider text-[#edb68e]">
                    MUESTRA CATASTRAL ARCHIVADA
                  </p>
                  <p className="mt-1 text-xs font-medium text-white">{selected.name}</p>
                </div>
              </div>
              <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[#425264] px-3 py-2 sm:px-5">
                <span className="max-w-[36rem] text-[11px] leading-relaxed text-slate-300">
                  Contornos de archivo. Fecha de actualización no informada; no acreditan dominio ni
                  vigencia. Consulta el catastro completo para información vigente.
                </span>
                <div className="flex flex-wrap gap-3 text-xs font-medium text-[#edb68e]">
                  <Link
                    to="/catastro/mapa"
                    search={{ lat: selected.lat, lng: selected.lng, z: 12 }}
                    className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-[#d5a079] bg-[#080e17] px-3 text-xs font-medium text-[#edb68e] hover:bg-[#24394b] focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <LocateFixed className="size-4" aria-hidden="true" /> Abrir esta zona
                  </Link>
                  <button
                    type="button"
                    aria-pressed={interactive}
                    disabled={!hydrated}
                    className="min-h-11 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-60"
                    onClick={() => setInteractive(!interactive)}
                  >
                    {interactive ? "Vista estática" : "Activar mapa interactivo"}
                  </button>
                  <Link
                    to="/visor-3d"
                    className="inline-flex min-h-11 items-center gap-1 hover:underline focus-visible:outline-2 focus-visible:outline-white"
                  >
                    Visor 3D <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </figcaption>
            </figure>
          </div>
          <aside
            aria-label="Servicios e inversión"
            className="flex flex-col justify-between border-t border-[#425264] lg:border-l lg:border-t-0"
          >
            <div className="px-4 py-5 sm:px-6">
              <p className="font-mono text-[10px] uppercase tracking-widest text-[#edb68e]">
                01 · Catastro como servicio
              </p>
              <h2 className="mt-2 font-serif text-2xl leading-tight">
                Explora, consulta, monitorea.
              </h2>
              <ul className="mt-4 space-y-0 text-sm text-slate-200">
                {(
                  [
                    ["Mapa de concesiones", "/catastro/mapa"],
                    ["Catastro internacional", "/catastro/global"],
                    ["Planes y herramientas Pro", "/catastro/precios"],
                  ] as const
                ).map(([label, to]) => (
                  <li key={to} className="border-t border-slate-700">
                    <Link
                      to={to}
                      className="flex min-h-11 items-center justify-between gap-2 hover:text-[#edb68e] focus-visible:outline-2 focus-visible:outline-white"
                    >
                      {label}
                      <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-t border-[#425264] bg-[#152839] px-4 py-5 sm:px-6">
              <p className="font-mono text-[10px] uppercase tracking-widest text-[#edb68e]">
                02 · Inversión minera
              </p>
              <p className="mt-2 font-serif text-xl">Proyectos, fichas, data room.</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Términos referenciales sujetos a verificación y contrato.
              </p>
              <Link
                to="/inversion/terminal"
                className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#edb68e] hover:underline focus-visible:outline-2 focus-visible:outline-white"
              >
                Investor Terminal <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          </aside>
        </div>
        <nav
          aria-label="Herramientas de geo-inteligencia"
          className="mt-3 grid grid-cols-2 gap-px border border-[#425264] bg-[#425264] lg:grid-cols-4"
        >
          {INTEL.map(({ icon: Icon, label, to }) => (
            <Link
              key={label}
              to={to}
              className="flex min-h-14 min-w-0 items-center gap-2 bg-[#101c29] px-3 py-2 text-xs text-slate-100 hover:bg-[#1e3144] focus-visible:outline-2 focus-visible:outline-white sm:text-sm"
            >
              <Icon aria-hidden="true" className="size-5 shrink-0 text-[#edb68e]" />
              <span className="flex-1">{label}</span>
              <ArrowRight aria-hidden="true" className="hidden size-4 sm:block" />
            </Link>
          ))}
        </nav>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-300">
          <a
            href="#apps"
            className="inline-flex min-h-11 items-center gap-2 hover:underline focus-visible:outline-2 focus-visible:outline-white"
          >
            Conocer las apps <ChevronDown aria-hidden="true" className="size-4" />
          </a>
          <Link
            to="/proyectos"
            className="inline-flex min-h-11 items-center hover:underline focus-visible:outline-2 focus-visible:outline-white"
          >
            Catálogo de proyectos
          </Link>
          <Link
            to="/inversion-colateral"
            className="inline-flex min-h-11 items-center hover:underline focus-visible:outline-2 focus-visible:outline-white"
          >
            Alternativa con parcela en garantía
          </Link>
        </div>
      </div>
    </section>
  );
}
