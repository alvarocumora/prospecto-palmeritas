import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  ArrowDown,
  Map,
  Mountain,
  Activity,
  Satellite,
  FileText,
  Box as BoxIcon,
} from "lucide-react";
import { PublicRouteEntry } from "@/components/navigation/PublicRouteEntry";
import { MarketingPage } from "@/features/marketing/MarketingShell";
import { BrandButton, Eyebrow } from "@/components/brand";
import { InvestmentCard } from "@/features/investor/InvestmentCard";
import { RoundProgress } from "@/features/investor/RoundProgress";
import { getPublicRounds } from "@/lib/wallet.functions";
import { getTerminalProject } from "@/features/terminal/terminalProjects";
import { DealFlow } from "@/features/marketing/DealFlow";
import { getPublicListings } from "@/lib/publicListings.functions";
import { RoundComparison } from "@/features/proyectos/RoundComparison";
import { ListingsMap } from "@/features/proyectos/ListingsMap";
import { QueryError } from "@/components/ui/QueryError";
import palmerasImg from "@/assets/project-palmeras.jpg.asset.json";
import colateralImg from "@/assets/colateral/hualane-satelite.jpg";
import satLosVerdes from "@/assets/sat-losverdes.jpg.asset.json";
import satCholqui from "@/assets/sat-cholqui.jpg.asset.json";
import satNahuelbuta from "@/assets/sat-nahuelbuta.jpg.asset.json";

export const Route = createFileRoute("/proyectos")({
  head: () => ({
    meta: [
      { title: "Proyectos — Geocapitals" },
      {
        name: "description",
        content:
          "Proyectos mineros gestionados sobre Geocapitals. Catastro, sondajes, satélite y NI 43-101 en una sola vista.",
      },
      { property: "og:title", content: "Proyectos mineros — Geocapitals" },
      { property: "og:description", content: "Activos reales operando en la plataforma." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <PublicRouteEntry path="/proyectos">
      <ProyectosPage />
    </PublicRouteEntry>
  ),
});

// Las cards aterrizan directo en el TERMINAL del activo (mapa, tesis,
// simulador y data room en una sola pantalla, sin saltos intermedios).
const SHOWCASE: Array<{
  code: string;
  slug: "palmeras" | "losverdes" | "cholqui" | "nahuelbuta";
  name: string;
  region: string;
  commodity: string;
  image: string;
  imageSource?: string;
  coords?: string;
  stage: string;
  stats: string[][];
  bullets: string[];
}> = [
  {
    code: "PALMERAS",
    slug: "palmeras" as const,
    name: "Prospecto Las Palmeras",
    region: "Illapel · Coquimbo",
    commodity: "Au-Ag",
    image: palmerasImg.url,
    stage: "Exploración avanzada",
    stats: [
      ["74", "concesiones"],
      ["12.807", "hectáreas"],
      ["16", "sondajes"],
    ],
    bullets: ["74 concesiones · 12.807 ha", "16 sondajes · 4.426 m", "12 anomalías satelitales"],
  },
  {
    code: "LOSVERDES",
    slug: "losverdes" as const,
    name: "Los Verdes",
    region: "Los Vilos · Choapa · Coquimbo",
    commodity: "Cu-Mo",
    image: satLosVerdes.url,
    imageSource: "Satélite real · Esri World Imagery",
    coords: "32,03° S · 71,11° O",
    stage: "Explotación · 5.000–15.000 t/mes",
    stats: [
      ["17", "pertenencias mapeadas"],
      ["1.963", "ha en paquete"],
      ["637", "ha por confirmar"],
    ],
    bullets: [
      "AOI 3D + satélite multi-índice",
      "Targets generados por IA",
      "Asociación declarada; tenencia multi-titular pendiente de verificación contractual",
    ],
  },
  {
    code: "CHOLQUI",
    slug: "cholqui" as const,
    name: "Proyecto Cholqui",
    region: "Melipilla · R. Metropolitana",
    commodity: "Cu-Au-Ag",
    image: satCholqui.url,
    imageSource: "Satélite real · Esri World Imagery",
    coords: "33,84° S · 71,03° O",
    stage: "Explotación · 5.000–15.000 t/mes",
    stats: [
      ["14", "concesiones"],
      ["7", "ensayes"],
      ["15", "anomalías"],
    ],
    bullets: [
      "Cu-Au-Ag con buenas leyes",
      "~5.000 ha rodeando a Mina Las Minitas en producción",
      "Colinda con pertenencias de Yamana Gold",
    ],
  },
  {
    code: "NHB-REE",
    slug: "nahuelbuta" as const,
    name: "Nahuelbuta REE",
    region: "Arauco · Biobío / Malleco",
    commodity: "REE",
    image: satNahuelbuta.url,
    imageSource: "Satélite real · Esri World Imagery",
    coords: "37,64° S · 73,20° O",
    stage: "Prospección (TRL 1-2)",
    stats: [
      ["34", "paños"],
      ["10.200", "hectáreas"],
      ["US$ 380k", "Fase 1"],
    ],
    bullets: [
      "Arcillas iónicas sobre el Complejo Metamórfico Nahuelbuta",
      "Pedimentos en solicitud ante SERNAGEOMIN",
      "Sin muestras de laboratorio aún: tesis exploratoria",
    ],
  },
];

function ProyectosPage() {
  const fetchRounds = useServerFn(getPublicRounds);
  const rounds = useQuery({
    queryKey: ["public-rounds"],
    queryFn: () => fetchRounds(),
    staleTime: 60_000,
  });
  const fetchListings = useServerFn(getPublicListings);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["public-listings"],
    queryFn: () => fetchListings(),
    staleTime: 60_000,
  });
  const listings = data?.listings ?? [];

  return (
    <MarketingPage
      eyebrow="Proyectos"
      title="Proyectos mineros"
      intro="Compara los proyectos por ubicación, mineral y etapa. Abre el mapa de cada activo para revisar sus capas y antecedentes técnicos."
    >
      <nav
        aria-label="Ir a la ficha de un proyecto"
        className="mb-10 grid grid-cols-2 gap-2 lg:grid-cols-4"
      >
        {SHOWCASE.map((p) => (
          <a
            key={p.slug}
            href={`#${p.slug}`}
            className="group flex min-h-11 items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-3 py-3 text-sm font-medium text-content hover:border-im-cobalt-deep focus-visible:outline-2 focus-visible:outline-im-cobalt-deep"
          >
            <span>{p.name}</span>
            <ArrowDown className="size-4 shrink-0 text-im-cobalt-deep" aria-hidden="true" />
          </a>
        ))}
      </nav>
      {rounds.isError ? (
        <div role="status" className="mb-8 flex flex-wrap items-center gap-3 text-sm">
          No pudimos consultar las condiciones de las rondas.
          <BrandButton variant="outline" onClick={() => void rounds.refetch()}>
            Reintentar comparación
          </BrandButton>
        </div>
      ) : rounds.isLoading ? (
        <p role="status" className="mb-8 text-sm">
          Consultando condiciones de las rondas…
        </p>
      ) : (
        <RoundComparison rounds={rounds.data ?? []} />
      )}
      {[
        {
          key: "explotacion",
          eyebrow: "Rondas mineras · términos referenciales",
          title: "Proyectos en explotación",
          items: SHOWCASE.filter((p) => p.stage.startsWith("Explotación")),
        },
        {
          key: "exploracion",
          eyebrow: "Sin ronda abierta",
          title: "Prospectos en exploración",
          items: SHOWCASE.filter((p) => !p.stage.startsWith("Explotación")),
        },
      ].map((g) => (
        <section key={g.key} className="mb-12">
          <Eyebrow className="mb-2">{g.eyebrow}</Eyebrow>
          <h2 className="font-serif text-2xl text-content mb-5">{g.title}</h2>
          <div
            className="grid grid-cols-1 md:grid-cols-2 gap-6"
            id={g.key === "explotacion" ? "publicar" : undefined}
          >
            {g.items.map((p) => {
              const ficha = getTerminalProject(p.slug)?.ficha;
              const round = rounds.data?.find((r) => r.slug === p.slug);
              return (
                <InvestmentCard
                  key={p.code}
                  id={p.slug}
                  title={p.name}
                  region={ficha?.region ?? p.region}
                  commodity={ficha?.commodity ?? p.commodity}
                  stage={p.stage}
                  image={p.image}
                  imageLabel="Imagen de archivo · procedencia por verificar"
                  slug={p.slug}
                >
                  <p className="font-mono text-[10px] text-content-muted">
                    DECLARADO · antecedentes del titular
                  </p>
                  <dl className="grid grid-cols-3 gap-3 border-t border-hairline pt-3">
                    {p.stats.map(([v, l]) => (
                      <div key={l} className="min-w-0">
                        <dt className="text-[10px] text-content-muted">{l}</dt>
                        <dd className="font-serif text-xl">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <ul className="space-y-1 text-xs text-content-muted">
                    {p.bullets.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                  {p.stage.startsWith("Explotación") &&
                    (round ? (
                      <RoundProgress round={round} compact />
                    ) : rounds.isError ? (
                      <BrandButton variant="outline" onClick={() => void rounds.refetch()}>
                        Reintentar ronda
                      </BrandButton>
                    ) : (
                      <p role="status" className="text-xs text-content-muted">
                        {rounds.isLoading ? "Consultando ronda…" : "Ronda no disponible"}
                      </p>
                    ))}
                  <nav
                    aria-label={`Explorar ${p.name}`}
                    className="grid grid-cols-2 gap-2 border-t border-hairline pt-3"
                  >
                    {(
                      [
                        { tab: "mapa", label: "Mapa 2D", icon: Map },
                        { tab: "satelital", label: "Satélite", icon: Satellite },
                        { tab: "dataroom", label: "Data room", icon: FileText },
                        { tab: "simulador", label: "Simular inversión", icon: Activity },
                      ] as const
                    ).map(({ tab, label, icon: Icon }) => (
                      <Link
                        key={tab}
                        to="/terminal/$slug"
                        params={{ slug: p.slug }}
                        search={{ tab, view: tab === "mapa" ? "2d" : undefined }}
                        className="flex min-h-11 items-center gap-2 rounded-md bg-surface-2 px-2 text-xs font-medium text-content hover:bg-accent-brand-subtle/25 focus-visible:outline-2 focus-visible:outline-im-cobalt-deep sm:text-sm"
                      >
                        <Icon className="size-4 shrink-0 text-im-cobalt-deep" aria-hidden="true" />
                        {label}
                      </Link>
                    ))}
                  </nav>
                  <p className="text-[10px] text-content-muted">
                    Términos referenciales. Inversión ilíquida y riesgo de pérdida. Sin recursos
                    certificados NI 43-101/JORC.
                  </p>
                </InvestmentCard>
              );
            })}
          </div>
        </section>
      ))}

      <Link
        to="/inversion-colateral"
        className="group mt-6 grid md:grid-cols-[280px_1fr_auto] items-center gap-6 rounded-lg border border-hairline bg-surface-3 overflow-hidden hover:border-accent-brand transition"
      >
        <img
          src={colateralImg}
          alt="Valle de Hualañé, imagen satelital"
          className="h-full w-full object-cover aspect-[16/10] md:aspect-auto"
          loading="lazy"
        />
        <div className="p-5 md:p-0">
          <Eyebrow className="mb-1">Inversión con colateral inmobiliario</Eyebrow>
          <div className="font-display text-2xl text-content">
            Hualañé y Licantén · Región del Maule
          </div>
          <p className="text-sm text-content-subtle mt-1 max-w-xl">
            Desde $15 MM CLP, 25% anual en UF, respaldado por parcela con rol SII individual.
          </p>
        </div>
        <span className="mx-5 mb-5 md:mb-0 inline-flex items-center gap-1.5 text-sm text-accent-brand">
          Ver programa <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
        </span>
      </Link>

      {/* Herramientas de inteligencia geológica */}
      <section className="mt-14 grid sm:grid-cols-2 gap-4">
        <Link
          to="/satelital"
          className="group rounded-lg border border-hairline bg-surface-3 p-5 flex items-center gap-4 hover:border-accent-brand transition"
        >
          <span className="grid place-items-center w-11 h-11 rounded-lg bg-accent-brand-subtle text-accent-brand shrink-0">
            <Satellite className="w-5 h-5" strokeWidth={1.75} />
          </span>
          <div className="flex-1">
            <div className="font-display text-[15px] text-content">Monitoreo satelital</div>
            <div className="text-xs text-content-subtle mt-0.5">
              Anomalías multiespectrales e InSAR sobre los proyectos de la cartera
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-content-subtle group-hover:text-accent-brand group-hover:translate-x-0.5 transition" />
        </Link>
        <Link
          to="/visor-3d"
          className="group rounded-lg border border-hairline bg-surface-3 p-5 flex items-center gap-4 hover:border-accent-brand transition"
        >
          <span className="grid place-items-center w-11 h-11 rounded-lg bg-accent-brand-subtle text-accent-brand shrink-0">
            <BoxIcon className="w-5 h-5" strokeWidth={1.75} />
          </span>
          <div className="flex-1">
            <div className="font-display text-[15px] text-content">Visor 3D geocientífico</div>
            <div className="text-xs text-content-subtle mt-0.5">
              Terreno, sondajes y anomalías georreferenciadas en 3D
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-content-subtle group-hover:text-accent-brand group-hover:translate-x-0.5 transition" />
        </Link>
      </section>

      {/* Mapa de proyectos publicados (coordenadas WGS84 reales) */}
      <section className="mt-20">
        <div className="flex items-end justify-between flex-wrap gap-4 mb-6">
          <div>
            <Eyebrow className="mb-2">Mapa de proyectos</Eyebrow>
            <h2 className="brand-display text-2xl md:text-3xl text-content">
              Todos los activos en un solo mapa
            </h2>
            <p className="text-sm text-content-subtle mt-2 max-w-xl">
              Coordenadas reales WGS84 de cada proyecto publicado. Los pines se colorean por estado
              de avance; los destacados llevan un anillo.
            </p>
          </div>
        </div>
        {isError ? (
          <QueryError message="No pudimos cargar los proyectos." onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div className="h-[460px] rounded-lg border border-hairline bg-surface-2 animate-pulse" />
        ) : listings.filter((l) => l.centroid).length === 0 ? (
          <p className="text-sm text-content-subtle italic">
            Aún no hay proyectos georreferenciados publicados.
          </p>
        ) : (
          <ListingsMap listings={listings} />
        )}
      </section>

      <section className="mt-12">
        <h2 className="mb-5 font-serif text-2xl">Explorar oportunidades publicadas</h2>
        <DealFlow />
      </section>
      {/* El deal flow vive en /inversionistas — aquí solo el puente, sin duplicar */}
      <section className="mt-20 rounded-lg border border-hairline bg-accent-brand-subtle p-8 flex flex-wrap items-center justify-between gap-5">
        <div>
          <Eyebrow className="mb-2">¿Buscas invertir?</Eyebrow>
          <h2 className="brand-display text-2xl text-content">
            El flujo completo de inversión está en el portal de inversionistas
          </h2>
          <p className="text-sm text-content-subtle mt-2 max-w-xl">
            Fichas con ticket de entrada y simulador de ROI, deal flow activo, NDA y data room — un
            solo camino, sin vueltas.
          </p>
        </div>
        <BrandButton asChild>
          <Link to="/inversionistas">
            Ir a invertir <ArrowRight className="w-4 h-4" />
          </Link>
        </BrandButton>
      </section>

      <section className="mt-20 rounded-lg bg-surface-inverse text-surface p-8 md:p-12 grid md:grid-cols-[1fr_auto] gap-6 items-center">
        <div>
          <Eyebrow className="mb-2 text-surface/60">Publica tu proyecto</Eyebrow>
          <h2 className="brand-display text-2xl md:text-3xl">
            Eleva tu activo al estándar institucional
          </h2>
          <p className="mt-3 text-surface/70 max-w-xl">
            Crea un perfil profesional, conecta tu catastro, sube tu data room y recibe interés de
            inversionistas calificados. Onboarding asistido por nuestro equipo.
          </p>
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[11px] font-mono uppercase tracking-wider text-surface/60">
            <span className="flex items-center gap-2">
              <Mountain className="w-3.5 h-3.5 text-accent-brand-subtle" /> Catastro
            </span>
            <span className="flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-accent-brand-subtle" /> Geofísica
            </span>
            <span className="flex items-center gap-2">
              <Satellite className="w-3.5 h-3.5 text-accent-brand-subtle" /> Satélite
            </span>
            <span className="flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-accent-brand-subtle" /> NI 43-101
            </span>
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          <BrandButton asChild>
            <Link to="/auth">
              Crear cuenta <ArrowRight className="w-4 h-4" />
            </Link>
          </BrandButton>
          <Link
            to="/contacto"
            className="inline-flex items-center justify-center gap-2 border border-surface/30 text-surface px-5 py-3 rounded-md text-sm hover:bg-surface-3/10"
          >
            Habla con nosotros
          </Link>
        </div>
      </section>
    </MarketingPage>
  );
}
