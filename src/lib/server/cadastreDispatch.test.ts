import { describe, expect, it } from "vitest";
import {
  collectCadastreProjectIds,
  dispatchCadastreProjects,
  fetchCadastreReport,
} from "./cadastreDispatch";

const goodReport = {
  ok: true,
  status: 200,
  body: { ok: true, checked: 3, changed: 1, missing: 1, alertsCreated: 2 },
};

describe("canonical cadastre dispatch", () => {
  it("retains projects without external ids and deduplicates across pages", async () => {
    const rows = [
      { project_id: "a", external_id: "ext" },
      { project_id: "a", external_id: null },
      { project_id: "a", external_id: null },
      { project_id: "b", external_id: null },
      { project_id: "c", external_id: null },
      { project_id: null, external_id: "other" },
    ];
    const ranges: number[][] = [];
    const ids = await collectCadastreProjectIds(async (from, to) => {
      ranges.push([from, to]);
      return rows.slice(from, to + 1);
    }, 2);
    expect(ranges).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
    ]);
    expect(ids).toEqual(["a", "b", "c"]);
    const legacy = new Set(
      rows.flatMap((row) =>
        row.external_id !== null && row.project_id !== null ? [row.project_id] : [],
      ),
    );
    expect([...legacy].every((id) => ids.includes(id))).toBe(true);
  });

  it("rejects an incomplete discovery rather than returning a partial project list", async () => {
    await expect(
      collectCadastreProjectIds(async (from) => {
        if (from > 0) throw new Error("page failed");
        return [{ project_id: "a" }];
      }, 1),
    ).rejects.toThrow("page failed");
  });

  it("invokes each project once per run and retains verified alert totals", async () => {
    const calls: string[] = [];
    const summary = await dispatchCadastreProjects(["a", "b", "a"], async (id) => {
      calls.push(id);
      return goodReport;
    });
    expect(calls).toEqual(["a", "b"]);
    expect(summary).toMatchObject({
      projects: 2,
      failed: 0,
      verified: 2,
      unverified: 0,
      coverageComplete: true,
      verifiedTotals: { checked: 6, changed: 2, missing: 2, alertsCreated: 4 },
    });
  });

  it("preserves transport status but rejects incomplete coverage", async () => {
    const summary = await dispatchCadastreProjects(
      ["good", "http-error", "bad-200", "timeout"],
      async (id) => {
        if (id === "http-error") return { ok: false, status: 503, body: { error: "offline" } };
        if (id === "bad-200") return { ok: true, status: 200, body: { ok: true, checked: 9 } };
        if (id === "timeout") throw new DOMException("aborted", "AbortError");
        return goodReport;
      },
    );
    expect(summary).toMatchObject({
      projects: 4,
      failed: 2,
      verified: 1,
      unverified: 3,
      coverageComplete: false,
      verifiedTotals: { checked: 3, changed: 1, missing: 1, alertsCreated: 2 },
      results: [
        { projectId: "good", ok: true, verified: true },
        { projectId: "http-error", ok: false, verified: false, error: "offline" },
        { projectId: "bad-200", ok: true, verified: false },
        { projectId: "timeout", ok: false, verified: false },
      ],
    });
  });

  it("does not claim coverage for empty, contradictory or unsuccessful bodies", async () => {
    const empty = await dispatchCadastreProjects([], async () => goodReport);
    expect(empty.coverageComplete).toBe(false);
    for (const body of [
      null,
      { ...goodReport.body, ok: false },
      { ...goodReport.body, checked: -1 },
      { ...goodReport.body, changed: 3, missing: 3 },
    ]) {
      const summary = await dispatchCadastreProjects(["a"], async () => ({
        ok: true,
        status: 200,
        body,
      }));
      expect(summary).toMatchObject({ failed: 0, verified: 0, coverageComplete: false });
    }
  });

  it("marks invalid JSON as unverified without changing transport", async () => {
    const valid = await fetchCadastreReport("https://example.invalid", {}, 1000, async () =>
      Response.json(goodReport.body),
    );
    expect(valid).toEqual(goodReport);
    const invalid = await fetchCadastreReport(
      "https://example.invalid",
      {},
      1000,
      async () => new Response("not json"),
    );
    expect(invalid).toEqual({ ok: true, status: 200, body: null });
  });

  it("keeps the timeout active after response headers arrive", async () => {
    const stalled = await fetchCadastreReport(
      "https://example.invalid",
      {},
      10,
      async (_, init) => {
        const body = new ReadableStream({
          start(controller) {
            init?.signal?.addEventListener("abort", () => {
              controller.error(new DOMException("aborted", "AbortError"));
            });
          },
        });
        return new Response(body);
      },
    );
    expect(stalled).toEqual({ ok: true, status: 200, body: null });
  });
});
