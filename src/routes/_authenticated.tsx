import { createFileRoute, Outlet, Link, useLocation, useNavigate } from "@tanstack/react-router";
import { WorkspaceActions, workspaceActions } from "@/features/home/workspaceActions";
import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useProjects } from "@/hooks/useProjects";
import { MobileDrawer } from "@/components/ops/MobileDrawer";

import { useUnreadCatastroAlerts } from "@/hooks/useUnreadCatastroAlerts";
import { useMyModules, useSelectedModule } from "@/hooks/useMyModules";
import { useWorkspaceAccess } from "@/hooks/useWorkspaceAccess";
import { ModuleAccessGate } from "@/components/access/ModuleAccessGate";
import { ROLE_LABEL } from "@/lib/access/workspaceAccess";
import { CommandRail, type RailItem } from "@/components/ops/CommandRail";
import { ModuleSwitcher } from "@/components/ops/ModuleSwitcher";
import { TopBar } from "@/components/ops/TopBar";
import { StatusBar } from "@/components/ops/StatusBar";
import { MobileBottomNav } from "@/components/ops/MobileBottomNav";
import { moduleForRoute } from "@/lib/modules";
import { WORKSPACE_NAV } from "@/lib/workspace";
import { WorkspaceTabs } from "@/components/ops/WorkspaceTabs";
import { privateProjectSearch, workspaceProjectId } from "@/lib/projects/navigation";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated")({
  validateSearch: privateProjectSearch,
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { user, profile, loading, signOut } = useAuth();
  const { active, projects, setActiveId, loading: projectsLoading } = useProjects();
  const access = useWorkspaceAccess();
  const { total: catastroAlerts } = useUnreadCatastroAlerts(active?.id ?? null);
  const { data: myModules } = useMyModules();
  const [selectedModule, setSelectedModule] = useSelectedModule(myModules?.modules);
  const locale: "es" | "en" =
    (profile as { language?: string } | null)?.language === "en" ? "en" : "es";
  const navigate = useNavigate();
  const location = useLocation();
  const { project } = Route.useSearch();
  const requestedProject = workspaceProjectId(location.pathname, project);
  const requestedMember = projects.find((item) => item.id === requestedProject);
  const [mounted, setMounted] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted || loading || user || location.pathname === "/auth") return;
    void navigate({ to: "/auth", search: { next: location.href }, replace: true });
  }, [mounted, loading, user, navigate, location.href, location.pathname]);

  useEffect(() => {
    if (!projectsLoading && requestedMember && active?.id !== requestedProject) {
      setActiveId(requestedMember.id);
    }
  }, [active?.id, projectsLoading, requestedMember, requestedProject, setActiveId]);

  // El INICIO ya no exige proyecto: es el Centro de Negocios (cross-proyecto)
  // y maneja su propio empty state. Los inversionistas sin proyectos aterrizan
  // ahí directamente; no se les empuja a /dashboard/projects.

  // Close drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  // Gate de ruta (control de acceso maestro): si el usuario navegó a una
  // pantalla que su rol/plan no permite, lo devolvemos al Inicio con aviso.
  // (Debe ir antes de cualquier return temprano.)
  useEffect(() => {
    if (!access.ready) return;
    const decision = access.canPath(location.pathname);
    if (decision.allowed) return;
    if (decision.reason.kind === "plan") {
      navigate({ to: "/dashboard", search: { locked: decision.reason.module } as never });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, access.ready]);

  if (!mounted || loading) return null;
  if (!user) return null;

  // Navegación deals-first: el negocio (venta de proyectos, inversión y
  // materias primas) va primero para TODOS los roles; la operación y las
  // herramientas técnicas de exploración quedan detrás, gateadas por rol.
  const items: RailItem[] = WORKSPACE_NAV.filter((e) => access.canEntry(e).allowed).map((e) => {
    const Icon = e.icon;
    return {
      to: e.to,
      label: e.label,
      group: e.group,
      exact: e.exact,
      icon: <Icon className="w-3.5 h-3.5" />,
      badge: e.badgeKey === "catastroAlerts" ? catastroAlerts : undefined,
    } as RailItem;
  });

  // Filtro por espacio de trabajo seleccionado en el ModuleSwitcher.
  const allowedItems = items.filter((it) => {
    const mod = moduleForRoute(it.to);
    if (mod === "core") return true;
    if (selectedModule !== "all" && mod !== selectedModule) return false;
    return true;
  });

  const moduleSwitcher =
    myModules && myModules.modules.length > 0 ? (
      <ModuleSwitcher
        modules={myModules.modules}
        selected={selectedModule}
        onSelect={setSelectedModule}
        locale={locale}
      />
    ) : null;
  return (
    <WorkspaceActions.Provider value={workspaceActions(access, selectedModule)}>
      <div data-theme="im-light" className="min-h-[100dvh] bg-surface text-content">
        <TopBar onMenuClick={() => setDrawerOpen(true)} />
        <CommandRail items={allowedItems} brand={null} topSlot={moduleSwitcher} />

        {/* Mobile drawer */}
        <MobileDrawer
          moduleSwitcher={moduleSwitcher}
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          items={allowedItems}
          userName={profile?.display_name ?? user.email ?? ""}
          roleLabel={access.role ? ROLE_LABEL[access.role] : null}
          onSignOut={async () => {
            await signOut();
            navigate({ to: "/" });
          }}
        />

        <main
          className={cn(
            "relative pt-9 pb-20 md:pb-8 md:pl-14 md:peer-data-[pinned=true]:pl-60 min-h-[100dvh]",
          )}
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 4.5rem)" }}
        >
          {/* La shell permanece montada al cambiar de módulo. */}
          <WorkspaceTabs pathname={location.pathname} filterTab={access.canTab} />
          <div>
            <ModuleAccessGate pathname={location.pathname}>
              {requestedProject && (projectsLoading || active?.id !== requestedProject) ? (
                <div className="p-6 text-sm">
                  {projectsLoading || requestedMember ? (
                    "Activando proyecto…"
                  ) : (
                    <>
                      <p>Este proyecto no está disponible en tu workspace.</p>
                      <Link to="/dashboard/projects" search={{ project: undefined }}>
                        Volver a proyectos
                      </Link>
                    </>
                  )}
                </div>
              ) : (
                <Outlet />
              )}
            </ModuleAccessGate>
          </div>
        </main>

        <StatusBar />
        <MobileBottomNav
          onMoreClick={() => setDrawerOpen(true)}
          catastroAlerts={catastroAlerts}
          variant={profile?.account_type === "investor" ? "investor" : "default"}
        />
      </div>
    </WorkspaceActions.Provider>
  );
}
