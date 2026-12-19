import { useEffect, useState } from "react";
import { ExternalLink, ScanSearch } from "lucide-react";
import type { Candidate } from "@/lib/cadastre/bulletinLayer";
import { fetchCoverage } from "@/lib/cadastre/claimCoverage";

const number = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 });
type Result = Awaited<ReturnType<typeof fetchCoverage>>;

export function ClaimCoverage({ candidate }: { candidate: Candidate }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let live = true;
    const timeout = setTimeout(() => controller.abort(), 20000);
    setFailed(false);
    setResult(null);
    fetchCoverage(candidate, controller.signal)
      .then((value) => {
        if (live) setResult(value);
      })
      .catch(() => {
        if (live) setFailed(true);
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      live = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [candidate, open, attempt]);

  const percent = result ? (100 * result.covered) / candidate.area_ha : 0;
  return (
    <div className="rounded-lg border bg-background">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-10 w-full items-center gap-2 px-3 text-left font-semibold"
      >
        <ScanSearch className="size-4 text-primary" />
        {open ? "Ocultar cruce" : "Calcular superposición"}
        <span className="ml-auto text-[10px] font-normal text-muted-foreground">SERNAGEOMIN</span>
      </button>
      {open && (
        <div className="space-y-2 border-t p-3" aria-live="polite">
          {failed ? (
            <div>
              Cruce incompleto. No se pudo verificar la superficie.{" "}
              <button className="underline" onClick={() => retry((n) => n + 1)}>
                Reintentar
              </button>
            </div>
          ) : !result ? (
            <p>Consultando concesiones constituidas y en trámite…</p>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <strong className="text-sm">{number.format(result.covered)} ha superpuestas</strong>
                <span>{number.format(percent)} %</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-orange-500" style={{ width: `${percent}%` }} />
              </div>
              <p>
                {number.format(candidate.area_ha - result.covered)} ha sin cruce detectado de{" "}
                {number.format(candidate.area_ha)} ha.
              </p>
              <p className="text-muted-foreground">
                Cada área se cuenta una vez. El cruce no acredita disponibilidad legal.
              </p>
              <ul className="max-h-44 divide-y overflow-y-auto">
                {result.matches.map((m, i) => (
                  <li key={`${m.rol}-${i}`}>
                    <a
                      className="flex items-center gap-2 py-2 hover:underline"
                      href={`/catastro/c/${encodeURIComponent(m.rol)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate">{m.name || m.rol}</strong>
                        <span className="text-[10px] text-muted-foreground">
                          {m.rol} · {m.status === "CONSTITUIDA" ? "Constituida" : "En trámite"}
                        </span>
                      </span>
                      {number.format(m.ha)} ha
                      <ExternalLink className="size-3" />
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
