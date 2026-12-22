import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { PublicRound } from "@/lib/wallet.functions";
import { RoundComparison } from "./RoundComparison";

const round: PublicRound = {
  slug: "cholqui",
  code: "CHOLQUI",
  token: "CHLQ",
  name: "Cholqui",
  open: true,
  hasMinimum: true,
  hasSharePrice: true,
  statusKnown: true,
  minTicket: 500,
  sharePrice: 25,
  shares: 100,
  target: 2500,
  committed: 0,
  settled: 0,
  anchor: 0,
  investors: 0,
};
const render = (changes: Partial<PublicRound>) =>
  renderToStaticMarkup(<RoundComparison rounds={[{ ...round, ...changes }]} />);
it("links to the project and displays sourced terms", () => {
  const html = render({});
  expect(html).toContain('href="#cholqui"');
  expect(html).toContain("USD 500");
  expect(html).toContain("USD 25");
  expect(html).toContain("Abierta");
  expect(render({ open: false })).toContain("Cerrada");
});
it("does not advertise fallback amounts or infer closure from missing data", () => {
  const html = render({ open: false, statusKnown: false, hasMinimum: false, hasSharePrice: false });
  expect(html).toContain("Estado por verificar");
  expect(html).not.toContain("USD 500");
  expect(html).not.toContain("USD 25");
  expect(render({ sharePrice: NaN, minTicket: 0 }).match(/Por verificar/g)).toHaveLength(2);
  expect(renderToStaticMarkup(<RoundComparison rounds={[]} />)).toBe("");
});
