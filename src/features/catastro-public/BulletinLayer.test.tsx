import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Map } from "maplibre-gl";
import { BulletinLayer } from "./BulletinLayer";
import { candidateFeature, type Candidate } from "@/lib/cadastre/bulletinLayer";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: features }) }));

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
    on: vi.fn(),
    off: vi.fn(),
    getStyle: () => ({}),
    getContainer: () => ({ clientWidth: 1000 }),
    getSource: () => true,
    getLayer: () => true,
    fitBounds: vi.fn(),
    removeSource: vi.fn(),
    removeLayer: vi.fn(),
  };
  const props = { map: api as unknown as Map, toggle: vi.fn() };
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
  view.rerender(<BulletinLayer {...props} active={false} />);
  expect(api.removeLayer).toHaveBeenCalledTimes(2);
  expect(api.off).toHaveBeenCalledWith("click", "bom-fill", pick);
  expect(api.removeSource).toHaveBeenCalledWith("bom-candidates");
});
