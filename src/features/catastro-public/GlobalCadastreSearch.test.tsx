import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { CanonicalConcession } from "@/lib/cadastre/types";
import { LocaleProvider } from "@/features/marketing/i18n";
import { GlobalCadastreSearch } from "./GlobalCadastreSearch";

const search = vi.hoisted(() => vi.fn());
vi.mock("@/lib/cadastre.functions", () => ({ searchGlobalCadastre: search }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
  }: {
    to: string;
    params: { code: string };
    children: ReactNode;
  }) => <a href={to.replace("$code", params.code)}>{children}</a>,
}));

const first: CanonicalConcession = {
  country: "CL",
  code: "TEST-01",
  name: "Mina Norte",
  holder: "Titular de prueba",
  holderTaxId: null,
  areaHa: 100,
  status: "Constituida",
  statusNormalized: "active",
  type: "Explotación",
  commodity: "Cobre",
  expiresAt: "1798761600000",
  location: "Los Vilos",
  source: "SERNAGEOMIN",
  sourceUrl: null,
};
const second: CanonicalConcession = {
  ...first,
  code: "TEST-02",
  name: "Mina Sur",
  holder: null,
  areaHa: null,
  status: null,
  statusNormalized: "unknown",
  type: null,
  commodity: null,
  location: null,
  expiresAt: null,
};

afterEach(() => {
  cleanup();
  search.mockReset();
  localStorage.clear();
});

function open(locale = "es") {
  localStorage.setItem("geocapitals.locale", locale);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })}>
      <LocaleProvider>
        <GlobalCadastreSearch />
      </LocaleProvider>
    </QueryClientProvider>,
  );
  const label = locale === "en" ? "Search" : "Buscar";
  fireEvent.change(screen.getByRole("textbox", { name: label }), {
    target: { value: "Mina" },
  });
  fireEvent.click(screen.getByRole("button", { name: label }));
}

it("explores a selected real record by default and retains all analyst rows and links", async () => {
  search.mockResolvedValue({
    results: [first, second],
    institution: "SERNAGEOMIN",
    total: 2,
  });
  open();
  const detail = await screen.findByRole("article", {
    name: "Concesión seleccionada",
  });
  expect(within(detail).getByRole("heading", { name: "Mina Norte" })).toBeVisible();
  expect(within(detail).getByText("Titular de prueba")).toBeVisible();
  expect(within(detail).getByText("Los Vilos")).toBeVisible();
  expect(
    within(detail).getByText(
      new Intl.DateTimeFormat("es-CL", {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }).format(new Date("2027-01-01T00:00:00Z")),
    ),
  ).toBeVisible();
  expect(within(detail).queryByText("1798761600000")).not.toBeInTheDocument();
  expect(within(detail).getByRole("link", { name: "Ver ficha" })).toHaveAttribute(
    "href",
    "/catastro/c/TEST-01",
  );
  fireEvent.click(screen.getByRole("button", { name: /Mina Sur/ }));
  expect(within(detail).getByRole("heading", { name: "Mina Sur" })).toBeVisible();
  expect(within(detail).getByText("No informado")).toBeVisible();
  expect(within(detail).getByRole("link", { name: "Ver ficha" })).toHaveAttribute(
    "href",
    "/catastro/c/TEST-02",
  );
  fireEvent.click(screen.getByRole("button", { name: "Tabla" }));
  const table = screen.getByRole("table");
  expect(within(table).getAllByRole("row")).toHaveLength(3);
  expect(within(table).getAllByRole("link", { name: "Ver ficha" })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Explorar" }));
  expect(screen.getByRole("heading", { name: "Mina Sur" })).toBeVisible();
});

it("resets the selection for a new country and keeps the exact official link", async () => {
  search.mockImplementation(({ data }) =>
    Promise.resolve(
      data.country === "CL"
        ? { results: [first, second], institution: "SERNAGEOMIN", total: 2 }
        : {
            results: [
              {
                ...first,
                country: "PE",
                code: "PE-01",
                name: "Mina Perú",
                source: "INGEMMET",
                sourceUrl: "https://example.org/official",
                expiresAt: "2028-12-31",
              },
            ],
            institution: "INGEMMET",
            total: 1,
          },
    ),
  );
  open("en");
  await screen.findByRole("article", { name: "Selected concession" });
  fireEvent.click(screen.getByRole("button", { name: /Mina Sur/ }));
  fireEvent.click(screen.getByRole("button", { name: /Perú/ }));
  const link = await screen.findByRole("link", {
    name: "Open official source",
  });
  expect(link).toHaveAttribute("href", "https://example.org/official");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.getByRole("heading", { name: "Mina Perú" })).toBeVisible();
  expect(screen.getByText("Dec 31, 2028")).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Mina Sur" })).not.toBeInTheDocument();
});

it("shows translated empty results without an invented record", async () => {
  search.mockResolvedValue({
    results: [],
    institution: "SERNAGEOMIN",
    total: 0,
  });
  open("pt");
  expect(await screen.findByText(/Sem resultados/)).toBeVisible();
  expect(screen.queryByRole("article")).not.toBeInTheDocument();
});

it("reports an unavailable source instead of an empty result and retries", async () => {
  search.mockRejectedValueOnce(new Error("source unavailable"));
  search.mockRejectedValueOnce(new Error("source unavailable"));
  search.mockResolvedValue({
    results: [first],
    institution: "SERNAGEOMIN",
    total: 1,
  });
  open();
  expect(await screen.findByRole("alert", {}, { timeout: 3000 })).toHaveTextContent(
    /no está disponible/,
  );
  expect(screen.queryByRole("article")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByRole("heading", { name: "Mina Norte" })).toBeVisible();
});

it("preserves source text when the expiry is not a valid date", async () => {
  search.mockResolvedValue({
    results: [{ ...first, expiresAt: "Fecha pendiente de confirmación" }],
    institution: "SERNAGEOMIN",
    total: 1,
  });
  open();
  expect(await screen.findByText("Fecha pendiente de confirmación")).toBeVisible();
});
