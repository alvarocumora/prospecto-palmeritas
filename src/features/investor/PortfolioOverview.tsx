import { Link } from "@tanstack/react-router";
import { House, Wallet, Layers, MapIcon } from "lucide-react";
import type { WalletPosition } from "@/lib/wallet.functions";
import { confirmedPositionSummary, money } from "./investmentPresentation";

export function InvestorNav() {
  return (
    <nav
      aria-label="Inversiones"
      className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-surface p-1 sm:grid-cols-4"
    >
      {(
        [
          ["/dashboard", "Inicio", House],
          ["/dashboard/investments", "Portafolio", Wallet],
          ["/dashboard/offerings", "Participaciones", Layers],
          ["/proyectos", "Proyectos", MapIcon],
        ] as const
      ).map(([to, label, Icon]) => (
        <Link
          key={to}
          to={to}
          activeOptions={{ exact: true, includeSearch: false }}
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-xs font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-brand aria-[current=page]:bg-accent-brand aria-[current=page]:text-accent-brand-contrast sm:text-sm"
        >
          <Icon aria-hidden="true" className="size-4" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

const percent = new Intl.NumberFormat("es-CL", {
  style: "percent",
  maximumFractionDigits: 2,
  maximumSignificantDigits: 4,
});

export function PortfolioAllocation({ positions }: { positions: WalletPosition[] }) {
  const summary = confirmedPositionSummary(positions);
  if (!summary.positions.length) return null;
  return (
    <section className="rounded-xl border border-hairline bg-surface-3 p-4 sm:p-5">
      <h3 className="font-serif text-xl">Distribución del capital aportado</h3>
      <p className="mt-1 text-xs text-content-subtle">
        Cada porcentaje indica cuánto de tus aportes confirmados en esa moneda destinaste al
        proyecto. Las suscripciones por unidades se consultan por separado.
      </p>
      <div className="mt-4 grid gap-5 md:grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))]">
        {[...summary.capital].map(([currency, total]) => {
          const projects = new Map<string, number>();
          for (const p of summary.positions) {
            if (p.currency === currency)
              projects.set(p.project, (projects.get(p.project) ?? 0) + p.amount_paid);
          }
          const rows = [...projects].sort((a, b) => b[1] - a[1]);
          return (
            <div key={currency} className="min-w-0">
              <h4 className="text-sm font-semibold tabular-nums break-words">
                {money(total, currency)}
              </h4>
              {total > 0 && rows.every(([, amount]) => amount >= 0) ? (
                <ul className="mt-3 space-y-4">
                  {rows.map(([project, amount]) => (
                    <li key={project}>
                      <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm">
                        <span className="min-w-0 break-words">{project}</span>
                        <span className="tabular-nums">
                          {money(amount, currency)} ·{" "}
                          <strong>{percent.format(amount / total)}</strong>
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"
                      >
                        <div
                          className="h-full rounded-full bg-accent-brand"
                          style={{ width: (100 * amount) / total + "%" }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm">Distribución no disponible para esta moneda.</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
