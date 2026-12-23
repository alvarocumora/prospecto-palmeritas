import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import cholquiArchive from "@/assets/cholqui-cadastre-thumbnail.svg";
import verdesArchive from "@/assets/losverdes-cadastre-thumbnail.svg";
import { ArrowUpRight } from "lucide-react";
import { BrandButton } from "@/components/brand/Button";
import { DECK_SLIDES } from "./deck2026";
import { DeckDownload } from "./DeckDownload";
export function InvestorDeckEntry() {
  return (
    <section
      aria-label="Vista previa del deck de inversión"
      className="investor-deck-entry border-b border-hairline bg-surface-2"
    >
      <div className="mx-auto max-w-6xl px-5 py-12 grid gap-6 md:grid-cols-[1fr_auto] items-center">
        <div>
          <p className="font-mono text-xs text-accent-brand">SERIE A / DOS PROYECTOS EN CHILE</p>
          <h2 className="font-serif text-4xl mt-2">Investor Deck 2026</h2>
          <p className="mt-3 text-content-muted">
            Cholqui y Los Verdes – Tilama. Rondas, plan de explotación y alternativa de colateral.
          </p>
          <p className="mt-2 text-xs text-content-muted">
            Según dossier comercial octubre 2026 · Datos declarados y referenciales.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <BrandButton asChild>
            <Link to="/inversion/deck" search={{ slide: 1, print: undefined }}>
              Ver deck de inversión <ArrowUpRight />
            </Link>
          </BrandButton>
          <DeckDownload />
        </div>
      </div>
      <div className="grid gap-px border-t border-hairline bg-hairline sm:grid-cols-2">
        <DeckImage title="Cholqui" image={DECK_SLIDES[3].image} archive={cholquiArchive} />
        <DeckImage
          title="Los Verdes – Tilama"
          image={DECK_SLIDES[4].image}
          archive={verdesArchive}
        />
      </div>
    </section>
  );
}

/** Display the actual archived project contours until the optional dossier image loads. */
function DeckImage({ title, image, archive }: { title: string; image: string; archive: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth > 0) setLoaded(true);
  }, []);
  return (
    <figure className="min-w-0 overflow-hidden bg-[#101c29]">
      <div className="relative h-40 overflow-hidden sm:h-56">
        <img
          src={archive}
          data-archive
          alt={loaded ? "" : `Contornos catastrales archivados de ${title}`}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-contain"
        />
        <img
          ref={ref}
          src={image}
          alt={loaded ? `Imagen del dossier comercial de ${title}` : ""}
          aria-hidden={!loaded}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(false)}
          className={`absolute inset-0 h-full w-full object-cover ${loaded ? "opacity-100" : "opacity-0"}`}
        />
      </div>
      <figcaption className="border-t border-[#425264] px-4 py-3 text-xs leading-relaxed text-slate-200">
        <span className="block font-semibold">{title}</span>
        {loaded
          ? "Imagen del dossier comercial · procedencia por verificar"
          : "SERNAGEOMIN / SIGEX · registro catastral archivado, fecha no informada; no acredita dominio."}
      </figcaption>
    </figure>
  );
}
