import { Link, useLocation } from "@tanstack/react-router";
import { SentinelProcessingPanel } from "@/components/satellite/SentinelProcessingPanel";
import { RealMineralSceneCatalog } from "@/components/satellite/RealMineralSceneCatalog";
import { useAuth } from "@/hooks/useAuth";
import { useProjects } from "@/hooks/useProjects";
import type { TerminalProject } from "./terminalProjects";

export function TerminalSatellitePanel({ project }: { project: TerminalProject }) {
  const next = useLocation({ select: (location) => location.href });
  const { user, loading: authLoading } = useAuth();
  const { projects, loading, error, refresh } = useProjects();
  // Resolve this terminal's UUID, never the workspace's unrelated active project.
  const matches = projects.filter((item) =>
    project.projectId ? item.id === project.projectId : item.code === project.code,
  );
  const memberProject = matches.length === 1 ? matches[0] : null;
  const lat = memberProject?.center_lat;
  const lng = memberProject?.center_lng;
  const halfKm = 4;
  const defaultBbox: [number, number, number, number] | null =
    lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)
      ? [
          lng - halfKm / (111 * Math.cos((lat * Math.PI) / 180)),
          lat - halfKm / 111,
          lng + halfKm / (111 * Math.cos((lat * Math.PI) / 180)),
          lat + halfKm / 111,
        ]
      : null;

  return (
    <section className="space-y-4 text-content" aria-label="Análisis satelital del proyecto">
      <header className="rounded-xl border border-hairline bg-surface-2 p-5 space-y-2">
        <h2 className="font-serif text-2xl">Análisis satelital · {project.name}</h2>
        <p className="text-sm text-content-subtle">
          Explora escenas científicas reales ASTER, EMIT y Sentinel-2 para el proyecto; revisa su
          cobertura, fecha y productos antes de iniciar análisis.
        </p>
        <p className="text-xs text-content-subtle">
          Los índices son resultados modelados a partir de observaciones satelitales; no acreditan
          minerales medidos. El área inicial es editable y no representa la tenencia del proyecto.
        </p>
      </header>
      {authLoading || (user && loading) ? (
        <p role="status">Comprobando acceso al proyecto…</p>
      ) : !user ? (
        <div className="rounded-xl border border-hairline bg-surface p-5 space-y-3">
          <p>Inicia sesión con una cuenta miembro de {project.name} para procesar escenas.</p>
          <Link
            to="/auth"
            search={{ next }}
            className="inline-flex min-h-11 items-center rounded-md bg-im-cobalt-deep px-4 text-sm font-medium text-white hover:bg-content"
          >
            Iniciar sesión
          </Link>
        </div>
      ) : error ? (
        <div role="alert" className="space-y-3">
          <p>No se pudo comprobar el acceso al proyecto: {error}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="text-accent-brand underline"
          >
            Reintentar
          </button>
        </div>
      ) : !memberProject ? (
        <p role="alert">
          Tu cuenta no tiene un proyecto miembro vinculado a {project.name}. Solicita acceso al
          equipo del proyecto.
        </p>
      ) : (
        <div className="space-y-6">
          <RealMineralSceneCatalog
            key={`nasa-${memberProject.id}`}
            projectId={memberProject.id}
            defaultBbox={defaultBbox}
          />
          <SentinelProcessingPanel
            key={`sentinel-${memberProject.id}`}
            projectId={memberProject.id}
            slug={project.slug}
            defaultBbox={defaultBbox}
          />
        </div>
      )}
    </section>
  );
}
