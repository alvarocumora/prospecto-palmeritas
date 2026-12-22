import type { PublicRound } from "@/lib/wallet.functions";
import { money } from "@/features/investor/investmentPresentation";
import { ArrowDown } from "lucide-react";

const term = (amount: number) =>
  Number.isFinite(amount) && amount > 0 ? money(amount) : "Por verificar";

export function RoundComparison({ rounds }: { rounds: PublicRound[] }) {
  if (!rounds.length) return null;
  return (
    <section
      aria-labelledby="compare-rounds"
      className="mb-10 rounded-xl border border-hairline bg-surface p-4 sm:p-6"
    >
      <h2 id="compare-rounds" className="font-serif text-2xl text-content">
        Comparar rondas
      </h2>
      <p className="mt-1 text-sm text-content-muted">
        Términos referenciales en USD. Selecciona un proyecto para revisar sus antecedentes y
        acceder al simulador.
      </p>
      <ul className="mt-4 divide-y divide-hairline">
        {rounds.map((r) => (
          <li key={r.code} className="grid gap-3 py-4 md:grid-cols-2 md:items-center">
            <div className="flex flex-wrap items-center justify-between gap-2 md:pr-4">
              <a
                href={"#" + r.slug}
                className="inline-flex min-h-11 items-center gap-2 rounded text-sm font-semibold text-im-cobalt-deep hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {r.name}
                <ArrowDown aria-hidden="true" className="size-4" />
              </a>
              <span className="rounded-full bg-surface-2 px-3 py-1 text-xs text-content">
                {r.open ? "Abierta" : r.statusKnown ? "Cerrada" : "Estado por verificar"}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-xs text-content-muted">Aporte mínimo</dt>
                <dd className="mt-1 break-words font-medium tabular-nums">
                  {r.hasMinimum ? term(r.minTicket) : "Por verificar"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-content-muted">Precio por acción</dt>
                <dd className="mt-1 break-words font-medium tabular-nums">
                  {r.hasSharePrice ? term(r.sharePrice) : "Por verificar"}
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}
