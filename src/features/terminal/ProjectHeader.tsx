import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronDown,
  ChartNoAxesCombined,
  Files,
  Map,
  MapPin,
  Pickaxe,
  Satellite,
} from "lucide-react";
import { fmtUsd0 } from "@/lib/investor/fichas";
import { equitySearch } from "@/lib/investor/investmentIntent";
import type { ProjectView } from "@/lib/projects/navigation";
import {
  listTerminalProjects,
  terminalTabForProject,
  terminalTabsForProject,
  type TerminalProject,
  type TerminalTabKey,
} from "./terminalProjects";

const icons = {
  mapa: Map,
  explotacion: Pickaxe,
  simulador: ChartNoAxesCombined,
  satelital: Satellite,
  dataroom: Files,
};

export function ProjectHeader({
  project,
  tab,
  view,
  amount,
}: {
  project: TerminalProject;
  tab: TerminalTabKey;
  view: ProjectView;
  amount?: number;
}) {
  const navigate = useNavigate();
  const projects = listTerminalProjects();
  const { slug, ficha } = project;
  return (
    <>
      <header className="bg-surface-inverse text-white">
        <div className="mx-auto max-w-[1320px] px-3 md:px-6">
          <div className="flex items-center justify-between gap-1 border-b border-white/15">
            <nav
              aria-label="Volver a la plataforma"
              className="flex items-center gap-2 text-xs text-white/85 sm:gap-4 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a:hover]:underline [&_a:focus-visible]:outline-2"
            >
              <Link to="/">Inicio</Link>
              <span aria-hidden="true">/</span>
              <Link to="/proyectos" hash={slug}>
                Proyectos
              </Link>
              <span aria-hidden="true">/</span>
              <Link to="/terminal" activeOptions={{ exact: true }}>
                GeoTerminal
              </Link>
            </nav>
            <label className="relative flex items-center gap-1 min-h-11 text-xs font-medium rounded px-1 hover:bg-white/10 focus-within:outline-2 focus-within:outline-white">
              Cambiar<span className="hidden sm:inline">proyecto</span>
              <ChevronDown aria-hidden="true" className="size-4" />
              <select
                aria-label="Seleccionar proyecto"
                className="absolute inset-0 w-full cursor-pointer opacity-0 text-content"
                value={slug}
                onChange={(event) => {
                  const target = projects.find((p) => p.slug === event.target.value);
                  if (!target || target.slug === slug) return;
                  void navigate({
                    to: "/terminal/$slug",
                    params: { slug: target.slug },
                    search: { tab: terminalTabForProject(tab, target.slug), view },
                  });
                }}
              >
                {projects.map((p) => (
                  <option value={p.slug} key={p.slug}>
                    {p.name} · {p.ficha.commodity}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-3 md:py-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="font-serif text-2xl leading-tight md:text-4xl">{ficha.name}</h1>
                <span className="rounded border border-white/25 px-2 py-1 font-mono text-xs text-im-gold">
                  {ficha.commodity}
                </span>
              </div>
              <p className="mt-1 flex items-start gap-1.5 text-xs text-white/80 md:text-sm">
                <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {ficha.region}, {ficha.country}
              </p>
            </div>
            <div className="hidden lg:block text-right">
              <p className="font-mono text-xs text-im-gold">{ficha.code}</p>
              <p className="mt-1 text-sm text-white/80">Ticket {fmtUsd0(ficha.minTicketUsd)}</p>
            </div>
          </div>
        </div>
      </header>
      <nav
        aria-label="Secciones del proyecto"
        className="sticky top-0 z-30 bg-surface-inverse text-white shadow-sm"
      >
        <div className="mx-auto flex max-w-[1320px] sm:px-3 md:px-6">
          {terminalTabsForProject(slug).map((t) => {
            const Icon = icons[t.key];
            return (
              <Link
                key={t.key}
                to="/terminal/$slug"
                params={{ slug }}
                search={{
                  ...(amount ? equitySearch(amount) : {}),
                  tab: t.key,
                  view: t.key === "explotacion" && tab !== t.key ? "3d" : view,
                }}
                aria-label={t.label}
                aria-current={t.key === tab ? "page" : undefined}
                className="flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 border-b-2 border-transparent py-1 text-[11px] font-medium text-white/80 hover:bg-white/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white aria-[current=page]:border-im-gold aria-[current=page]:bg-white/10 aria-[current=page]:text-white sm:flex-row sm:gap-2 sm:text-sm"
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline">{t.label}</span>
                <span className="xl:hidden">{t.short}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
