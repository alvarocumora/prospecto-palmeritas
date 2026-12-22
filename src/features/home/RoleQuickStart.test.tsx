import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MobileBottomNav } from "@/components/ops/MobileBottomNav";
import { RoleQuickStart } from "./RoleQuickStart";
import { WorkspaceActions, workspaceActions } from "./workspaceActions";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const access: Parameters<typeof workspaceActions>[0] = {
  roles: ["catastro", "trade", "capital"],
  ready: true,
  canPath: (to) =>
    to === "/dashboard/projects"
      ? { allowed: false, reason: { kind: "projects" } }
      : { allowed: true },
};

it("espera los permisos y excluye accesos denegados", () => {
  expect(workspaceActions({ ...access, ready: false }, "all")).toEqual([]);
  expect(workspaceActions({ ...access, roles: [] }, "all")).toEqual([]);
  expect(workspaceActions(access, "catastro").map((a) => a.to)).toEqual([
    "/catastro/mapa",
    "/dashboard/ni43101",
  ]);
});

it("no duplica la mesa de operaciones en cuentas con varios roles", () => {
  const actions = workspaceActions({ ...access, roles: ["admin", "trade"] }, "all");
  expect(actions.filter((a) => a.to === "/dashboard/trades")).toHaveLength(1);
});

async function mount(path: string, investor = false) {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: "$",
    component: () => (
      <WorkspaceActions.Provider value={workspaceActions(access, "commodities")}>
        {!investor && <RoleQuickStart name="Ana" />}
        <MobileBottomNav
          variant={investor ? "investor" : "default"}
          onMoreClick={vi.fn()}
          catastroAlerts={12}
        />
      </WorkspaceActions.Provider>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  return within(
    await screen.findByRole("navigation", {
      name: investor ? "Navegación del inversionista" : "Navegación principal",
    }),
  );
}

it("prioriza el módulo elegido tanto en el inicio como en la barra móvil", async () => {
  const nav = await mount("/dashboard/trades");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Hola, Ana.");
  expect(screen.getByRole("link", { name: "Mis operaciones" })).toHaveAttribute(
    "href",
    "/dashboard/trades",
  );
  expect(nav.getByRole("link", { current: "page" })).toHaveTextContent("Mesa");
  expect(nav.getByRole("button", { name: /Más/ })).toHaveTextContent("9+");
  expect(nav.queryByText("Catastro")).toBeNull();
});

it.each([
  ["", "Portafolio"],
  ["?vista=wallet", "Wallet"],
])("distingue la vista del inversionista %s", async (search, label) => {
  const nav = await mount("/dashboard/investments" + search, true);
  expect(nav.getByRole("link", { current: "page" })).toHaveTextContent(label);
  expect(nav.getByRole("link", { name: "Wallet" })).toHaveAttribute(
    "href",
    "/dashboard/investments?vista=wallet",
  );
});

it("prioriza el módulo elegido sobre las tareas transversales de administración", () => {
  const actions = workspaceActions({ ...access, roles: ["admin", "capital"] }, "capital");
  expect(actions.map((a) => a.to)).toEqual([
    "/dashboard/deals",
    "/dashboard/investments",
    "/dashboard/approvals",
  ]);
});
