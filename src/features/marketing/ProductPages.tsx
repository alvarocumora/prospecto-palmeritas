import type { ReactNode } from "react";
import { ArrowDown, Smartphone, ArrowRight } from "lucide-react";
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
  const { name, status, description, image, heading, steps } = products[product];
  return (
    <AppShell variant="marketing">
      <div className="text-content [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-4 [&_:focus-visible]:outline-accent-brand">
        <div className="border-b border-[#273746] bg-[#0c1520] text-[#f1eee7]">
          <div className="max-w-7xl mx-auto px-5 py-12 lg:py-20 grid md:grid-cols-2 gap-8 lg:gap-16 items-center">
            <div>
              <Eyebrow className="!text-[#e7ac82]">{status} · TestFlight por invitación</Eyebrow>
              <h1 className="brand-display text-5xl lg:text-7xl mt-4">{name}</h1>
              <p className="mt-5 mb-7 text-lg leading-relaxed text-[#c4ced8]">{description}</p>
              {action}
            </div>
            <figure className="relative overflow-hidden border border-[#586674] bg-[#101d2b]">
              <img
                src={image}
                alt=""
                className="w-full aspect-video md:aspect-[4/3] object-cover"
              />
              <figcaption className="flex flex-wrap justify-between gap-2 border-t border-[#586674] px-4 py-3 text-xs text-[#c4ced8]">
                <span>Imagen de contexto · no captura de la app</span>
                <span className="font-mono text-[#e7ac82]">GeoCapitals / Veta</span>
              </figcaption>
            </figure>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-5 py-12 lg:py-16">
          <h2 className="brand-display text-3xl md:text-4xl">{heading}</h2>
          <ol className="grid md:grid-cols-3 gap-px mt-8 mb-12 border border-hairline bg-hairline">
            {steps.map(([title, body], index) => (
              <li key={title} className="bg-surface p-6">
                <span aria-hidden="true" className="text-accent-brand font-mono text-sm">
                  0{index + 1}
                </span>
                <h3 className="mt-2 mb-3 text-xl font-medium">{title}</h3>
                <p className="leading-relaxed">{body}</p>
              </li>
            ))}
          </ol>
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
          <BrandButton asChild>
            <a href="#piloto">
              Solicitar acceso al piloto <ArrowDown aria-hidden="true" />
            </a>
          </BrandButton>
          <p className="mt-3 text-sm text-[#c4ced8]">
            Disponibilidad pública por confirmar. ¿Ya tienes la app instalada?
          </p>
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
        <BrandButton asChild>
          <a href="#piloto">
            Solicitar acceso al piloto <ArrowDown aria-hidden="true" />
          </a>
        </BrandButton>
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
