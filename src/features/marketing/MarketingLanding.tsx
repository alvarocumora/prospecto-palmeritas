import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowRight,
  Search,
  Building2,
  FileText,
  Check,
  HardHat,
  Truck,
  QrCode,
} from "lucide-react";
import { searchConcessions } from "@/lib/catastroPublic.functions";
import { MarketingHeader, MarketingFooter } from "@/features/marketing/MarketingShell";
import { Eyebrow } from "@/components/brand";
import colateralCover from "@/assets/colateral/cover-maule.jpg";
import hualaneSat from "@/assets/colateral/hualane-satelite.jpg";
import velValle from "@/assets/colateral/vel-valle.jpg";
import { HeroGeospatial } from "@/features/marketing/HeroGeospatial";
import { MiningInvestShowcase } from "@/features/marketing/MiningInvestShowcase";
import { products } from "@/features/marketing/products";
import cholquiArchive from "@/assets/cholqui-cadastre-thumbnail.svg";
import { CollateralDownloadButtons } from "@/features/investor/CollateralDownloadButtons";
import { InvestorDeckEntry } from "@/features/marketing/deck/InvestorDeckEntry";
import { LegalMiningServices } from "@/features/marketing/LegalMiningServices";

/**
 * Portada = embudo de captura con dos puertas:
 *  A) Inversionistas → programa con colateral inmobiliario (simular + memorándum + lead).
 *  B) Clientes de catastro → búsqueda directa de concesiones → ficha → plan.
 * Todo lo técnico (visores, 3D, terminal) vive dentro de GeoTerminal, no en la portada.
 */
export function MarketingLanding() {
  return (
    <div className="brand-light relative min-h-screen bg-surface text-content">
      <MarketingHeader atlas />

      <HeroGeospatial />

      <section id="catastro" className="scroll-mt-8 bg-[#f2efe5] text-[#10262b]">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-24">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-[#b7b6a9] pb-4 text-xs text-[#59685f]">
            <span className="font-mono uppercase tracking-[0.22em] text-[#965b36]">
              01 / Catastro como servicio
            </span>
            <span>Fuentes oficiales y declaradas · documentos y evidencia trazables</span>
          </div>
          <div className="mt-10 grid gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
            <div>
              <h2 className="max-w-2xl font-serif text-[clamp(3.1rem,6vw,6.2rem)] leading-[0.91] tracking-[-0.05em]">
                Busca, consulta
                <br />
                <span className="italic text-[#965b36]">y monitorea.</span>
              </h2>
              <p className="mt-6 max-w-lg text-base leading-relaxed text-[#46574e]">
                Busca por titular, RUT, nombre o comuna. Investiga concesiones y abre sus fichas
                desde el mapa nacional.
              </p>
              <CatastroQuickSearch />
              <Link
                to="/catastro/mapa"
                className="mt-6 inline-flex min-h-12 items-center gap-3 rounded-full bg-[#10262b] px-6 text-sm font-semibold text-white hover:bg-[#244f51]"
              >
                <span>Explorar mapa nacional</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="lg:pt-6">
              <p className="font-mono text-xs uppercase tracking-wider text-[#965b36]">Servicios</p>
              <div className="mt-3 divide-y divide-[#b7b6a9] border-y border-[#b7b6a9]">
                {[
                  {
                    n: "Gratis",
                    d: "Búsqueda y ficha básica",
                    f: ["Titular y estado", "Mapa nacional", "Superficie y comuna"],
                  },
                  {
                    n: "Pro",
                    d: "Para operadores y abogados",
                    f: ["Alertas de vencimiento", "Fichas PDF", "Capas satelitales"],
                  },
                  {
                    n: "Empresa",
                    d: "Due diligence y equipos",
                    f: ["Terreno 3D y geofísica", "Informes técnicos", "Usuarios múltiples"],
                  },
                ].map((p) => (
                  <div key={p.n} className="grid gap-2 py-5 sm:grid-cols-[8rem_1fr]">
                    <h3 className="font-serif text-3xl">{p.n}</h3>
                    <div>
                      <p className="text-sm font-medium">{p.d}</p>
                      <p className="mt-1 text-xs leading-relaxed text-[#59685f]">
                        {p.f.join(" · ")}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-5 flex flex-wrap gap-4">
                <Link
                  to="/catastro/precios"
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4"
                >
                  Ver planes <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/contacto"
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4"
                >
                  Solicitar demo <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
          <p className="mt-12 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-[#59685f]">
            <span className="flex items-center gap-2">
              <Check className="size-4 text-[#965b36]" aria-hidden="true" /> Estado de evidencia por
              proyecto
            </span>
            <span className="flex items-center gap-2">
              <Check className="size-4 text-[#965b36]" aria-hidden="true" /> Informes y riesgos
              identificados
            </span>
          </p>
        </div>
      </section>
      <section className="bg-[#10262b] text-[#f2efe5]">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-12 sm:px-8 lg:flex-row lg:items-end lg:justify-between lg:py-16">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.22em] text-[#e4a77c]">
              02 / Investor Terminal
            </p>
            <h2 className="mt-3 max-w-3xl font-serif text-[clamp(2.7rem,5.4vw,5.5rem)] leading-[0.94] tracking-[-0.045em]">
              El activo detrás
              <br className="hidden sm:block" /> de la oportunidad.
            </h2>
            <p className="mt-4 max-w-xl text-sm text-[#c6d5d0]">
              Rondas de cobre desde USD 15.000; condiciones referenciales sujetas a verificación y
              contrato.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              to="/inversion/terminal"
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#f2efe5] px-5 text-sm font-semibold text-[#10262b] hover:bg-[#e4a77c]"
            >
              Abrir Investor Terminal <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              to="/catastro/mapa"
              className="inline-flex min-h-12 items-center gap-2 text-sm font-medium text-[#e4a77c] hover:underline"
            >
              Catastro en vivo <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <MiningInvestShowcase />
      <InvestorDeckEntry />

      <AppLaunchSection />

      {/* 2. INVERSIONISTAS */}
      <section id="colateral" className="border-b border-hairline">
        <div className="max-w-6xl mx-auto px-5 py-16 sm:py-20 grid lg:grid-cols-[1.1fr_1fr] gap-10 items-center">
          <div>
            <Eyebrow className="mb-3">Inversionistas</Eyebrow>
            <h2 className="font-serif text-3xl md:text-4xl leading-tight">
              Tu inversión, garantizada por una parcela inscrita.
            </h2>
            <ol className="mt-6 space-y-3 text-sm">
              {[
                "Simula el monto y plazo: ves tu interés mensual al instante.",
                "Descarga el memorándum ejecutivo con las condiciones.",
                "Deja tus datos: un asesor te contacta y abre la sala de documentos.",
              ].map((s, i) => (
                <li key={s} className="flex gap-3">
                  <span className="font-mono text-accent-brand">0{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
            <div className="mt-6 grid grid-cols-3 gap-px bg-hairline border border-hairline">
              {[
                { v: "UF + 25 %", l: "Tasa anual" },
                { v: "$312.500", l: "Interés/mes por $15 MM" },
                { v: "Maule", l: "Hualañé · Licantén" },
              ].map((k) => (
                <div key={k.l} className="bg-surface px-4 py-4">
                  <div className="font-mono text-lg">{k.v}</div>
                  <div className="text-[10px] font-mono uppercase tracking-widest text-content-muted mt-1">
                    {k.l}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6">
              <Link
                to="/inversion-colateral"
                className="inline-flex items-center gap-2 h-11 px-5 bg-content text-surface text-[11px] font-semibold uppercase tracking-[0.2em] rounded-sm hover:bg-accent-brand transition-colors"
              >
                Simular y solicitar contacto <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <CollateralDownloadButtons className="mt-3" />
            <p className="mt-4 text-[11px] text-content-muted">
              Tasa pactada por contrato, no proyección minera. No constituye oferta pública de
              valores.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <figure className="col-span-2 relative">
              <img
                src={hualaneSat}
                alt="Vista satelital Hualañé"
                loading="lazy"
                className="w-full h-64 object-cover border border-hairline"
              />
              <figcaption className="absolute left-2 top-2 bg-surface/90 px-2 py-1 font-mono text-[9px] uppercase tracking-widest">
                Imagen real · satelital
              </figcaption>
            </figure>
            {[
              { s: velValle, l: "Valle · referencial" },
              { s: colateralCover, l: "Maule · ilustrativa" },
            ].map((x) => (
              <figure key={x.l} className="relative">
                <img
                  src={x.s}
                  alt={x.l}
                  loading="lazy"
                  className="w-full h-36 object-cover border border-hairline"
                />
                <figcaption className="absolute left-2 top-2 bg-surface/90 px-2 py-1 font-mono text-[9px] uppercase tracking-widest">
                  {x.l}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <LegalMiningServices />

      {/* 4. CIERRE */}
      <section className="border-b border-hairline">
        <div className="max-w-6xl mx-auto px-5 py-14 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <h2 className="font-serif text-2xl md:text-3xl">¿Ya eres cliente?</h2>
            <p className="text-content-muted text-sm mt-1">
              Entra a tu terminal: proyectos, catastro, documentos y reportes en un solo lugar.
            </p>
          </div>
          <Link
            to="/auth"
            className="inline-flex items-center gap-2 h-11 px-5 border border-content text-[11px] font-semibold uppercase tracking-[0.2em] rounded-sm hover:bg-content hover:text-surface transition-colors"
          >
            <FileText className="w-4 h-4" /> Acceso clientes
          </Link>
        </div>
      </section>

      <MarketingFooter />
    </div>
  );
}

/**
 * Both app routes remain public information pages; neither promises general
 * store availability nor directs visitors to private TestFlight invite links.
 */
function AppLaunchSection() {
  return (
    <section
      id="apps"
      aria-labelledby="apps-heading"
      className="scroll-mt-8 bg-[#f2efe5] text-[#10262b]"
    >
      <div className="mx-auto max-w-7xl px-5 pb-10 pt-16 sm:px-8 lg:pt-24">
        <p className="font-mono text-xs uppercase tracking-[0.22em] text-[#965b36]">
          03 / Veta · Lanzamiento en preparación
        </p>
        <div className="mt-5 grid items-end gap-5 lg:grid-cols-[1.2fr_0.8fr]">
          <h2
            id="apps-heading"
            className="font-serif text-[clamp(3.2rem,6.5vw,6.5rem)] leading-[0.91] tracking-[-0.05em]"
          >
            Dos apps.
            <br />
            <span className="italic text-[#965b36]">Una visión minera.</span>
          </h2>
          <p className="max-w-md text-base leading-relaxed text-[#46574e]">
            Aplicaciones separadas, en pruebas mediante TestFlight por invitación. Disponibilidad
            pública por confirmar.
          </p>
        </div>
      </div>
      <article className="relative isolate overflow-hidden bg-[#302318] text-[#ffecd5]">
        <div
          className="absolute inset-y-0 right-0 w-full bg-[radial-gradient(ellipse_at_85%_50%,#8e5028_0%,#302318_68%)] opacity-70"
          aria-hidden="true"
        />
        <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-5 py-12 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:py-16">
          <div>
            <div className="flex items-center gap-4">
              <img
                src={products.veta.logo}
                alt="Logo oficial de Veta Catastro"
                width={128}
                height={128}
                loading="lazy"
                decoding="async"
                className="size-24 rounded-[22%] shadow-[0_12px_35px_rgba(0,0,0,0.35)] sm:size-28"
              />
              <span className="font-mono text-xs uppercase tracking-wider text-[#e4a77c]">
                Exploración / catastro
              </span>
            </div>
            <h3 className="mt-6 font-serif text-[clamp(3rem,5.5vw,5.6rem)] leading-[0.9] tracking-[-0.05em]">
              Veta
              <br />
              Catastro
            </h3>
            <p className="mt-5 max-w-md text-base text-[#eed7c3]">
              Del mapa a la libreta. Concesiones, GPS puntual, estaciones geológicas y trabajo sin
              señal dentro del área descargada.
            </p>
            <Link
              to="/veta"
              className="mt-6 inline-flex min-h-12 items-center gap-3 rounded-full bg-[#ffecd5] px-6 text-sm font-semibold text-[#302318] hover:bg-[#e4a77c] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              Conocer Veta Catastro <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <figure className="relative max-w-2xl">
            <img
              src={cholquiArchive}
              alt="Contornos catastrales archivados de Cholqui"
              loading="lazy"
              decoding="async"
              className="w-full rounded-[2rem]"
            />
            <figcaption className="mt-3 text-xs leading-relaxed text-[#eed7c3]">
              Catastro web · SERNAGEOMIN/SIGEX archivado; no captura de la app ni acreditación de
              dominio. Fecha no informada.
            </figcaption>
          </figure>
        </div>
      </article>
      <article className="bg-[#063e40] text-[#ffefd5]">
        <div className="mx-auto flex max-w-7xl flex-col gap-8 px-5 py-12 sm:px-8 lg:flex-row-reverse lg:items-center lg:justify-between lg:py-16">
          <div className="max-w-xl lg:w-[48%]">
            <img
              src={products.faena.logo}
              alt="Logo oficial de Veta Field"
              width={128}
              height={128}
              loading="lazy"
              decoding="async"
              className="size-24 rounded-[22%] ring-1 ring-white/20 shadow-lg sm:size-28"
            />
            <p className="mt-6 font-mono text-xs uppercase tracking-wider text-[#70e4db]">
              Operación / despacho
            </p>
            <h3 className="mt-2 font-serif text-[clamp(3.6rem,7vw,7rem)] leading-[0.9] tracking-[-0.06em]">
              Veta Field
            </h3>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-[#d5eeeb]">
              Del turno a la planta. Registros de faena, producción y despacho; recepción QR según
              piloto y última posición reportada.
            </p>
            <Link
              to="/faena"
              className="mt-6 inline-flex min-h-12 items-center gap-3 rounded-full bg-[#70e4db] px-6 text-sm font-semibold text-[#063e40] hover:bg-[#b3f2ed] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              Conocer Veta Field <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="max-w-2xl flex-1">
            <p className="font-mono text-xs uppercase tracking-wider text-[#70e4db]">
              Flujo de piloto · esquema funcional
            </p>
            <div className="mt-8 flex flex-wrap items-start gap-4 sm:gap-8">
              {[
                { Icon: HardHat, title: "Turno" },
                { Icon: Truck, title: "Despacho" },
                { Icon: QrCode, title: "Recepción QR" },
              ].map(({ Icon, title }, index) => (
                <div key={title} className="flex flex-1 flex-col gap-3 min-w-[5.5rem]">
                  <span className="inline-flex size-16 items-center justify-center rounded-full bg-[#0b5352] text-[#70e4db] ring-1 ring-[#70e4db]/60 sm:size-24">
                    <Icon className="size-7 sm:size-9" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-mono text-[10px] text-[#70e4db]">0{index + 1}</p>
                    <p className="text-sm font-medium sm:text-lg">{title}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-6 text-xs text-[#b5d4d2]">
              Esquema de funciones, no captura ni datos de una faena real. Sin seguimiento GPS
              continuo.
            </p>
          </div>
        </div>
      </article>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-5 text-sm text-[#46574e] sm:px-8">
        <p>Solicita acceso al piloto o aviso de disponibilidad desde cada ficha.</p>
        <Link
          to="/legal/privacidad"
          hash="veta-field"
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          Aviso de privacidad de Veta Field
        </Link>
      </div>
    </section>
  );
}

function DoorCard(props: {
  image: string;
  icon: React.ReactNode;
  tag: string;
  title: string;
  body: string;
  cta: string;
  to?: "/inversion-colateral";
  href?: string;
}) {
  const inner = (
    <>
      <div className="h-36 -mx-6 -mt-6 mb-5 overflow-hidden">
        <img
          src={props.image}
          alt=""
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
      </div>
      <div className="flex items-center gap-2 text-accent-brand">
        {props.icon}
        <span className="text-[10px] font-mono uppercase tracking-[0.2em]">{props.tag}</span>
      </div>
      <h3 className="mt-3 font-serif text-2xl">{props.title}</h3>
      <p className="mt-2 text-sm text-content-muted">{props.body}</p>
      <span className="mt-5 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] group-hover:text-accent-brand">
        {props.cta}{" "}
        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
      </span>
    </>
  );
  const cls =
    "group block overflow-hidden bg-surface text-content p-6 border border-hairline hover:border-accent-brand transition-colors";
  return props.to ? (
    <Link to={props.to} className={cls}>
      {inner}
    </Link>
  ) : (
    <a href={props.href} className={cls}>
      {inner}
    </a>
  );
}

function CatastroQuickSearch() {
  const [q, setQ] = useState("");
  const search = useServerFn(searchConcessions);
  const m = useMutation({
    mutationFn: (term: string) => search({ data: { q: term, limit: 6 } }),
  });

  return (
    <div className="mt-6 max-w-2xl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim().length >= 2) m.mutate(q.trim());
        }}
        className="flex items-center gap-2 rounded-full bg-white p-1.5 ring-1 ring-[#b7b6a9]"
      >
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-content-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ej: Esperanza, Codelco, Illapel…"
            aria-label="Buscar concesión"
            className="h-12 w-full rounded-full bg-transparent pl-10 pr-3 text-sm focus-visible:outline-2 focus-visible:outline-[#965b36]"
          />
        </div>
        <button
          type="submit"
          disabled={m.isPending || q.trim().length < 2}
          className="h-12 shrink-0 rounded-full bg-[#10262b] px-4 text-[11px] font-semibold uppercase tracking-wider text-white disabled:opacity-50 sm:px-6"
        >
          {m.isPending ? "Buscando…" : "Buscar"}
        </button>
      </form>
      {m.isError && (
        <p className="mt-3 text-xs text-content-muted">
          No pudimos consultar ahora. Intenta de nuevo.
        </p>
      )}
      {m.data && (
        <div className="mt-4 border border-hairline">
          {m.data.results.length === 0 ? (
            <div className="p-4 text-sm text-content-muted">
              Sin resultados. Prueba en el{" "}
              <Link to="/catastro/mapa" className="underline text-accent-brand">
                mapa nacional
              </Link>
              .
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {m.data.results.map((r) => (
                <li key={r.code}>
                  <Link
                    to="/catastro/c/$code"
                    params={{ code: r.code }}
                    className="flex items-start gap-3 p-3 hover:bg-surface-2 text-sm"
                  >
                    <Building2 className="w-4 h-4 mt-0.5 text-accent-brand shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold truncate">{r.name ?? r.code}</div>
                      <div className="text-xs text-content-muted truncate">
                        {r.holder ?? "—"} · {r.commune ?? r.region ?? ""}
                        {r.area_ha ? ` · ${r.area_ha.toLocaleString("es-CL")} ha` : ""}
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-content-muted mt-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
