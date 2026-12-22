import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getTerminalProject, type TerminalTabKey } from "./terminalProjects";
import { ProjectHeader } from "./ProjectHeader";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function mount(tab: TerminalTabKey) {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const root = createRootRoute();
  const project = getTerminalProject("cholqui")!;
  const page = createRoute({
    getParentRoute: () => root,
    path: "/terminal/$slug",
    component: () => <ProjectHeader project={project} tab={tab} view="3d" amount={20000} />,
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: [`/terminal/cholqui?tab=${tab}&view=3d`] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  const nav = within(await screen.findByRole("navigation", { name: "Secciones del proyecto" }));
  return { router, nav };
}

it("enlaza la tarjeta del catálogo y mantiene vista e importe entre secciones del mismo proyecto", async () => {
  const { nav } = await mount("mapa");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Cholqui");
  expect(screen.getByRole("link", { name: "Proyectos" })).toHaveAttribute(
    "href",
    "/proyectos#cholqui",
  );
  expect(nav.getByRole("link", { current: "page" })).toHaveAccessibleName("Geología y evidencias");
  const url = new URL(
    (nav.getByRole("link", { name: "Análisis satelital" }) as HTMLAnchorElement).href,
  );
  expect(url.pathname).toBe("/terminal/cholqui");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    tab: "satelital",
    view: "3d",
    amount: "20000",
    currency: "USD",
    instrument: "equity",
  });
});

it.each([
  ["explotacion", "mapa"],
  ["satelital", "satelital"],
] as const)(
  "cambia de proyecto desde %s sin trasladar una simulación",
  async (tab, destination) => {
    const { router } = await mount(tab);
    fireEvent.change(screen.getByRole("combobox", { name: "Seleccionar proyecto" }), {
      target: { value: "losverdes" },
    });
    await waitFor(() => expect(router.state.location.pathname).toBe("/terminal/losverdes"));
    expect(router.state.location.search).toEqual({ tab: destination, view: "3d" });
  },
);
