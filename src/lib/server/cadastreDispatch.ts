import { errorMessage, mapWithConcurrency } from "./ingest";

type ProjectRow = { project_id: string | null };

/** Canonical scope: every distinct non-null project, including concessions without external_id. */
export async function collectCadastreProjectIds(
  loadPage: (from: number, to: number) => Promise<readonly ProjectRow[]>,
  pageSize = 1000,
): Promise<string[]> {
  if (!Number.isSafeInteger(pageSize) || pageSize <= 0) throw new Error("invalid page size");
  const ids = new Set<string>();
  for (let from = 0; ; from += pageSize) {
    const rows = await loadPage(from, from + pageSize - 1);
    for (const row of rows) {
      if (row.project_id !== null) ids.add(row.project_id);
    }
    if (rows.length < pageSize) return [...ids];
  }
}

type CadastreCounters = {
  checked: number;
  changed: number;
  missing: number;
  alertsCreated: number;
};

type UpstreamReport = { ok: boolean; status: number; body: unknown };

/** Keep the timeout active until the JSON body has been consumed as well. */
export async function fetchCadastreReport(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetcher = fetch,
): Promise<UpstreamReport> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(url, { ...init, signal: controller.signal });
    // A response with successful headers but an unreadable body is still a
    // transport success for legacy callers, never proof of project coverage.
    const body: unknown = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, body };
  } finally {
    clearTimeout(timer);
  }
}

type DispatchResult =
  | { projectId: string; ok: true; verified: true; counters: CadastreCounters }
  | { projectId: string; ok: true; verified: false; verificationError: string }
  | { projectId: string; ok: false; verified: false; error: string };

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function parseCounters(value: unknown): CadastreCounters | null {
  if (typeof value !== "object" || value === null || !("ok" in value) || value.ok !== true) {
    return null;
  }
  const { checked, changed, missing, alertsCreated } = value as Record<string, unknown>;
  if (
    !isCount(checked) ||
    !isCount(changed) ||
    !isCount(missing) ||
    !isCount(alertsCreated) ||
    changed + missing > checked
  ) {
    return null;
  }
  return { checked, changed, missing, alertsCreated };
}

function upstreamError(body: unknown, status: number): string {
  if (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
  ) {
    return body.error;
  }
  return `HTTP ${status}`;
}

/**
 * Dispatch each project at most once within this run, with explicit evidence of
 * the upstream's reported outcome. This is NOT a cross-run idempotency lock.
 * Keep legacy transport-level ok/failed while introducing a stricter gate.
 */
export async function dispatchCadastreProjects(
  projectIds: readonly string[],
  invoke: (projectId: string) => Promise<UpstreamReport>,
  concurrency = 4,
) {
  if (!Number.isSafeInteger(concurrency) || concurrency <= 0) {
    throw new Error("invalid concurrency");
  }
  const ids = [...new Set(projectIds)];
  const results = await mapWithConcurrency(
    ids,
    concurrency,
    async (projectId): Promise<DispatchResult> => {
      try {
        const report = await invoke(projectId);
        if (!report.ok) {
          return {
            projectId,
            ok: false,
            verified: false,
            error: upstreamError(report.body, report.status),
          };
        }
        const counters = parseCounters(report.body);
        if (!counters) {
          return {
            projectId,
            ok: true,
            verified: false,
            verificationError: "Upstream did not confirm valid sync counters",
          };
        }
        return { projectId, ok: true, verified: true, counters };
      } catch (error) {
        return { projectId, ok: false, verified: false, error: errorMessage(error) };
      }
    },
  );
  const verifiedTotals: CadastreCounters = { checked: 0, changed: 0, missing: 0, alertsCreated: 0 };
  let verified = 0;
  for (const result of results) {
    if (!result.verified) continue;
    verified++;
    verifiedTotals.checked += result.counters.checked;
    verifiedTotals.changed += result.counters.changed;
    verifiedTotals.missing += result.counters.missing;
    verifiedTotals.alertsCreated += result.counters.alertsCreated;
  }
  return {
    projects: ids.length,
    failed: results.filter((result) => !result.ok).length,
    verified,
    unverified: ids.length - verified,
    coverageComplete: ids.length > 0 && verified === ids.length,
    verifiedTotals,
    results,
  };
}
