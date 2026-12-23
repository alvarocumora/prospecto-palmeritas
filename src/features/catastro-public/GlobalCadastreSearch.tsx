import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Search,
  ExternalLink,
  Database,
  Loader2,
  MapPin,
  List,
  Table2,
  ChevronRight,
} from "lucide-react";
import { searchGlobalCadastre } from "@/lib/cadastre.functions";
import { useLocale, fill, type Locale, type StringKey } from "@/features/marketing/i18n";
import type { CadastreCountry, CanonicalConcession, NormalizedStatus } from "@/lib/cadastre/types";

const COUNTRY_TABS: Array<{
  code: CadastreCountry;
  label: string;
  flag: string;
  inst: string;
}> = [
  { code: "CL", label: "Chile", flag: "🇨🇱", inst: "SERNAGEOMIN" },
  { code: "PE", label: "Perú", flag: "🇵🇪", inst: "INGEMMET" },
  { code: "BR", label: "Brasil", flag: "🇧🇷", inst: "ANM" },
  { code: "ZM", label: "Zambia", flag: "🇿🇲", inst: "Landfolio" },
  { code: "MW", label: "Malawi", flag: "🇲🇼", inst: "Landfolio" },
];

const STATUS_KEY: Record<NormalizedStatus, StringKey> = {
  active: "cad_status_active",
  pending: "cad_status_pending",
  extinct: "cad_status_extinct",
  unknown: "cad_status_unknown",
};

const STATUS_CLASS: Record<NormalizedStatus, string> = {
  active: "bg-emerald-500/15 text-emerald-600",
  pending: "bg-sky-500/15 text-sky-600",
  extinct: "bg-red-500/15 text-red-600",
  unknown: "bg-muted text-muted-foreground",
};

const PLACEHOLDER_KEY: Record<CadastreCountry, StringKey> = {
  CL: "cad_ph_cl",
  PE: "cad_ph_pe",
  BR: "cad_ph_br",
  ZM: "cad_ph_zm",
  MW: "cad_ph_zm",
};

/**
 * Buscador multi-país de la Capa Catastral Universal. Compartido entre
 * /catastro/global, las fichas SEO por país (/catastro/pais/$country) y la
 * landing internacional (/en). Textos vía i18n (ES/EN/PT).
 */
export function GlobalCadastreSearch({
  initialCountry = "CL",
}: {
  initialCountry?: CadastreCountry;
}) {
  const { t } = useLocale();
  const [country, setCountry] = useState<CadastreCountry>(initialCountry);
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const searchFn = useServerFn(searchGlobalCadastre);

  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["global-cadastre", country, term],
    queryFn: () => searchFn({ data: { country, q: term } }),
    enabled: term.trim().length >= 2,
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = input.trim();
    if (next === term) void refetch();
    else setTerm(next);
  };

  const countryLabel = COUNTRY_TABS.find((c) => c.code === country)?.label ?? country;

  return (
    <div>
      {/* Selector de país */}
      <div className="flex flex-wrap justify-center gap-2 mb-4">
        {COUNTRY_TABS.map((c) => (
          <button
            key={c.code}
            type="button"
            aria-pressed={country === c.code}
            onClick={() => setCountry(c.code)}
            className={`px-3 py-1.5 rounded-md border text-sm transition-colors ${
              country === c.code
                ? "border-primary bg-primary/10 text-foreground font-medium"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {c.flag} {c.label}
            <span className="ml-1.5 text-[10px] font-mono uppercase opacity-60">{c.inst}</span>
          </button>
        ))}
        <span className="px-3 py-1.5 rounded-md border border-dashed border-border text-sm text-muted-foreground/60">
          🇦🇷 Argentina · {t("cad_soon")}
        </span>
      </div>

      {/* Búsqueda */}
      <form onSubmit={onSubmit} className="flex gap-2 max-w-xl mx-auto mb-8">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            aria-label={t("cad_search_button")}
            maxLength={64}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t(PLACEHOLDER_KEY[country])}
            className="w-full pl-9 pr-3 py-2.5 rounded-md border border-border bg-background text-sm focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
        <button
          type="submit"
          disabled={input.trim().length < 2 || isFetching}
          className="px-4 py-2.5 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          {isFetching ? <Loader2 className="w-4 h-4 animate-spin" /> : t("cad_search_button")}
        </button>
      </form>

      {isError && !isFetching && (
        <div
          role="alert"
          className="rounded-md border border-hairline bg-surface p-4 text-sm text-content"
        >
          <p>{t("cad_source_unavailable")}</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-2 text-accent-brand hover:underline"
          >
            {t("cad_retry")}
          </button>
        </div>
      )}
      {isFetching && (
        <p role="status" className="text-center text-sm text-content-subtle">
          {t("cad_loading")}
        </p>
      )}
      {/* Resultados */}
      {term.length >= 2 && !isFetching && !isError && data && (
        <>
          <div className="flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground mb-2">
            <Database className="w-3 h-3" />
            {data.total} {fill(t("cad_results_source"), { inst: data.institution })}
          </div>
          {data.results.length === 0 ? (
            <div className="rounded-md border border-border p-8 text-center text-sm text-muted-foreground">
              {fill(t("cad_no_results"), { term, country: countryLabel })}
            </div>
          ) : (
            <CadastreResults key={`${country}:${term}`} results={data.results} />
          )}
        </>
      )}
    </div>
  );
}

function CadastreResults({ results }: { results: CanonicalConcession[] }) {
  const { t, locale } = useLocale();
  const [mode, setMode] = useState<"explore" | "table">("explore");
  const [selectedCode, setSelectedCode] = useState(results[0]?.code);
  const selected = results.find((r) => r.code === selectedCode) ?? results[0];
  if (!selected) return null;
  return (
    <section className="min-w-0 text-left" aria-label={t("cad_explore")}>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setMode("explore")}
          aria-pressed={mode === "explore"}
          className={`inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm ${mode === "explore" ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          <List className="h-4 w-4" aria-hidden="true" /> {t("cad_explore")}
        </button>
        <button
          type="button"
          onClick={() => setMode("table")}
          aria-pressed={mode === "table"}
          className={`inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm ${mode === "table" ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          <Table2 className="h-4 w-4" aria-hidden="true" /> {t("cad_table")}
        </button>
      </div>
      {mode === "table" ? (
        <CadastreTable results={results} />
      ) : (
        <div className="grid min-w-0 border-y border-hairline lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="min-w-0 border-b border-hairline lg:border-b-0 lg:border-r">
            <h3 className="px-4 py-3 text-xs font-mono uppercase tracking-widest text-muted-foreground">
              {t("cad_results_list")}
            </h3>
            <ul className="max-h-64 overflow-y-auto lg:max-h-[34rem]">
              {results.map((r) => (
                <li key={`${r.country}-${r.code}`} className="border-t border-hairline">
                  <button
                    type="button"
                    aria-pressed={r === selected}
                    onClick={() => setSelectedCode(r.code)}
                    className={`flex w-full items-start gap-2 border-l-4 p-4 text-left transition-colors ${r === selected ? "border-primary bg-primary/10" : "border-transparent hover:bg-accent/30"}`}
                  >
                    <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">{r.code}</span>
                        <StatusBadge record={r} />
                      </div>
                      <div className="text-base font-semibold leading-tight text-content">
                        {r.name ?? r.code}
                      </div>
                      <div className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{r.location ?? t("cad_unreported")}</span>
                      </div>
                    </div>
                    <ChevronRight
                      className="mt-2 h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <article
            aria-label={t("cad_selected")}
            className="min-w-0 bg-surface p-5 sm:p-7 [overflow-wrap:anywhere]"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono uppercase tracking-wider text-muted-foreground">
              <span>{selected.country}</span>
              <span aria-hidden="true">·</span>
              <span>{selected.source}</span>
            </div>
            <h3 className="mt-3 text-2xl font-semibold tracking-tight text-content sm:text-4xl">
              {selected.name ?? selected.code}
            </h3>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span className="font-mono text-sm text-muted-foreground">{selected.code}</span>
              <StatusBadge record={selected} />
            </div>
            <div className="mt-5 grid gap-4 border-y border-hairline py-5 sm:grid-cols-2">
              <div>
                <div className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                  {t("cad_col_hectares")}
                </div>
                <div className="mt-1 text-3xl font-semibold tracking-tight text-content">
                  {selected.areaHa != null ? selected.areaHa.toLocaleString("es-CL") : "—"}
                  {selected.areaHa != null && <span className="ml-1 text-sm font-normal">ha</span>}
                </div>
              </div>
              <div>
                <div className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                  {t("cad_col_location")}
                </div>
                <div className="mt-2 flex items-start gap-2 text-sm text-content">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  {selected.location ?? t("cad_unreported")}
                </div>
              </div>
            </div>
            <dl className="divide-y divide-hairline text-sm">
              <DetailRow label={t("cad_col_holder")}>
                {selected.holder ?? "—"}
                {selected.holderTaxId && (
                  <div className="font-mono text-xs text-muted-foreground">
                    {selected.holderTaxId}
                  </div>
                )}
              </DetailRow>
              <DetailRow label={t("cad_type")}>{selected.type ?? "—"}</DetailRow>
              <DetailRow label={t("cad_commodity")}>{selected.commodity ?? "—"}</DetailRow>
              <DetailRow label={t("cad_raw_status")}>{selected.status ?? "—"}</DetailRow>
              <DetailRow label={t("cad_expires")}>{formatExpiry(selected, locale)}</DetailRow>
            </dl>
            <div className="mt-5 border-t border-hairline pt-4">
              {selected.country === "CL" ? (
                <Link
                  to="/catastro/c/$code"
                  params={{ code: selected.code }}
                  className="inline-flex min-h-11 items-center gap-2 bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
                >
                  {t("cad_view_record")} <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : selected.sourceUrl ? (
                <a
                  href={selected.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
                >
                  {t("cad_official_source")} <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              ) : (
                <p className="text-sm text-muted-foreground">{t("cad_unreported")}</p>
              )}
            </div>
          </article>
        </div>
      )}
    </section>
  );
}

const DATE_LOCALE: Record<Locale, string> = { es: "es-CL", en: "en-US", pt: "pt-BR" };

function formatExpiry(record: CanonicalConcession, locale: Locale) {
  const raw = record.expiresAt?.trim();
  if (!raw) return "—";
  // Chile exposes epoch milliseconds; Landfolio gives ISO. Preserve other source text.
  const value =
    record.country === "CL" && /^-?\d+$/.test(raw)
      ? new Date(Number(raw))
      : /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(raw)
        ? new Date(raw)
        : null;
  if (!value || Number.isNaN(value.getTime())) return raw;
  return new Intl.DateTimeFormat(DATE_LOCALE[locale], {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(value);
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-content">{children}</dd>
    </div>
  );
}

function StatusBadge({ record }: { record: CanonicalConcession }) {
  const { t } = useLocale();
  return (
    <span
      className={`text-[10px] uppercase px-1.5 py-0.5 rounded ${STATUS_CLASS[record.statusNormalized]}`}
      title={record.status ?? undefined}
    >
      {t(STATUS_KEY[record.statusNormalized])}
    </span>
  );
}

function CadastreTable({ results }: { results: CanonicalConcession[] }) {
  const { t } = useLocale();
  return (
    <div className="max-w-full overflow-x-auto rounded-md border border-border">
      <table className="w-full min-w-[42rem] text-xs">
        <thead className="text-left text-muted-foreground uppercase tracking-wider text-[10px] bg-bg-secondary/40 border-b border-border">
          <tr>
            <th className="py-2 px-3">{t("cad_col_concession")}</th>
            <th className="py-2 px-2">{t("cad_col_holder")}</th>
            <th className="py-2 px-2 text-right">{t("cad_col_hectares")}</th>
            <th className="py-2 px-2">{t("cad_col_status")}</th>
            <th className="py-2 px-2">{t("cad_col_location")}</th>
            <th className="py-2 px-3 text-right">{t("cad_col_record")}</th>
          </tr>
        </thead>
        <tbody>
          {results.map((r) => (
            <tr
              key={`${r.country}-${r.code}`}
              className="border-b border-border last:border-0 hover:bg-accent/30"
            >
              <td className="py-2 px-3">
                <div className="font-medium">{r.name ?? r.code}</div>
                <div className="font-mono text-[10px] text-muted-foreground">
                  {r.name ? r.code : (r.commodity ?? "")}
                  {r.name && r.commodity ? ` · ${r.commodity}` : ""}
                </div>
              </td>
              <td className="py-2 px-2">
                <div className="max-w-[220px] truncate">{r.holder ?? "—"}</div>
                {r.holderTaxId && (
                  <div className="font-mono text-[10px] text-muted-foreground">{r.holderTaxId}</div>
                )}
              </td>
              <td className="py-2 px-2 text-right">
                {r.areaHa != null ? r.areaHa.toLocaleString("es-CL") : "—"}
              </td>
              <td className="py-2 px-2">
                <span
                  className={`text-[10px] uppercase px-1.5 py-0.5 rounded ${STATUS_CLASS[r.statusNormalized]}`}
                  title={r.status ?? undefined}
                >
                  {t(STATUS_KEY[r.statusNormalized])}
                </span>
              </td>
              <td className="py-2 px-2 text-muted-foreground">{r.location ?? "—"}</td>
              <td className="py-2 px-3 text-right">
                {r.country === "CL" ? (
                  <Link
                    to="/catastro/c/$code"
                    params={{ code: r.code }}
                    className="text-primary hover:underline"
                  >
                    {t("cad_view_record")}
                  </Link>
                ) : r.sourceUrl ? (
                  <a
                    href={r.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline inline-flex items-center gap-0.5"
                  >
                    {r.source.split(" ")[0]} <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
