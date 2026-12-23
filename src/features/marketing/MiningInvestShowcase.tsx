import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getPublicRounds, type PublicRound } from "@/lib/wallet.functions";
import { RoundProgress } from "@/features/investor/RoundProgress";
import { ArrowRight, Calculator, Check, FileText } from "lucide-react";
import { getTerminalProject } from "@/features/terminal/terminalProjects";
import { Eyebrow } from "@/components/brand";
import { ROUND } from "@/features/investor/pendingTicket";
import { InvestmentCheckout } from "@/features/investor/InvestmentCheckout";
import { BookMeetingButton } from "@/features/investor/MeetingBooking";
import {
  PROJECT_TERMS,
  REFERENCE_VALUATION_USD,
  SPV_ROUND_EQUITY_PCT,
  pctOfSpvCapital,
} from "@/features/investor/projectTerms";

import cadastreCholqui from "@/assets/cholqui-cadastre-thumbnail.svg";
import cadastreLosVerdes from "@/assets/losverdes-cadastre-thumbnail.svg";

const PROJECTS = [
  { slug: "cholqui" as const, name: "Cholqui", image: cadastreCholqui },
  { slug: "losverdes" as const, name: "Los Verdes–Tilama", image: cadastreLosVerdes },
];

const STEPS = [
  { n: "01", t: "Ficha del proyecto", d: "Relieve 3D, satélite y data room." },
  { n: "02", t: "Simulación", d: "Acciones y participación, sin registro." },
  { n: "03", t: "KYC y firma", d: "Perfil en 3 pasos y contrato con QR." },
  { n: "04", t: "Mis inversiones", d: "Estado del ticket hasta la posición SPV." },
];

const usd = (n: number) => `USD ${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

export function MiningInvestShowcase() {
  // SSR markup is visible before handlers hydrate: prevent clicks that would be lost.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const [slug, setSlug] = useState<(typeof PROJECTS)[number]["slug"]>("cholqui");
  const [amount, setAmount] = useState<number>(ROUND.minTicket);
  const [rounds, setRounds] = useState<PublicRound[]>([]);
  const current = rounds.find((r) => r.slug === slug);
  const minTicket = current?.minTicket ?? ROUND.minTicket;
  const sharePrice = current?.sharePrice ?? ROUND.sharePrice;
  const totalShares = current?.shares ?? ROUND.shares;
  const target = current?.target ?? ROUND.target;
  const shares = Math.floor(amount / sharePrice);
  const pct = (shares / totalShares) * 100;
  const valid = amount >= minTicket && amount <= target;
  const [rate, setRate] = useState(25);
  useEffect(() => {
    getPublicRounds()
      .then(setRounds)
      .catch(() => setRounds([]));
  }, []);
  const yearly = (amount * rate) / 100;

  const [checkout, setCheckout] = useState(false);
  const emit = () => {
    if (valid) setCheckout(true);
  };

  return (
    <section id="invertir" className="scroll-mt-8 bg-[#f7f4eb]">
      <InvestmentCheckout
        open={checkout}
        onOpenChange={setCheckout}
        initialSlug={slug}
        initialAmount={amount}
      />
      <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-24">
        <Eyebrow className="mb-3">
          Inversión minera · antecedentes y condiciones referenciales
        </Eyebrow>
        <h2 className="max-w-4xl font-serif text-[clamp(3rem,6vw,6rem)] leading-[0.94] tracking-[-0.05em]">
          Conoce el activo antes de invertir.
        </h2>
        <p className="mt-3 text-content-muted max-w-2xl text-sm">
          Explora el mapa, las evidencias y el data room de cada proyecto. El volumen de 5.000 a
          15.000 t/mes es declarado por el titular, no producción verificada. Ronda de{" "}
          {usd(ROUND.target)} en {ROUND.shares.toLocaleString("es-CL")} acciones a{" "}
          {usd(ROUND.sharePrice)}.
        </p>

        <p className="mt-3 max-w-2xl text-xs leading-relaxed text-content-muted">
          No constituye oferta pública ni garantía de rentabilidad. La inversión minera implica
          riesgo de pérdida del capital y está sujeta a verificación y contrato.
        </p>
        <dl
          className="mt-10 grid gap-y-5 border-y border-[#b7b6a9] py-5 sm:grid-cols-3 sm:gap-8"
          aria-label="Condiciones referenciales de la ronda"
        >
          {[
            {
              label: "Ronda por proyecto",
              value: usd(ROUND.target),
              note: "Monto objetivo declarado",
            },
            {
              label: "Precio por acción",
              value: usd(ROUND.sharePrice),
              note: "Condición sujeta a contrato",
            },
            {
              label: "Ticket inicial",
              value: usd(ROUND.minTicket),
              note: "Verificar mínimo por proyecto",
            },
          ].map((metric) => (
            <div
              key={metric.label}
              className="border-b border-[#b7b6a9] pb-4 last:border-b-0 sm:border-b-0 sm:pb-0"
            >
              <dt className="font-mono text-[11px] uppercase tracking-wider text-content-muted">
                {metric.label}
              </dt>
              <dd className="mt-2 font-serif text-[clamp(1.5rem,3vw,2.2rem)] leading-none tabular-nums text-content">
                {metric.value}
              </dd>
              <p className="mt-2 text-xs leading-relaxed text-content-muted">{metric.note}</p>
            </div>
          ))}
        </dl>
        <div className="mt-10 space-y-16">
          <div className="space-y-0">
            {PROJECTS.map((p, index) => (
              <article
                key={p.slug}
                className={`relative grid items-center gap-8 border-b border-[#b7b6a9] py-10 text-left lg:gap-14 ${index === 1 ? "lg:grid-cols-[0.88fr_1.12fr]" : "lg:grid-cols-[1.12fr_0.88fr]"}`}
              >
                <figure
                  className={`relative min-w-0 overflow-hidden rounded-[2rem] bg-[#101d2b] ${index === 1 ? "lg:order-2" : ""}`}
                >
                  <img
                    src={p.image}
                    alt={`Contornos catastrales archivados del área de ${p.name}`}
                    loading="lazy"
                    decoding="async"
                    className="aspect-[5/3] w-full object-contain"
                  />
                  <figcaption className="flex flex-wrap justify-between gap-2 px-5 py-4 text-[11px] text-[#c4ced8]">
                    <span>SERNAGEOMIN / SIGEX · registro catastral archivado</span>
                    <span className="font-mono text-[#e7ac82]">{p.name}</span>
                    <span className="basis-full">
                      Contexto visual, no acreditación de pertenencia o dominio. Fecha de
                      actualización no informada.
                    </span>
                  </figcaption>
                </figure>
                <div className="min-w-0">
                  <p className="mb-3 font-mono text-xs uppercase tracking-widest text-[#965b36]">
                    0{index + 1} / Proyecto ·{" "}
                    {slug === p.slug ? "Seleccionado para simular" : "Ver antecedentes"}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSlug(p.slug)}
                    disabled={!hydrated}
                    aria-pressed={slug === p.slug}
                    aria-label={`Seleccionar ${p.name} para simular inversión`}
                    className="flex min-h-11 w-full flex-wrap items-center justify-between gap-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-brand"
                  >
                    <span className="font-serif text-[clamp(2.75rem,5vw,5rem)] leading-[0.95] tracking-[-0.05em]">
                      {p.name}
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[#965b36]">
                      Ronda {usd(rounds.find((r) => r.slug === p.slug)?.target ?? ROUND.target)}
                    </span>
                  </button>
                  <div className="mt-2 text-sm text-content-muted">
                    {getTerminalProject(p.slug)?.ficha.region ?? "Ubicación por verificar"}
                  </div>
                  <div className="mt-3 font-mono text-[11px] uppercase tracking-[0.15em]">
                    Volumen declarado · 5.000–15.000 t/mes
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-content-muted">
                    {getTerminalProject(p.slug)?.ficha.stageDetail}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      to="/terminal/$slug"
                      params={{ slug: p.slug }}
                      search={{ tab: "mapa" }}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#10262b] px-5 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-brand"
                    >
                      Ver ficha y visor 3D <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/terminal/$slug"
                      params={{ slug: p.slug }}
                      search={{ tab: "dataroom" }}
                      className="inline-flex min-h-11 items-center gap-2 text-sm font-medium underline underline-offset-4 hover:text-accent-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-brand"
                    >
                      Antecedentes y data room <FileText className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                  <div className="mt-3">
                    <BookMeetingButton topic={p.slug === "losverdes" ? "losverdes" : "cholqui"}>
                      Consultar inversión
                    </BookMeetingButton>
                  </div>
                  <dl className="mt-5 grid grid-cols-2 gap-4 border-y border-[#b7b6a9] py-4 text-left sm:grid-cols-3">
                    <div>
                      <dt className="text-[10px] text-content-muted">Hectáreas directas</dt>
                      <dd className="font-mono text-sm">
                        {PROJECT_TERMS[p.slug].hectares.direct.toLocaleString("es-CL")} ha
                      </dd>
                    </div>
                    <div className="">
                      <dt className="text-[10px] text-content-muted">Valuación ref.</dt>
                      <dd className="font-mono text-sm">{usd(REFERENCE_VALUATION_USD)}</dd>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <dt className="text-[11px] text-content-muted">Entrega</dt>
                      <dd className="text-[11px] leading-tight">
                        {PROJECT_TERMS[p.slug].delivery[0]}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-1 text-[10px] text-content-muted">
                    {PROJECT_TERMS[p.slug].hectares.detail} · distrito ~
                    {PROJECT_TERMS[p.slug].hectares.district.toLocaleString("es-CL")} ha · cifras
                    declaradas por el titular
                  </div>
                  {(() => {
                    const r = rounds.find((x) => x.slug === p.slug);
                    return r ? <RoundProgress round={r} compact /> : null;
                  })()}
                  <button
                    type="button"
                    disabled={!hydrated}
                    onClick={() => {
                      setSlug(p.slug);
                      if (amount < minTicket) setAmount(ROUND.minTicket);
                      setCheckout(true);
                    }}
                    className="mt-4 inline-flex min-h-11 items-center gap-2 border border-hairline px-4 text-sm font-medium text-content hover:border-accent-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-brand disabled:opacity-40"
                  >
                    Invertir en {p.name} <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>

          <div className="mx-auto w-full max-w-4xl rounded-[2rem] bg-[#e7e1d3] p-6 sm:p-10">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-content-muted">
              <Calculator className="w-3.5 h-3.5" /> Simulación ·{" "}
              {PROJECTS.find((p) => p.slug === slug)?.name}
            </div>
            <label htmlFor="mining-invest-amount" className="block mt-5 text-sm font-medium">
              Monto a invertir (USD) · desde {usd(minTicket)}
            </label>
            <input
              id="mining-invest-amount"
              aria-describedby="mining-invest-help"
              type="number"
              min={minTicket}
              step={sharePrice}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value) || 0)}
              className="mt-2 min-h-12 w-full rounded-full border border-hairline bg-surface px-5 py-2 font-mono text-lg tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-brand"
            />
            <p id="mining-invest-help" className="mt-2 text-xs text-content-muted">
              Simulación de acciones, no orden de compra ni confirmación de disponibilidad.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[15000, 30000, 50000, 100000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAmount(v)}
                  className="min-h-10 rounded-full border border-hairline px-3 py-1.5 text-xs font-mono hover:border-accent-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-brand"
                >
                  {usd(v)}
                </button>
              ))}
            </div>
            <dl className="mt-6 grid gap-4 border-y border-hairline py-5 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-content-muted">Acciones serie preferente</dt>
                <dd className="font-serif text-3xl">{shares.toLocaleString("es-CL")}</dd>
              </div>
              <div>
                <dt className="text-xs text-content-muted">Capital de la SPV</dt>
                <dd className="font-serif text-3xl">
                  {pctOfSpvCapital(shares, totalShares).toFixed(2)} %
                </dd>
              </div>
              <div>
                <dt className="text-xs text-content-muted">De la ronda</dt>
                <dd className="font-serif text-3xl">{pct.toFixed(2)} %</dd>
              </div>
            </dl>
            <p className="mt-2 font-mono text-[11px] text-content-muted">
              Valuación de referencia {usd(REFERENCE_VALUATION_USD)} · ronda ={" "}
              {SPV_ROUND_EQUITY_PCT} % del capital
            </p>
            <div className="mt-5 border-t border-hairline pt-4">
              <div className="flex items-center justify-between text-xs text-content-muted">
                <span>Escenario hipotético anual (UF +)</span>
                <span className="font-mono">{rate} %</span>
              </div>
              <input
                type="range"
                min={15}
                max={25}
                step={1}
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
                className="mt-2 w-full accent-[var(--accent-brand)]"
                aria-label="Escenario de rentabilidad"
              />
              <dl className="mt-3 grid grid-cols-2 gap-4">
                <div>
                  <dt className="text-xs text-content-muted">Escenario mensual</dt>
                  <dd className="font-serif text-2xl">{usd(yearly / 12)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-content-muted">Escenario anual</dt>
                  <dd className="font-serif text-2xl">{usd(yearly)}</dd>
                </div>
              </dl>
            </div>
            {!valid && (
              <p className="mt-3 text-xs text-accent-brand">
                Ticket mínimo {usd(minTicket)}, máximo {usd(target)}.
              </p>
            )}
            <button
              type="button"
              disabled={!valid || !hydrated}
              onClick={emit}
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-accent-brand px-4 py-3 text-sm font-semibold text-accent-brand-contrast transition-colors hover:bg-im-cobalt-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-brand disabled:cursor-not-allowed disabled:opacity-40"
            >
              Invertir ahora <ArrowRight className="w-4 h-4" />
            </button>
            <p className="mt-3 text-[11px] text-content-muted leading-relaxed">
              Simulación referencial: escenario objetivo, no rentabilidad garantizada. No constituye
              oferta pública; la inversión minera conlleva riesgo de pérdida de capital. La emisión
              requiere registro, KYC y firma del contrato.
            </p>
          </div>
        </div>

        <ol className="mt-12 grid gap-5 border-t border-[#b7b6a9] pt-7 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <li key={s.n} className="border-b border-[#b7b6a9] pb-4">
              <div className="font-mono text-[10px] tracking-[0.2em] text-accent-brand">{s.n}</div>
              <div className="mt-2 font-serif text-lg flex items-center gap-2">
                <Check className="w-4 h-4 text-accent-brand" /> {s.t}
              </div>
              <div className="mt-1 text-xs text-content-muted">{s.d}</div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
