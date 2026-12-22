import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { WalletPosition } from "@/lib/wallet.functions";
import { PortfolioAllocation } from "./PortfolioOverview";

function position(
  project: string,
  amount_paid: number,
  currency = "USD",
  status = "active",
): WalletPosition {
  return {
    project,
    amount_paid,
    currency,
    status,
    id: project,
    shares: 1,
    token: "",
    slug: null,
    subscribed_on: "2026-01-01",
    document_url: null,
    pctOfSpv: 5,
  };
}
const render = (...positions: WalletPosition[]) =>
  renderToStaticMarkup(<PortfolioAllocation positions={positions} />);
describe("Distribución de aportes", () => {
  it("agrupa por proyecto dentro de cada moneda y excluye órdenes pendientes", () => {
    const html = render(
      position("Norte", 10),
      position("Norte", 15),
      position("Sur", 75),
      position("Este", 200, "CLP"),
      position("Pendiente", 300, "USD", "pending"),
    );
    expect(html).toContain("USD 100");
    expect(html).toContain("USD 25");
    expect(html).toContain("CLP 200");
    expect(html).toContain("width:25%");
    expect(html).toContain("width:75%");
    expect(html).toContain("width:100%");
    expect(html).not.toContain("Pendiente");
  });
  it("omite una cartera vacía y evita porcentajes indefinidos", () => {
    expect(render()).toBe("");
    expect(render(position("Norte", 12, "USD", "void"))).toBe("");
    expect(render(position("Norte", 0))).toContain("Distribución no disponible");
  });
});
