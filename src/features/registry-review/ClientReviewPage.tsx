import { Download, LoaderCircle } from "lucide-react";
import { BrandButton } from "@/components/brand";
import logoMark from "@/assets/geocapitals-mark.png";
import { formatDate, type ClientReview } from "@/lib/registryReview/content";
import { GroundTimeline } from "./GroundTimeline";
import { ProjectReview } from "./ProjectReview";

/** Página del cliente, en inglés. Solo recibe el contenido compartido. */
export function ClientReviewPage({
  review,
  onDownload,
  downloading = false,
  downloadError = false,
}: {
  review: ClientReview;
  /** Ausente cuando todavía no hay documento cargado. */
  onDownload?: () => void;
  downloading?: boolean;
  downloadError?: boolean;
}) {
  return (
    <div lang="en" className="brand-light min-h-screen bg-surface">
      <header className="sticky top-0 z-30 border-b border-hairline bg-surface">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center gap-4 px-4 md:px-8">
          <img src={logoMark} alt="" className="h-8 w-auto" />
          <span className="font-serif text-lg text-content">GeoCapitals</span>
          <nav aria-label="Projects" className="ml-auto hidden gap-6 md:flex">
            {review.projects.map((p) => (
              <a
                key={p.key}
                href={`#${p.key}`}
                className="inline-flex min-h-11 items-center text-[15px] text-content underline-offset-4 hover:underline"
              >
                {p.name}
              </a>
            ))}
          </nav>
          {onDownload && (
            <BrandButton
              variant="outline"
              onClick={onDownload}
              disabled={downloading}
              className="ml-auto md:ml-2"
            >
              {downloading ? <LoaderCircle className="animate-spin" /> : <Download />}
              <span>
                Download<span className="hidden sm:inline"> the review</span>
              </span>
            </BrandButton>
          )}
        </div>
        {downloadError && (
          <p role="alert" className="bg-content px-4 py-2 text-center text-sm text-surface">
            The file could not be downloaded. Please try again.
          </p>
        )}
      </header>

      <main className="mx-auto max-w-[1320px] px-4 pb-20 md:px-8">
        <div className="grid gap-x-14 gap-y-8 py-12 md:grid-cols-[1.55fr_1fr] md:py-16">
          <div>
            <h1 className="font-serif text-5xl leading-[1.02] tracking-tight text-content md:text-7xl">
              {review.title}
            </h1>
            <p className="mt-6 max-w-[60ch] text-lg leading-relaxed text-content">{review.intro}</p>
          </div>
          <dl className="space-y-4 self-end text-[15px] md:border-l md:border-hairline-strong md:pl-8">
            <div>
              <dt className="text-content-muted">Prepared for</dt>
              <dd className="font-semibold text-content">{review.preparedFor}</dd>
              {review.attention && <dd className="text-content">{review.attention}</dd>}
            </div>
            <div>
              <dt className="text-content-muted">Date</dt>
              <dd className="text-content">{formatDate(review.date)}</dd>
            </div>
            <div>
              <dt className="text-content-muted">Status</dt>
              <dd className="text-content">{review.disclaimer}</dd>
            </div>
          </dl>
        </div>

        <div className="space-y-24">
          {review.projects.map((p) => (
            <ProjectReview key={p.key} project={p} source={review.source} lang="en" />
          ))}
          {review.upcoming && (
            <section>
              <GroundTimeline data={review.upcoming} />
            </section>
          )}
          <section className="grid gap-x-14 gap-y-8 border-t border-hairline-strong pt-10 md:grid-cols-2">
            <div>
              <h2 className="font-serif text-2xl text-content">What we read</h2>
              <p className="mt-2 max-w-[68ch] leading-relaxed text-content-muted">{review.read}</p>
            </div>
            <div>
              <h2 className="font-serif text-2xl text-content">What we have not seen</h2>
              <p className="mt-2 max-w-[68ch] leading-relaxed text-content-muted">
                {review.notSeen}
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
