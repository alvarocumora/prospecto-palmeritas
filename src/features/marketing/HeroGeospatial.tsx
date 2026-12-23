import { ClientOnly, Link } from "@tanstack/react-router";
import { ArrowDown, ArrowRight, Layers, Satellite, BarChart3, ClipboardCheck } from "lucide-react";
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { PUBLIC_INTELLIGENCE_PATHS } from "./landingNavigation";
import featureCatastro from "@/assets/feature-catastro.jpg";

const HeroTerrain3D = lazy(() => import("./HeroTerrain3D"));

const INTEL = [
  {
    icon: Layers,
    label: "Capas geológicas",
    to: PUBLIC_INTELLIGENCE_PATHS.geologicalLayers,
  },
  {
    icon: Satellite,
    label: "Imágenes satelitales",
    to: PUBLIC_INTELLIGENCE_PATHS.satelliteImagery,
  },
  {
    icon: BarChart3,
    label: "Análisis de datos",
    to: PUBLIC_INTELLIGENCE_PATHS.dataAnalysis,
  },
  {
    icon: ClipboardCheck,
    label: "Evaluación de proyectos",
    to: PUBLIC_INTELLIGENCE_PATHS.projectEvaluation,
  },
];

// Failure of a decorative WebGL preview must never take down the public landing.
class TerrainPreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function HeroGeospatial() {
  // The real terrain is progressively enhanced for large displays. Mobile and
  // users who prefer reduced motion keep the deterministic contextual image.
  const [enableDesktopTerrain, setEnableDesktopTerrain] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
    );
    const update = () => setEnableDesktopTerrain(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return (
    <section className="relative overflow-hidden border-b border-[#263444] bg-[#080e17] text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_20%,#24394b_0%,transparent_52%)] opacity-60"
      />
      <div className="relative mx-auto max-w-7xl px-5 pb-8 pt-12 sm:px-8 sm:pt-16 lg:pb-12 lg:pt-20">
        <div className="grid items-center gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
          <div className="min-w-0">
            <p className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.23em] text-[#e0aa82]">
              <span aria-hidden="true" className="h-px w-7 bg-[#e0aa82]" />
              GeoCapitals · Inteligencia minera
            </p>
            <h1 className="mt-5 max-w-2xl font-serif text-[clamp(2.65rem,5.9vw,5.2rem)] leading-[0.99] tracking-tight">
              De la geología
              <span className="block text-[#edb68e]">a la oportunidad.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Catastro, imágenes satelitales y análisis de terreno. Explora la evidencia de un
              proyecto minero, desde el mapa hasta la decisión de inversión.
            </p>
            <div className="mt-8 flex flex-col gap-3 min-[400px]:flex-row min-[400px]:flex-wrap">
              <Link
                to="/catastro/mapa"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-sm bg-[#e4a77c] px-5 py-3 text-sm font-semibold text-[#080e17] transition-colors hover:bg-[#f8c9a9] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white motion-reduce:transition-none"
              >
                Explorar catastro en vivo{" "}
                <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
              </Link>
              <a
                href="#apps"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-sm border border-slate-500 px-5 py-3 text-sm font-medium hover:border-[#e4a77c] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              >
                Conocer las apps <ArrowDown aria-hidden="true" className="h-4 w-4" />
              </a>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-700 pt-4 text-sm text-slate-200">
              <a
                href="#invertir"
                className="inline-flex min-h-11 items-center gap-2 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4"
              >
                Ver proyectos en explotación{" "}
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </a>
              <Link
                to="/proyectos"
                className="inline-flex min-h-11 items-center underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4"
              >
                Catálogo de proyectos
              </Link>
              <Link
                to="/inversion-colateral"
                className="inline-flex min-h-11 items-center text-slate-300 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4"
              >
                Alternativa con parcela en garantía
              </Link>
            </div>
          </div>

          <figure className="min-w-0 rounded-sm border border-[#425264] bg-[#101c29] shadow-[0_18px_70px_rgba(0,0,0,0.28)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#425264] px-4 py-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-300">
              <span>
                <span aria-hidden="true" className="mr-2 text-[#e4a77c]">
                  ◎
                </span>
                Exploración geoespacial
              </span>
              <span className="text-[#edb68e]">Relieve de referencia</span>
            </div>
            <div className="relative h-60 overflow-hidden bg-[#162435] sm:h-80 lg:h-[27rem]">
              <img
                src={featureCatastro}
                alt=""
                aria-hidden="true"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover opacity-60 saturate-75"
              />
              {/* The label persists when 3D cannot load: the background is context,
                  never presented as a georeferenced mineral or geological layer. */}
              <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-sm bg-[#080e17]/95 px-2.5 py-1.5 font-mono text-[10px] leading-relaxed text-slate-100">
                Imagen de contexto · no analítica
              </span>
              {enableDesktopTerrain && (
                <ClientOnly fallback={null}>
                  <TerrainPreviewBoundary>
                    <Suspense fallback={null}>
                      <HeroTerrain3D />
                    </Suspense>
                  </TerrainPreviewBoundary>
                </ClientOnly>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-3 h-5 w-5 border-r border-t border-[#e4a77c]"
              />
            </div>
            <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[#425264] px-4 py-3">
              <span className="max-w-[18rem] text-xs leading-relaxed text-slate-300">
                Consulta las fuentes, el catastro y las capas disponibles por proyecto.
              </span>
              <Link
                to="/visor-3d"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#edb68e] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4"
              >
                Abrir visor 3D <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </figcaption>
          </figure>
        </div>

        <nav
          aria-label="Herramientas de geo-inteligencia"
          className="mt-10 grid grid-cols-2 gap-px border border-[#425264] bg-[#425264] lg:grid-cols-4"
        >
          {INTEL.map(({ icon: Icon, label, to }) => (
            <Link
              key={label}
              to={to}
              className="group flex min-h-16 min-w-0 items-center gap-2 bg-[#101c29] px-3 py-3 text-xs leading-snug text-slate-100 transition-colors hover:bg-[#1e3144] focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white motion-reduce:transition-none sm:gap-3 sm:px-5 sm:text-sm"
            >
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-[#edb68e]" />
              <span className="min-w-0 flex-1">{label}</span>
              <ArrowRight
                aria-hidden="true"
                className="hidden h-4 w-4 shrink-0 text-slate-300 sm:block"
              />
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}
