import { equitySearch } from "@/lib/investor/investmentIntent";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getTilamaReport } from "@/lib/tilama.functions";
import { FileText, Landmark, Loader2, ArrowDown, ArrowUp, ShieldCheck } from "lucide-react";
import { Eyebrow } from "@/components/brand";
import { UnifiedProjectScene } from "@/components/geo/UnifiedProjectScene";
import { ProjectDocsMenu } from "@/components/documents/ProjectDocsMenu";
import { fmtUsd0 } from "@/lib/investor/fichas";
import type { ProjectView } from "@/lib/projects/navigation";
import { ProjectOpportunities } from "./ProjectOpportunities";
const TilamaGeochemPanel = lazy(() =>
  import("@/features/losverdes/TilamaGeochemPanel").then((m) => ({
    default: m.TilamaGeochemPanel,
  })),
);
import { TicketPanel } from "./TicketPanel";
import { spvCodeForSlug } from "@/lib/investor/rounds";
const TerminalSatellitePanel = lazy(() =>
  import("./TerminalSatellitePanel").then((m) => ({ default: m.TerminalSatellitePanel })),
);
const TerminalSimulator = lazy(() =>
  import("./TerminalSimulator").then((m) => ({ default: m.TerminalSimulator })),
);

import type { TerminalProject, TerminalTabKey } from "./terminalProjects";
import { ProjectHeader } from "./ProjectHeader";

// Visores y paneles pesados: se cargan sólo cuando su pestaña está activa.
const CholquiTargetsSummary = lazy(() =>
  import("@/features/franco/components/CholquiTargetsSummary").then((m) => ({
    default: m.CholquiTargetsSummary,
  })),
);
const CholquiFieldProgramPanel = lazy(() =>
  import("@/features/franco/components/CholquiFieldProgramPanel").then((m) => ({
    default: m.CholquiFieldProgramPanel,
  })),
);

const CholquiEvidencePanel = lazy(() =>
  import("@/features/franco/components/CholquiEvidencePanel").then((m) => ({
    default: m.CholquiEvidencePanel,
  })),
);
const LosVerdesTenureSummaryPanel = lazy(() =>
  import("@/features/losverdes/LosVerdesTenureSummaryPanel").then((m) => ({
    default: m.LosVerdesTenureSummaryPanel,
  })),
);
const CholquiScenariosPanel = lazy(() =>
  import("@/features/franco/components/CholquiScenariosPanel").then((m) => ({
    default: m.CholquiScenariosPanel,
  })),
);
const CholquiMinePlanPanel = lazy(() =>
  import("@/features/franco/components/CholquiMinePlanPanel").then((m) => ({
    default: m.CholquiMinePlanPanel,
  })),
);
const TilamaEnamiPanel = lazy(() =>
  import("@/features/losverdes/TilamaEnamiPanel").then((m) => ({
    default: m.TilamaEnamiPanel,
  })),
);
const CholquiRoundPanel = lazy(() =>
  import("@/features/franco/components/CholquiRoundPanel").then((m) => ({
    default: m.CholquiRoundPanel,
  })),
);
const NahuelbutaSatellitePanel = lazy(() =>
  import("@/features/nahuelbuta/NahuelbutaPanels").then((m) => ({
    default: m.NahuelbutaSatellitePanel,
  })),
);
const NahuelbutaTenurePanel = lazy(() =>
  import("@/features/nahuelbuta/NahuelbutaPanels").then((m) => ({
    default: m.NahuelbutaTenurePanel,
  })),
);
const NahuelbutaThesisPanel = lazy(() =>
  import("@/features/nahuelbuta/NahuelbutaPanels").then((m) => ({
    default: m.NahuelbutaThesisPanel,
  })),
);

function Loading({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-hairline bg-surface py-20 grid place-items-center gap-3"
    >
      <Loader2 className="w-5 h-5 animate-spin text-accent-brand" />
      <span className="text-xs font-mono uppercase tracking-wider text-content-subtle">
        {label}
      </span>
    </div>
  );
}

export function ProjectTerminalShell({
  project,
  tab,
  view = "2d",
  amount,
}: {
  project: TerminalProject;
  tab: TerminalTabKey;
  view?: ProjectView;
  amount?: number;
}) {
  const { ficha } = project;
  const navigate = useNavigate();
  const showScene = tab === "mapa" || tab === "explotacion";
  const [mapVisited, setMapVisited] = useState(showScene);
  const simulationSearch = amount ? equitySearch(amount) : {};
  useEffect(() => {
    if (showScene) setMapVisited(true);
  }, [showScene]);
  const setView = (nextView: ProjectView) => {
    void navigate({
      to: "/terminal/$slug",
      params: { slug: project.slug },
      search: { ...simulationSearch, tab, view: nextView },
      replace: true,
    });
  };

  return (
    <div data-theme="im-light" className="min-h-screen bg-surface text-content">
      <ProjectHeader project={project} tab={tab} view={view} amount={amount} />
      <main id="visor" className="scroll-mt-12 pb-6">
        <div className="border-b border-hairline bg-surface">
          <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-x-4 px-3 md:px-6">
            <p className="py-2 text-xs text-content-muted sm:text-sm">{ficha.stage}</p>
            {tab === "mapa" && (
              <a
                href="#antecedentes"
                className="inline-flex min-h-11 items-center gap-1.5 font-medium text-sm text-im-cobalt-deep hover:underline focus-visible:outline-2"
              >
                Ver antecedentes <ArrowDown className="size-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
        {(mapVisited || showScene) && (
          <div className="isolate" hidden={!showScene}>
            <UnifiedProjectScene slug={project.slug} view={view} onViewChange={setView} />
          </div>
        )}
        <div className="max-w-[1320px] mx-auto px-4 md:px-6 pt-5 space-y-6">
          {tab === "mapa" && (
            <section
              id="antecedentes"
              aria-labelledby="evidence-heading"
              tabIndex={-1}
              className="scroll-mt-16 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 border-b border-hairline pb-2">
                <h2 id="evidence-heading" className="font-serif text-2xl md:text-3xl">
                  Antecedentes de {ficha.name}
                </h2>
                <a
                  href="#visor"
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-im-cobalt-deep hover:underline focus-visible:outline-2"
                >
                  Volver al mapa <ArrowUp className="size-4" aria-hidden="true" />
                </a>
              </div>
              <GeologyEvidence project={project} />
            </section>
          )}
          {tab === "explotacion" && (
            <Suspense fallback={<Loading label="Cargando plan minero" />}>
              <CholquiMinePlanPanel />
            </Suspense>
          )}
          {tab === "satelital" && (
            <Suspense fallback={<Loading label="Cargando análisis satelital" />}>
              <TerminalSatellitePanel project={project} />
            </Suspense>
          )}
          {tab === "simulador" && <SimuladorTab project={project} amount={amount} />}
          {tab === "dataroom" && <DataRoomTab project={project} />}

          <footer className="text-[11px] text-content-subtle pb-10">
            {ficha.name} ({ficha.code}) · Operado por Geocapitals. Documento informativo: no
            constituye oferta pública de valores. Sin recursos ni reservas certificadas bajo
            estándar reconocido.
          </footer>
        </div>
      </main>
    </div>
  );
}

function GeologyEvidence({ project }: { project: TerminalProject }) {
  if (project.slug === "palmeras")
    return (
      <div className="rounded-lg border border-hairline p-5">
        <Eyebrow>Datos declarados por el titular</Eyebrow>
        <p className="mt-3">{project.ficha.stageDetail}</p>
      </div>
    );
  return (
    <>
      {project.slug === "cholqui" && (
        <Suspense fallback={<Loading label="Cargando programa" />}>
          <div className="mt-6 space-y-6">
            <ProjectDocsMenu
              label="Exportar mapas e informe"
              build={async () => (await import("@/lib/pdf/adapters/cholqui")).buildCholquiDoc()}
            />
            <CholquiTargetsSummary />
            <CholquiEvidencePanel />
            <CholquiFieldProgramPanel />
          </div>
        </Suspense>
      )}
      {project.slug === "nahuelbuta" && (
        <Suspense fallback={<Loading label="Cargando antecedentes" />}>
          <div className="mt-6 space-y-6">
            <NahuelbutaSatellitePanel />
            <NahuelbutaTenurePanel />
          </div>
        </Suspense>
      )}
      {project.slug === "losverdes" && (
        <Suspense fallback={<Loading label="Cargando tenencia y evidencia" />}>
          <div className="mt-6">
            <LosVerdesTenureSummaryPanel />
          </div>
          <div className="mt-6">
            <TilamaGeochemPanel />
          </div>
        </Suspense>
      )}
    </>
  );
}

function EconomicThesis({ project }: { project: TerminalProject }) {
  const { ficha } = project;
  return (
    <>
      <div className="grid lg:grid-cols-[1.1fr_1fr] gap-6 items-start">
        <section className="rounded-2xl border border-hairline bg-white p-6">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="w-4 h-4 text-accent-brand" />
            <Eyebrow>Estado del proyecto</Eyebrow>
          </div>
          <span className="inline-block rounded-full bg-accent-brand-subtle text-accent-brand text-[11px] font-mono uppercase tracking-wider px-3 py-1">
            {ficha.stage}
          </span>
          <p className="mt-3 text-sm text-content leading-relaxed">{ficha.stageDetail}</p>
          <ul className="mt-4 space-y-2 text-[13px] text-content">
            {ficha.highlights.map((h) => (
              <li key={h} className="flex items-start gap-2">
                <span className="mt-1.5 w-1 h-1 rounded-full bg-accent-brand shrink-0" /> {h}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-hairline bg-white p-6">
          <div className="flex items-center gap-2 mb-4">
            <Landmark className="w-4 h-4 text-accent-brand" />
            <Eyebrow>Valorización y términos</Eyebrow>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Term label="Valorización referencial">
              {fmtUsd0(ficha.valuationUsd.low)} – {fmtUsd0(ficha.valuationUsd.high)}
              <span className="block text-[11px] text-content-subtle mt-0.5">
                {ficha.valuationUsd.method}
              </span>
            </Term>
            <Term label="Ronda en levantamiento">{fmtUsd0(ficha.roundSizeUsd)}</Term>
            <Term label="Ticket mínimo">{fmtUsd0(ficha.minTicketUsd)}</Term>
            <Term label="Instrumento">{ficha.instrument}</Term>
            <Term label="Equity ofrecido (ronda completa)">{ficha.equityOfferedPct}%</Term>
            <Term label="Horizonte">{ficha.horizonYears} años</Term>
          </dl>
          <p className="mt-4 text-[11px] leading-relaxed text-content-subtle border-t border-hairline pt-3">
            Términos referenciales definidos por el equipo — no constituyen oferta pública y están
            sujetos a due diligence, NDA y acuerdo definitivo.
          </p>
        </section>
      </div>

      {project.slug === "nahuelbuta" && (
        <Suspense fallback={<Loading label="Cargando tesis" />}>
          <div className="mt-6">
            <NahuelbutaThesisPanel />
          </div>
        </Suspense>
      )}
    </>
  );
}

function SimuladorTab({ project, amount }: { project: TerminalProject; amount?: number }) {
  return (
    <>
      <EconomicThesis project={project} />
      <Suspense fallback={<Loading label="Cargando simulador" />}>
        <TerminalSimulator
          key={amount}
          ficha={project.ficha}
          initialAmount={amount}
          projectId={project.projectId}
        />
      </Suspense>
      {spvCodeForSlug(project.slug) && (
        <TicketPanel spvCode={spvCodeForSlug(project.slug)!} projectName={project.name} />
      )}
      {project.slug === "cholqui" && (
        <Suspense fallback={<Loading label="Cargando escenarios" />}>
          <div className="mt-6 space-y-6">
            <CholquiScenariosPanel />
          </div>
        </Suspense>
      )}
      {project.slug === "losverdes" && (
        <Suspense fallback={<Loading label="Cargando escenario ENAMI" />}>
          <div className="mt-6">
            <TilamaEnamiPanel />
          </div>
        </Suspense>
      )}
    </>
  );
}

function DataRoomTab({ project }: { project: TerminalProject }) {
  const { ficha } = project;
  return (
    <>
      <ProjectOpportunities projectId={project.projectId} />
      <section className="rounded-2xl border border-hairline bg-white p-6">
        <div className="flex items-center gap-2 mb-4">
          <FileText className="w-4 h-4 text-accent-brand" />
          <Eyebrow>Documentos públicos del activo</Eyebrow>
        </div>
        <p className="text-sm text-content-subtle max-w-2xl">
          Descarga el expediente con la marca de Geocapitals: presentación para comité, resumen de
          una página y brief técnico con trazabilidad de fuentes.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          {project.slug === "cholqui" && (
            <ProjectDocsMenu
              build={async () => (await import("@/lib/pdf/adapters/cholqui")).buildCholquiDoc()}
            />
          )}
          {project.slug === "losverdes" && <LosVerdesDocsMenu />}
          {project.slug === "nahuelbuta" && (
            <ProjectDocsMenu
              build={async () =>
                (await import("@/lib/pdf/adapters/nahuelbuta")).buildNahuelbutaDoc()
              }
            />
          )}
          <Link
            to="/contacto"
            className="inline-flex items-center justify-center gap-2 rounded-md border border-accent-brand px-5 py-2.5 text-sm text-accent-brand hover:bg-accent-brand-subtle"
          >
            Solicitar acceso al data room
          </Link>
          {ficha.reportTo && (
            <Link
              to={ficha.reportTo}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-hairline px-5 py-2.5 text-sm text-content hover:border-accent-brand"
            >
              Informe pre-NI 43-101
            </Link>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-hairline bg-white p-6">
        <Eyebrow>Hitos y uso de fondos</Eyebrow>
        <div className="mt-4 grid md:grid-cols-2 gap-8">
          <div className="space-y-2.5">
            {ficha.useOfFunds.map((u) => (
              <div key={u.label}>
                <div className="flex justify-between text-xs text-content-subtle">
                  <span>{u.label}</span>
                  <span className="font-mono">{u.pct}%</span>
                </div>
                <div className="h-1.5 mt-1 bg-accent-brand-subtle rounded-sm overflow-hidden">
                  <div className="h-full bg-accent-brand" style={{ width: `${u.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
          <ol className="space-y-3">
            {ficha.milestones.map((m) => (
              <li key={m.when} className="flex gap-3 text-sm">
                <span className="font-mono text-[11px] uppercase tracking-wider text-accent-brand w-20 shrink-0 pt-0.5">
                  {m.when}
                </span>
                <span className="text-content">{m.what}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {project.slug === "cholqui" && (
        <Suspense fallback={<Loading label="Cargando estructura" />}>
          <CholquiRoundPanel />
        </Suspense>
      )}
    </>
  );
}

function Term({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-mono uppercase tracking-wider text-content-subtle">
        {label}
      </dt>
      <dd className="mt-0.5 font-medium text-content">{children}</dd>
    </div>
  );
}

/** Documentos de marca de Los Verdes: requieren el reporte del proyecto. */
function LosVerdesDocsMenu() {
  const fetchReport = useServerFn(getTilamaReport);
  const { data } = useQuery({
    queryKey: ["tilama-report"],
    queryFn: () => fetchReport(),
    staleTime: 5 * 60 * 1000,
  });
  return (
    <ProjectDocsMenu
      disabled={!data}
      build={async () =>
        data ? (await import("@/lib/pdf/adapters/losVerdes")).buildLosVerdesDoc(data) : null
      }
    />
  );
}
