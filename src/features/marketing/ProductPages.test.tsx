import { productHead } from "./products";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { FaenaPage, VetaPage } from "./ProductPages";

const submit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/contactMessages.functions", () => ({ submitContactMessage: submit }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("./i18n", () => ({ useLocale: () => ({ locale: "es" }) }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

afterEach(() => {
  cleanup();
  submit.mockClear();
});

it.each(["veta", "faena"] as const)(
  "publica un canonical y Open Graph coherentes para /%s",
  (product) => {
    const { meta, links } = productHead(product);
    const url = "https://geocapitals.com/" + product;
    expect(links).toContainEqual({ rel: "canonical", href: url });
    expect(meta).toContainEqual({ property: "og:url", content: url });
    expect(meta).toContainEqual({ property: "og:title", content: meta[0].title });
    expect(meta).toContainEqual({ property: "og:description", content: meta[1].content });
  },
);

it("explica la descarga y enlaza la app instalada y ambos productos", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VetaPage />
    </QueryClientProvider>,
  );
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Veta");
  expect(screen.getByText(/Sentinel-2 de 2016/)).toBeVisible();
  expect(screen.getByText(/puede estar incompleta/)).toBeVisible();
  expect(screen.getByRole("link", { name: /Abrir Veta/ })).toHaveAttribute(
    "href",
    "p62694717221643de913019e7018fdbc3://",
  );
  fireEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
  for (const path of ["/veta", "/faena"])
    expect(document.querySelectorAll('header a[href="' + path + '"]')).toHaveLength(2);
});

it("registra interés en Catastro sin depender de la app instalada", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VetaPage />
    </QueryClientProvider>,
  );
  expect(screen.getByRole("link", { name: /Solicitar acceso al piloto/ })).toHaveAttribute(
    "href",
    "#piloto",
  );
  expect(screen.getByText(/TestFlight por invitación/)).toBeVisible();
  expect(screen.getByRole("region", { name: /Prueba Veta Catastro/ })).toHaveAttribute(
    "id",
    "piloto",
  );
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Prueba" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "test@example.org" } });
  fireEvent.click(screen.getByRole("button", { name: /Enviar mensaje/ }));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        source: "veta-catastro-piloto",
        role: "other",
        message: expect.stringContaining("piloto de Veta Catastro"),
      }),
    }),
  );
  expect(submit).toHaveBeenCalledTimes(1);
});

it("presenta Faena en preparación y envía el interés mediante el contacto existente", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FaenaPage />
    </QueryClientProvider>,
  );
  expect(screen.getByText(/Aún no está disponible/)).toBeVisible();
  expect(screen.getByRole("link", { name: /Solicitar acceso al piloto/ })).toHaveAttribute(
    "href",
    "#piloto",
  );
  expect(screen.getByRole("region", { name: /soporte del piloto/ })).toHaveAttribute(
    "id",
    "piloto",
  );
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Prueba" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "test@example.org" } });
  fireEvent.click(screen.getByRole("button", { name: /Enviar mensaje/ }));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        source: "veta-faena-piloto",
        role: "other",
        message: expect.stringContaining("piloto de Veta Field"),
      }),
    }),
  );
});

it("envía un reporte de soporte sin mezclarlo con la solicitud de acceso", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FaenaPage />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("Motivo de contacto"), { target: { value: "soporte" } });
  expect(screen.getByLabelText("Mensaje")).toHaveValue("");
  for (const [campo, value] of [
    ["Nombre", "Prueba"],
    ["Email", "a@example.org"],
    ["Problema", "Mapa y GPS"],
    ["Sistema", "iOS"],
    ["Versión de la app", "1.0"],
    ["Mensaje", "El mapa se queda oscuro"],
  ])
    fireEvent.change(screen.getByLabelText(campo), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: /Enviar mensaje/ }));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        source: "veta-field-soporte",
        message: "Veta Field · Mapa y GPS · iOS · 1.0\nEl mapa se queda oscuro",
      }),
    }),
  );
});
