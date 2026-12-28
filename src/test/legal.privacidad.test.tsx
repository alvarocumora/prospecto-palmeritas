import { type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/marketing/MarketingShell", () => ({
  MarketingPage: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
import { Route } from "../routes/legal.privacidad";

function renderedNotice() {
  const Page = Route.options.component as ComponentType;
  const markup = renderToStaticMarkup(<Page />);
  const doc = new DOMParser().parseFromString(markup, "text/html");
  expect(doc.querySelectorAll("#veta-field")).toHaveLength(1);
  const section = doc.getElementById("veta-field")!;
  expect(section.getAttribute("aria-labelledby")).toBe("veta-field-title");
  const en = section.querySelector('[lang="en"]')!;
  en.remove();
  return [section, en];
}

describe("Aviso de Veta Field", () => {
  it("conserva el enlace usado por la app y el contacto en los dos idiomas", () => {
    for (const part of renderedNotice()) {
      expect(part.textContent).toContain("Veta Field 1.1");
      expect(part.textContent).not.toContain("Veta Field 1.0");
      expect(part.querySelector('a[href="mailto:info@geocapitals.com"]')).toBeTruthy();
      expect(part.textContent).toContain("Cuenta → Eliminar cuenta");
      expect(part.textContent).toContain("Veta Catastro Minero");
    }
  });

  it("distingue las capas locales, el viaje y el diagnóstico voluntario", () => {
    for (const [i, part] of renderedNotice().entries()) {
      const copy = part.textContent!.replace(/\s+/g, " ");
      for (const term of ["GeoJSON", "Mapa → Capas", "Supabase", "Mapbox", "Esri", "Amazon S3"]) {
        expect(copy).toContain(term);
      }
      expect(copy).toContain(i ? "stay on your device" : "se guardan en el dispositivo");
      expect(copy).toContain(i ? "precise coordinates" : "coordenadas precisas");
      expect(copy).toContain(i ? "12 hours" : "12 horas");
      expect(copy).toContain(i ? "1 to 90 days" : "1 y 90 días");
      expect(copy).toContain(i ? "Optional diagnostics" : "Diagnóstico opcional");
      expect(copy).toContain(i ? "seven days" : "siete días");
      expect(copy).toContain(i ? "excludes coordinates" : "No incluye coordenadas");
    }
  });
});
