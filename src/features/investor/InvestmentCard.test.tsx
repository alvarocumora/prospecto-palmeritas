import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { InvestmentCard } from "./InvestmentCard";

vi.mock("./InvestmentCheckout", () => ({ InvestNowButton: () => null }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("conserva la ficha al fallar la imagen y abre el visor en perspectiva", async () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const routeTree = createRootRoute({
    component: () => (
      <InvestmentCard
        id="losverdes"
        slug="losverdes"
        title="Los Verdes"
        region="Coquimbo"
        commodity="Cu-Mo"
        stage="Explotación"
        image="/cover.jpg"
        imageLabel="Imagen de archivo"
      >
        Antecedentes
      </InvestmentCard>
    ),
  });
  const router = createRouter({ routeTree, history: createMemoryHistory() });
  await router.load();
  render(<RouterProvider router={router} />);
  const cover = await screen.findByRole("img", { name: /Los Verdes/ });
  fireEvent.error(cover);
  expect(screen.queryByText("Imagen de archivo")).toBeNull();
  expect(screen.getByText("Ilustración referencial")).toBeVisible();
  expect(screen.getByRole("article")).toHaveAttribute("id", "losverdes");
  const url = new URL((screen.getByRole("link", { name: "Visor 3D" }) as HTMLAnchorElement).href);
  expect(url.pathname).toBe("/terminal/losverdes");
  expect(url.searchParams.get("view")).toBe("3d");
});
