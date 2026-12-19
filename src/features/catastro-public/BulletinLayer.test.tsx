import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Map } from "maplibre-gl";
import { BulletinLayer } from "./BulletinLayer";
import { candidateFeature, type Candidate } from "@/lib/cadastre/bulletinLayer";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[1] ? features.filter((f) => f.properties.cve === queryKey[1]) : features,
  }),
}));

const row: Candidate = {
  cve: "2867032",
  edition: "44546",
  published: "2026-09-09",
  zone: 19,
  datum: "PSAD56",
  east_m: 468500,
  north_m: 7150500,
  height_m: 1000,
  width_m: 3000,
  area_ha: 300,
};
const features = [
  candidateFeature(row),
  candidateFeature({ ...row, cve: "1234567", east_m: 487000 }),
];

it("monta la capa, cambia de CVE, encuadra el aviso y limpia MapLibre", () => {
  const api = {
    addSource: vi.fn(),
    addLayer: vi.fn(),
    setPaintProperty: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    getStyle: () => ({}),
    getContainer: () => ({ clientWidth: 375, clientHeight: 630 }),
    getSource: () => true,
    getLayer: () => true,
    fitBounds: vi.fn(),
    removeSource: vi.fn(),
    removeLayer: vi.fn(),
  };
  const props = { map: api as unknown as Map, toggle: vi.fn(), onLocate: vi.fn() };
  const view = render(<BulletinLayer {...props} active={false} />);
  expect(api.addSource).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox"));
  expect(props.toggle).toHaveBeenCalledOnce();
  view.rerender(<BulletinLayer {...props} active />);
  expect(api.addLayer).toHaveBeenCalledTimes(2);
  const pick = api.on.mock.calls[0][2];
  act(() => pick({ features: [features[1]] }));
  expect(screen.getByRole("combobox")).toHaveValue("1234567");
  expect(screen.getByRole("link").getAttribute("href")).toContain("/1234567.pdf");
  fireEvent.click(screen.getByText("Ubicar"));
  expect(api.fitBounds).toHaveBeenCalledOnce();
  expect(props.onLocate).toHaveBeenCalledOnce();
  expect(api.fitBounds.mock.calls[0][1].padding.left).toBe(24);
  act(() => pick({ features: [features[0], features[1], features[0]] }));
  fireEvent.click(screen.getByRole("button", { name: "1234567" }));
  expect(screen.getByRole("combobox")).toHaveValue("1234567");
  expect(api.setPaintProperty).toHaveBeenCalled();
  view.rerender(<BulletinLayer {...props} active={false} />);
  expect(api.removeLayer).toHaveBeenCalledTimes(2);
  expect(api.off).toHaveBeenCalledWith("click", "bom-fill", pick);
  expect(api.removeSource).toHaveBeenCalledWith("bom-candidates");
});

it("busca por CVE, distingue ausencia de geometría y recupera los avisos recientes", () => {
  render(<BulletinLayer active map={null} toggle={vi.fn()} />);
  const field = screen.getByLabelText("Buscar en la capa por CVE");
  const search = (value: string) => {
    fireEvent.change(field, { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
  };
  search("123x");
  expect(screen.getByRole("alert")).toBeInTheDocument();
  search("CVE-1234567");
  expect(screen.getByRole("combobox")).toHaveValue("1234567");
  expect(screen.getAllByRole("option")).toHaveLength(1);
  search("9999999");
  expect(screen.getByText(/No indica terreno libre/)).toBeInTheDocument();
  expect(screen.queryByRole("link")).toBeNull();
  fireEvent.click(screen.getByLabelText("Volver a los últimos pedimentos"));
  expect(screen.getAllByRole("option")).toHaveLength(2);
});
