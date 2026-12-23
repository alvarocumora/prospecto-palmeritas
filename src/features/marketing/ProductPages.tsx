import type { ReactNode } from "react";
import {
  ArrowDown,
  Smartphone,
  ArrowRight,
  MapPin,
  HardHat,
  Truck,
  QrCode,
  ClipboardList,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import catastroPreview from "@/assets/cholqui-cadastre-thumbnail.svg";
import { AppShell } from "@/components/shell/AppShell";
import { BrandButton, Eyebrow } from "@/components/brand";
import { ContactForm } from "./ContactForm";
import { products, type Product } from "./products";

function ProductPage({
  product,
  action,
  children,
}: {
  product: Product;
  action: ReactNode;
  children: ReactNode;
}) {
  const { name, status, description, logo, heading, steps } = products[product];
  const field = product === "faena";
  return (
    <AppShell variant="marketing">
      <div className="text-content [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-4 [&_:focus-visible]:outline-accent-brand">
        <section
          className={
            field
              ? "relative isolate overflow-hidden bg-[#063e40] text-[#ffefd5]"
              : "relative isolate overflow-hidden bg-[#211b16] text-[#f7e9d7]"
          }
        >
          <div
            aria-hidden="true"
            className={
              field
                ? "pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_45%,#12605f_0%,#063e40_68%)]"
                : "pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_45%,#503620_0%,#211b16_68%)]"
            }
          />
          <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 md:grid-cols-[0.84fr_1.16fr] lg:gap-16 lg:py-24">
            <div className="min-w-0">
              <div className="flex items-center gap-4">
                <img
                  src={logo}
                  alt={`Logo oficial de ${name}`}
                  width={96}
                  height={96}
                  decoding="async"
                  className="size-20 shrink-0 rounded-[22%] border border-white/20 shadow-lg sm:size-24"
                />
                <Eyebrow className={field ? "!text-[#70e4db]" : "!text-[#edb68e]"}>
                  {status} · TestFlight por invitación
                </Eyebrow>
              </div>
              <h1 className="mt-7 font-serif text-[clamp(3.7rem,7.6vw,7.8rem)] leading-[0.86] tracking-[-0.06em]">
                {name}
              </h1>
              <p
                className={
                  field
                    ? "mt-3 text-lg font-medium text-[#70e4db]"
                    : "mt-3 text-lg font-medium text-[#edb68e]"
                }
              >
                {field
                  ? "El control de faena, del turno a la planta."
                  : "Tu libreta geológica, desde el mapa."}
              </p>
              <p
                className={
                  field
                    ? "mb-6 mt-4 text-base leading-relaxed text-[#d5eeeb]"
                    : "mb-6 mt-4 text-base leading-relaxed text-[#e2d2c1]"
                }
              >
                {description}
              </p>
              {action}
            </div>
            {field ? (
              <figure className="relative px-1 py-4 sm:px-8">
                <figcaption className="mb-7 flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[#70e4db]">
                  <ClipboardList className="size-4" aria-hidden="true" /> Flujo funcional · esquema
                  del piloto
                </figcaption>
                <ol className="relative space-y-1 border-l border-[#70e4db]/50 pl-7">
                  {[
                    {
                      icon: HardHat,
                      title: "Turno / equipo",
                      desc: "Registros y hallazgos de la jornada",
                    },
                    {
                      icon: ClipboardList,
                      title: "Producción",
                      desc: "Labores y cantidad declarada",
                    },
                    {
                      icon: Truck,
                      title: "Despacho",
                      desc: "Camión, viaje, última posición reportada",
                    },
                    {
                      icon: QrCode,
                      title: "Recepción en planta",
                      desc: "Identificación QR donde el piloto esté habilitado",
                    },
                  ].map(({ icon: Icon, title, desc }, index) => (
                    <li key={title} className="relative flex items-center gap-5 py-4">
                      <span
                        className="absolute -left-[33px] size-2.5 rounded-full bg-[#70e4db]"
                        aria-hidden="true"
                      />
                      <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-[#0b5352] text-[#70e4db] ring-1 ring-[#70e4db]/60">
                        <Icon className="size-7" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="font-mono text-[10px] text-[#70e4db]">0{index + 1}</p>
                        <p className="font-serif text-2xl font-medium">{title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-[#d5eeeb]">{desc}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <p className="mt-4 text-xs text-[#b5d4d2]">
                  Esquema ilustrativo de funciones, no captura ni datos de una faena real. Sin
                  seguimiento GPS continuo.
                </p>
              </figure>
            ) : (
              <figure className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#72503a] py-3 font-mono text-xs uppercase text-[#edb68e]">
                  <span className="flex items-center gap-2">
                    <MapPin className="size-4" aria-hidden="true" /> Catastro web · Cholqui
                  </span>
                  <span>Mapa de referencia</span>
                </div>
                <img
                  src={catastroPreview}
                  alt="Contornos catastrales archivados de Cholqui"
                  className="mt-3 w-full rounded-[2rem] object-contain"
                />
                <figcaption className="mt-3 text-xs leading-relaxed text-[#e2d2c1]">
                  SERNAGEOMIN / SIGEX · registro archivado, no captura de la app ni acreditación de
                  dominio. Fecha no informada.
                  <Link
                    to="/catastro/mapa"
                    className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#edb68e] hover:underline"
                  >
                    Probar el catastro web <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </figcaption>
              </figure>
            )}
          </div>
        </section>
        <div className="mx-auto max-w-7xl px-5 py-14 lg:py-20">
          <div className="grid gap-6 md:grid-cols-[0.65fr_1fr]">
            <div>
              <Eyebrow>{field ? "Operación" : "Exploración"}</Eyebrow>
              <h2 className="mt-3 font-serif text-[clamp(2.7rem,5vw,5rem)] leading-[0.94] tracking-[-0.05em]">
                {heading}
              </h2>
              <p className="mt-3 text-sm text-content-muted">
                Funciones para conocer durante el piloto, según las condiciones de acceso y
                conectividad.
              </p>
            </div>
            <ol className="mb-10 divide-y divide-hairline border-y border-hairline">
              {steps.map(([title, body], index) => (
                <li key={title} className="flex items-start gap-5 py-5">
                  <span aria-hidden="true" className="font-mono text-sm text-accent-brand">
                    0{index + 1}
                  </span>
                  <div>
                    <h3 className="text-xl font-medium">{title}</h3>
                    <p className="mt-2 text-sm leading-relaxed">{body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <nav
            aria-label="Servicios GeoCapitals"
            className="mb-7 flex flex-wrap gap-4 border-t border-hairline pt-3 text-sm font-medium"
          >
            <Link
              to="/catastro/mapa"
              className="inline-flex min-h-11 items-center gap-2 hover:underline"
            >
              Catastro web <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              to="/catastro/precios"
              className="inline-flex min-h-11 items-center gap-2 hover:underline"
            >
              Planes y servicios <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              to="/inversion/terminal"
              className="inline-flex min-h-11 items-center gap-2 hover:underline"
            >
              Inversiones <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </nav>
          {children}
        </div>
      </div>
    </AppShell>
  );
}

export function VetaPage() {
  return (
    <ProductPage
      product="veta"
      action={
        <>
          <BrandButton asChild className="rounded-full">
            <a href="#piloto">
              Solicitar acceso al piloto <ArrowDown aria-hidden="true" />
            </a>
          </BrandButton>
          <p className="mt-3 text-sm text-[#e2d2c1]">¿Ya tienes la app instalada?</p>
          {/* Registered URL scheme in geominera-explorer/expo/app.json. */}
          <a
            href="p62694717221643de913019e7018fdbc3://"
            className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#e7ac82] underline underline-offset-4"
          >
            <Smartphone className="size-4" aria-hidden="true" /> Abrir Veta en mi teléfono
          </a>
        </>
      }
    >
      <section
        id="piloto"
        tabIndex={-1}
        aria-labelledby="pilot-title"
        className="mb-8 scroll-mt-24 border border-hairline bg-accent-brand-subtle/50 p-4 md:p-10 grid lg:grid-cols-2 gap-8"
      >
        <div className="space-y-4 leading-relaxed">
          <Eyebrow>Registro de interés</Eyebrow>
          <h2 id="pilot-title" className="brand-display text-3xl">
            Prueba Veta Catastro en terreno
          </h2>
          <p>
            Solicita una invitación al piloto o un aviso de disponibilidad pública. Cuéntanos qué
            necesitas explorar y con qué equipo trabajas.
          </p>
          <p className="text-sm text-content-muted">
            Enviar tu interés no garantiza acceso inmediato. El equipo revisará tu mensaje.
          </p>
          <a
            href="/legal/privacidad"
            className="inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4"
          >
            Aviso de privacidad <ArrowRight className="size-4" aria-hidden="true" />
          </a>
        </div>
        <ContactForm
          source="veta-catastro-piloto"
          defaultRole="other"
          defaultMessage="Me interesa participar en el piloto de Veta Catastro o recibir un aviso de disponibilidad."
        />
      </section>
      <section className="rounded-xl bg-accent-brand-subtle/50 p-6 md:p-10 grid md:grid-cols-2 gap-6 leading-relaxed">
        <div>
          <h2 className="brand-display text-3xl mb-4">Antes de perder la señal</h2>
          <p>
            Guarda un área de 5, 10 o 20 km de lado y comprueba que la descarga esté completa.
            Dentro del área podrás ubicarte con el GPS y consultar la cuadrícula y la imagen
            satelital.
          </p>
        </div>
        <div className="space-y-4">
          <p>
            <strong>Imagen sin señal.</strong> Veta guarda imágenes Sentinel-2 de 2016, de 10 m por
            píxel. Sirven para orientarse y tienen menos detalle que la vista de Esri en línea.
          </p>
          <p>
            <strong>Concesiones.</strong> La copia del catastro público es referencial y refleja la
            fecha de descarga. Según la cobertura y la respuesta del servicio, puede estar
            incompleta o faltar para esa zona.
          </p>
        </div>
      </section>
    </ProductPage>
  );
}

export function FaenaPage() {
  return (
    <ProductPage
      product="faena"
      action={
        <>
          <a
            href="#piloto"
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#70e4db] px-6 py-3 text-sm font-semibold text-[#063e40] hover:bg-[#b3f2ed]"
          >
            Solicitar acceso al piloto <ArrowDown className="size-4" aria-hidden="true" />
          </a>
          <p className="mt-3 text-sm text-[#d5eeeb]">¿Ya tienes Veta Field instalada?</p>
          <a
            href="p238564150f1447c5a3d9f3439c755cfd://"
            className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#70e4db] underline underline-offset-4"
          >
            <Smartphone className="size-4" aria-hidden="true" /> Abrir Veta Field en mi teléfono
          </a>
        </>
      }
    >
      <section
        id="piloto"
        tabIndex={-1}
        aria-labelledby="pilot-title"
        className="scroll-mt-24 border border-hairline bg-accent-brand-subtle/50 p-4 md:p-10 grid lg:grid-cols-2 gap-8"
      >
        <div className="space-y-4 leading-relaxed">
          <h2 id="pilot-title" className="brand-display text-3xl">
            Acceso y soporte del piloto
          </h2>
          <p>
            Para participar, elige Solicitar acceso al piloto. Indica qué necesitas registrar en tu
            faena o solicita un aviso de disponibilidad pública. Enviar tu interés no garantiza
            acceso inmediato.
          </p>
          <p>
            Si ya usas la app, elige Reportar un problema. Si tienes la opción Diagnóstico de
            terreno en Cuenta, consulta allí tu versión.
          </p>
          <a
            href="/legal/privacidad#veta-field"
            className="inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4"
          >
            Aviso de privacidad de Veta Field <ArrowRight className="size-4" aria-hidden="true" />
          </a>
        </div>
        <ContactForm
          source="veta-faena-piloto"
          defaultRole="other"
          defaultMessage="Me interesa participar en el piloto de Veta Field."
        />
      </section>
    </ProductPage>
  );
}
