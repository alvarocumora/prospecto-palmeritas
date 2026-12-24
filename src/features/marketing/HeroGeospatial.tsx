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
import cholquiPreview from "@/assets/cholqui-cadastre-atlas-desktop.svg";
import verdesPreview from "@/assets/losverdes-cadastre-atlas-desktop.svg";
import cholquiMobile from "@/assets/cholqui-cadastre-atlas-mobile.svg";
import verdesMobile from "@/assets/losverdes-cadastre-atlas-mobile.svg";

const HeroCadastreMap = lazy(() => import("./HeroCadastreMap"));

const AREAS = {
  cholqui: {
    name: "Cholqui · Melipilla",
    image: cholquiPreview,
    mobile: cholquiMobile,
    lat: -33.84,
    lng: -71.03,
  },
  losverdes: {
    name: "Los Verdes · Los Vilos",
    image: verdesPreview,
    mobile: verdesMobile,
    lat: -32.032,
    lng: -71.114,
  },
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
    const media = window.matchMedia(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
    );
    if (media.matches) setInteractive(true);
  }, []);
  const selected = AREAS[area];
  return (
    <>
      <section
        aria-label="Catastro minero e inversiones"
        className="relative isolate min-h-[790px] overflow-hidden bg-[#08151b] text-[#f7f2e8] lg:min-h-[790px] xl:min-h-[min(940px,100svh)]"
      >
        <figure
          aria-label="Vista previa cartográfica del catastro"
          className="absolute inset-0 m-0"
        >
          <div className="absolute inset-x-0 top-[8rem] bottom-[3rem] overflow-hidden lg:inset-0">
            <picture>
              <source media="(max-width: 1023px)" srcSet={selected.mobile} />
              <img
                src={selected.image}
                alt={`Contornos catastrales archivados de ${selected.name}`}
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover object-center"
              />
            </picture>
            {interactive && (
              <ClientOnly fallback={null}>
                <PreviewBoundary key={area}>
                  <Suspense fallback={null}>
                    <HeroCadastreMap area={area} atlas />
                  </Suspense>
                </PreviewBoundary>
              </ClientOnly>
            )}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,#08151b_0%,#08151bdb_24%,#08151b99_36%,#08151b00_52%,#08151b00_72%,#08151b_95%)] lg:bg-[linear-gradient(90deg,#071318_0%,#071318ed_14%,#071318c2_30%,#07131840_51%,#07131800_78%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#08151b] to-transparent"
          />
          <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto flex max-w-[100rem] flex-col gap-3 px-5 pb-5 lg:flex-row lg:items-end lg:justify-between lg:px-12 lg:pb-8">
            <div className="max-w-md text-[11px] leading-relaxed text-[#d8e2df]">
              <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-[#edb68e]">
                <MapIcon className="size-4" aria-hidden="true" /> MUESTRA CATASTRAL ARCHIVADA
              </p>
              <p className="mt-1 font-medium">
                {selected.name} <span className="text-[#afc0bd]">· SERNAGEOMIN / SIGEX</span>
              </p>
              <p className="mt-1 text-[#afc0bd]">
                Fecha de actualización no informada. No acredita dominio ni vigencia.
              </p>
            </div>
            <div className="pointer-events-auto flex flex-wrap items-center gap-2 text-xs font-medium lg:justify-end">
              <div
                role="group"
                aria-label="Área de vista previa"
                className="flex items-center gap-1 rounded-full bg-[#08151b]/90 p-1 ring-1 ring-white/25 backdrop-blur-sm"
              >
                {(Object.keys(AREAS) as PreviewArea[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    disabled={!hydrated}
                    aria-pressed={area === key}
                    onClick={() => setArea(key)}
                    className={`min-h-10 rounded-full px-3 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-60 ${area === key ? "bg-[#e4a77c] text-[#08151b]" : "text-slate-200 hover:bg-white/10"}`}
                  >
                    {key === "cholqui" ? "Cholqui" : "Los Verdes"}
                  </button>
                ))}
              </div>
              <Link
                to="/catastro/mapa"
                search={{ lat: selected.lat, lng: selected.lng, z: 12 }}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#08151b]/90 px-4 text-[#edb68e] ring-1 ring-white/25 hover:bg-[#203039] focus-visible:outline-2 focus-visible:outline-white"
              >
                <LocateFixed className="size-4" aria-hidden="true" /> Abrir esta zona
              </Link>
              <button
                type="button"
                disabled={!hydrated}
                aria-pressed={interactive}
                onClick={() => setInteractive(!interactive)}
                className="min-h-11 rounded-full bg-[#08151b]/90 px-4 text-[#edb68e] ring-1 ring-white/25 hover:bg-[#203039] focus-visible:outline-2 focus-visible:outline-white disabled:opacity-60"
              >
                {interactive ? "Vista estática" : "Activar mapa interactivo"}
              </button>
            </div>
          </figcaption>
        </figure>
        <div className="pointer-events-none relative z-10 mx-auto max-w-[100rem] px-5 pt-[6.6rem] sm:px-10 lg:px-12 lg:pt-[10.5rem]">
          <div className="max-w-[30rem] lg:max-w-[39rem]">
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-[#edb68e] sm:text-xs">
              GeoCapitals / Atlas minero
            </p>
            <h1 className="mt-3 font-serif text-[clamp(3.05rem,7.1vw,7.5rem)] leading-[0.89] tracking-[-0.055em] text-[#f7f2e8]">
              El territorio,
              <br />
              <span className="italic text-[#e4a77c]">primero.</span>
            </h1>
            <p className="mt-5 max-w-md text-sm font-medium leading-relaxed text-[#e0e8e4] sm:text-base lg:text-lg">
              Catastro minero e inversión. Explora concesiones, antecedentes y proyectos.
            </p>
            <div className="pointer-events-auto mt-5 grid grid-cols-2 items-stretch gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
              <Link
                to="/catastro/mapa"
                className="inline-flex min-h-12 items-center justify-between gap-2 rounded-full bg-[#f7f2e8] px-3 py-3 text-xs font-semibold sm:justify-start sm:px-5 sm:text-sm text-[#08151b] hover:bg-[#e4a77c] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              >
                Explorar catastro en vivo{" "}
                <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
              </Link>
              <a
                href="#invertir"
                className="inline-flex min-h-12 items-center justify-between gap-2 rounded-full bg-[#08151b]/90 px-3 py-3 text-xs font-semibold sm:justify-start sm:px-5 text-[#edb68e] ring-1 ring-[#e4a77c]/70 hover:bg-[#203039] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:text-sm"
              >
                Ver proyectos en explotación{" "}
                <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
              </a>
            </div>
            <div className="pointer-events-auto mt-5 hidden max-w-md border-t border-white/20 pt-3 text-sm text-[#c7d7d4] lg:block">
              <Link
                to="/catastro/precios"
                className="inline-flex min-h-11 items-center gap-2 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
              >
                Catastro como servicio <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
              <span aria-hidden="true" className="mx-3 text-[#8ba4a0]">
                /
              </span>
              <Link
                to="/inversion/terminal"
                className="inline-flex min-h-11 items-center gap-2 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
              >
                Investor Terminal <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
      <div className="bg-[#08151b] text-[#e7eeeb]">
        <nav
          aria-label="Herramientas de geo-inteligencia"
          className="mx-auto flex max-w-[100rem] flex-wrap items-center gap-x-6 gap-y-1 border-t border-white/15 px-5 py-3 lg:px-12"
        >
          {INTEL.map(({ icon: Icon, label, to }) => (
            <Link
              key={label}
              to={to}
              className="inline-flex min-h-11 items-center gap-2 text-xs hover:text-[#edb68e] focus-visible:outline-2 focus-visible:outline-white sm:text-sm"
            >
              <Icon className="size-4 text-[#edb68e]" aria-hidden="true" />
              {label}
            </Link>
          ))}
          <Link
            to="/visor-3d"
            className="inline-flex min-h-11 items-center gap-2 text-xs hover:text-[#edb68e] focus-visible:outline-2 focus-visible:outline-white sm:text-sm"
          >
            Visor 3D <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
          <Link
            to="/catastro/global"
            className="inline-flex min-h-11 items-center gap-2 text-xs hover:text-[#edb68e] focus-visible:outline-2 focus-visible:outline-white sm:text-sm"
          >
            Catastro internacional <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
          <a
            href="#apps"
            className="ml-auto inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#edb68e] hover:underline focus-visible:outline-2 focus-visible:outline-white"
          >
            Conocer las apps <ChevronDown aria-hidden="true" className="size-4" />
          </a>
        </nav>
        <div className="mx-auto flex max-w-[100rem] flex-wrap gap-x-5 gap-y-1 px-5 pb-4 text-xs text-[#afc0bd] lg:px-12">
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
          <Link
            to="/catastro/precios"
            className="inline-flex min-h-11 items-center hover:underline focus-visible:outline-2 focus-visible:outline-white lg:hidden"
          >
            Planes y herramientas Pro
          </Link>
          <Link
            to="/inversion/terminal"
            className="inline-flex min-h-11 items-center hover:underline focus-visible:outline-2 focus-visible:outline-white lg:hidden"
          >
            Investor Terminal
          </Link>
        </div>
      </div>
    </>
  );
}
