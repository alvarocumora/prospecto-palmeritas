import { MapConcession } from "./MapConcession";
import { it, expect, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { Route } from "@/routes/catastro.mapa";

const search = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useSearch: () => ({}),
    useNavigate: () => vi.fn(),
  }),
  Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("maplibre-gl", () => ({
  default: {
    Map: class {
      constructor() {
        throw new Error("WebGL unavailable");
      }
    },
  },
}));
vi.mock("@/lib/catastroPublic.functions", () => ({
  searchConcessions: search,
  getConcessionByCode: async () => ({
    code: "114011868-7",
    name: "LEONOR III",
    status: "ELIMINADA",
    geometry: null,
  }),
}));
vi.mock("@/lib/cadastre.functions", () => ({ searchGlobalCadastre: vi.fn() }));
vi.mock("@/hooks/useProjects", () => ({ useProjects: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));
vi.mock("@/features/catastro-project/CatastroProjectPage", () => ({
  CatastroProjectPage: () => null,
}));
vi.mock("@/features/catastro-workbench/CatastroWorkbench", () => ({
  CatastroWorkbench: ({ onClose }: { onClose: () => void }) => (
    <button onClick={onClose}>Cerrar herramientas</button>
  ),
}));
vi.mock("./PublicCatastroShell", () => ({
  PublicCatastroShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("./WatchlistButton", () => ({ WatchlistButton: () => null }));
vi.mock("./ConcessionChecks", () => ({ LegalPanel: () => null, PatentePagoPanel: () => null }));
vi.mock("./BulletinLayer", () => ({
  BulletinLayer: ({ initialCve }: { initialCve: string }) => <span>{initialCve}</span>,
}));

it("permite consultar sin WebGL, conservar los filtros al cerrar y buscar por CVE", async () => {
  const Page = Route.options.component as ComponentType;
  const client = new QueryClient();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  search.mockResolvedValue({
    source: "cadastre_national",
    results: [{ code: "114011868-7", name: "LEONOR III", status: "ELIMINADA" }],
  });
  try {
    render(
      <QueryClientProvider client={client}>
        <Page />
      </QueryClientProvider>,
    );
    await screen.findByText(/Mapa no disponible/);
    const input = screen.getByRole("textbox", { name: /Buscar por nombre/ });
    fireEvent.click(screen.getByTitle("Filtros"));
    fireEvent.change(screen.getByLabelText("Comuna"), { target: { value: "Coyhaique" } });
    fireEvent.change(input, { target: { value: "LEONOR" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await screen.findByText("ELIMINADA");
    expect(search.mock.calls[0][0].data).toMatchObject({ q: "LEONOR", commune: "Coyhaique" });
    expect(screen.getByText("CSV").hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByText("Ver ficha"));
    await screen.findByText(/Sin polígono verificable/);
    fireEvent.click(screen.getByText("Volver al mapa"));
    expect(screen.getByDisplayValue("Coyhaique")).toBeTruthy();
    expect(screen.getByDisplayValue("LEONOR")).toBeTruthy();
    expect(screen.getByText("LEONOR III")).toBeTruthy();
    fireEvent.change(input, { target: { value: "CVE 2867032" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(screen.getByText("2867032")).toBeTruthy();
    expect(search).toHaveBeenCalledTimes(1);
  } finally {
    log.mockRestore();
    client.clear();
  }
});

it("encuadra la geometría, permite deslizar la ficha y retira el contorno", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const code = "100-0";
  client.setQueryData(["map-concession", code], {
    code,
    name: "PRUEBA",
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [-71, -30],
          [-70, -30],
          [-70, -29],
          [-71, -29],
          [-71, -30],
        ],
      ],
    },
  });
  const map = {
    getContainer: () => ({ clientWidth: 390, clientHeight: 740 }),
    addSource: vi.fn(),
    addLayer: vi.fn(),
    fitBounds: vi.fn(),
    getLayer: () => true,
    getSource: () => true,
    removeLayer: vi.fn(),
    removeSource: vi.fn(),
  };
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <MapConcession
        code={code}
        mode="locate"
        close={vi.fn()}
        map={map as unknown as import("maplibre-gl").Map}
      />
    </QueryClientProvider>,
  );
  expect(map.fitBounds).toHaveBeenCalledWith(
    [-71, -30, -70, -29],
    expect.objectContaining({ padding: expect.objectContaining({ bottom: 325 }) }),
  );
  const handle = screen.getByText("Ampliar");
  fireEvent.touchStart(handle, { touches: [{ clientY: 520 }] });
  fireEvent.touchEnd(handle, { changedTouches: [{ clientY: 310 }] });
  expect(screen.getByText("Reducir")).toBeTruthy();
  expect(screen.getByText("GeoJSON").getAttribute("download")).toBe("100-0.geojson");
  unmount();
  expect(map.removeSource).toHaveBeenCalledWith("active-claim");
  client.clear();
});

it("conserva la fuente y las coincidencias si falla la página siguiente", async () => {
  const Page = Route.options.component as ComponentType;
  const client = new QueryClient();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const first = { code: "1-0", name: "LEONOR 1" };
  search
    .mockReset()
    .mockResolvedValueOnce({ source: "sernageomin", results: [first], nextOffset: 20 })
    .mockRejectedValueOnce(new Error("red"))
    .mockRejectedValueOnce(new Error("red"))
    .mockResolvedValue({
      source: "sernageomin",
      results: [first, { code: "2-0", name: "LEONOR 2" }],
      nextOffset: null,
    });
  try {
    render(
      <QueryClientProvider client={client}>
        <Page />
      </QueryClientProvider>,
    );
    await screen.findByText(/Mapa no disponible/);
    const input = screen.getByRole("textbox", { name: /Buscar por nombre/ });
    fireEvent.change(input, { target: { value: "LEONOR" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    fireEvent.click(await screen.findByText("Mostrar más resultados"));
    const retry = await screen.findByText("Reintentar carga", {}, { timeout: 3500 });
    expect(screen.getByText("LEONOR 1")).toBeTruthy();
    fireEvent.click(retry);
    await screen.findByText("LEONOR 2");
    expect(search.mock.calls[1][0].data).toMatchObject({
      offset: 20,
      source: "sernageomin",
      q: "LEONOR",
    });
    expect(screen.getAllByText("LEONOR 1")).toHaveLength(1);
    expect(screen.queryByText("Mostrar más resultados")).toBeNull();
    fireEvent.click(screen.getByLabelText("Consultar directamente en SERNAGEOMIN"));
    await screen.findByText("LEONOR 2");
    expect(search.mock.calls.at(-1)?.[0].data).toMatchObject({ source: "sernageomin", offset: 0 });
  } finally {
    log.mockRestore();
    client.clear();
  }
});

it("alterna paneles, conserva la búsqueda y devuelve el foco sin WebGL", async () => {
  const Page = Route.options.component as ComponentType;
  const client = new QueryClient();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    render(
      <QueryClientProvider client={client}>
        <Page />
      </QueryClientProvider>,
    );
    await screen.findByText(/Mapa no disponible/);
    const input = screen.getByRole("textbox", { name: /Buscar por nombre/ });
    const region = screen.getByRole("region", { name: "Búsqueda de concesiones" });
    fireEvent.change(input, { target: { value: "Palmeras" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(region).toHaveClass("hidden");
    const open = screen.getByRole("button", { name: "Buscar y filtrar" });
    expect(open).toHaveFocus();
    const legend = screen.getByRole("button", { name: "Leyenda" });
    fireEvent.click(legend);
    expect(legend).toHaveAttribute("aria-expanded", "true");
    const tools = screen.getByRole("button", { name: "Herramientas catastrales" });
    fireEvent.click(tools);
    expect(tools).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("button", { name: "Leyenda" })).toBeNull();
    fireEvent.click(screen.getByText("Cerrar herramientas"));
    expect(tools).toHaveFocus();
    fireEvent.click(open);
    expect(region).not.toHaveClass("hidden");
    expect(input).toHaveValue("Palmeras");
    const streets = screen.getByRole("button", { name: "Calles" });
    fireEvent.click(streets);
    expect(streets).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Satélite" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    fireEvent.change(screen.getByLabelText("País del catastro"), { target: { value: "PE" } });
    expect(screen.getByText("Fuente · INGEMMET")).toBeVisible();
    expect(screen.queryByTitle("Filtros")).toBeNull();
  } finally {
    log.mockRestore();
    client.clear();
  }
});
