import type { ReactNode } from "react";
import { ArrowDown, Smartphone } from "lucide-react";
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
        <div className="border-b border-hairline bg-gradient-to-b from-accent-brand-subtle/60 to-white">
          <div className="max-w-7xl mx-auto px-5 py-10 lg:py-16 grid md:grid-cols-2 gap-8 lg:gap-16 items-center">
            <div>
              <Eyebrow className="text-accent-brand">{status}</Eyebrow>
              <h1 className="brand-display text-5xl lg:text-7xl mt-4">{name}</h1>
              <p className="mt-5 mb-7 text-lg leading-relaxed">{description}</p>
              {action}
            </div>
            <figure>
              <img
                src={image}
                alt=""
                className="w-full aspect-video md:aspect-[4/3] object-cover rounded-xl"
              />
              <figcaption className="mt-2 text-xs text-content-muted">
                Imagen de contexto · no es una captura de la aplicación.
              </figcaption>
            </figure>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-5 py-12 lg:py-16">
          <h2 className="brand-display text-3xl md:text-4xl">{heading}</h2>
          <ol className="grid md:grid-cols-3 gap-7 mt-8 mb-12">
            {steps.map(([title, body], index) => (
              <li key={title} className="border-t border-hairline pt-5">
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
          {/* Registered URL scheme in geominera-explorer/expo/app.json. */}
          <BrandButton asChild>
            <a href="p62694717221643de913019e7018fdbc3://">
              <Smartphone aria-hidden="true" />
              Abrir Veta en mi teléfono
            </a>
          </BrandButton>
          <p className="mt-3 text-sm">
            Requiere la app instalada y acceso a la versión de prueba.{" "}
            <a
              className="text-accent-brand underline underline-offset-4"
              href="mailto:info@geocapitals.com?subject=Acceso%20a%20Veta"
            >
              Consultar por acceso
            </a>
          </p>
        </>
      }
    >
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
            Me interesa el piloto <ArrowDown aria-hidden="true" />
          </a>
        </BrandButton>
      }
    >
      <section
        id="piloto"
        tabIndex={-1}
        aria-labelledby="pilot-title"
        className="scroll-mt-24 bg-accent-brand-subtle/50 rounded-xl p-4 md:p-10 grid lg:grid-cols-2 gap-8"
      >
        <div className="space-y-4 leading-relaxed">
          <h2 id="pilot-title" className="brand-display text-3xl">
            Ayúdanos a definir el piloto
          </h2>
          <p>
            Estamos validando el registro sin señal, la sincronización posterior y el flujo de
            despacho y recepción durante el piloto.
          </p>
          <p>
            ¿Cómo entregan el turno en tu faena? Cuéntanos qué necesitan registrar cuando no hay
            cobertura y déjanos tus datos si te interesa participar.
          </p>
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
