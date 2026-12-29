import { useState } from "react";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ClientReviewPage } from "@/features/registry-review/ClientReviewPage";
import {
  getSharedReview,
  getSharedReviewFile,
} from "@/lib/registryReview/registryReview.functions";

// Revisión registral para el cliente, por link privado. El título y la vista
// previa son genéricos: al pegar el link en un chat no se ve de quién es.
export const Route = createFileRoute("/review/$token")({
  loader: async ({ params }) => {
    const shared = await getSharedReview({ data: { token: params.token } });
    if (!shared) throw notFound();
    return shared;
  },
  head: () => ({
    meta: [
      { title: "Registry review | GeoCapitals" },
      { name: "description", content: "Private document shared by GeoCapitals." },
      { name: "robots", content: "noindex, nofollow, noarchive" },
      { name: "referrer", content: "no-referrer" },
      { property: "og:title", content: "Registry review | GeoCapitals" },
      { property: "og:description", content: "Private document shared by GeoCapitals." },
    ],
  }),
  headers: () => ({
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "Cache-Control": "private, no-store",
  }),
  notFoundComponent: () => (
    <Notice
      title="This link is not active"
      text="It may have expired or been replaced. Please ask your GeoCapitals contact for a new one."
    />
  ),
  errorComponent: () => (
    <Notice
      title="The review could not be loaded"
      text="Please reload the page in a moment. If it keeps failing, tell your GeoCapitals contact."
    />
  ),
  component: SharedReviewRoute,
});

function SharedReviewRoute() {
  const { review, hasFile } = Route.useLoaderData();
  const { token } = Route.useParams();
  const getFile = useServerFn(getSharedReviewFile);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const download = async () => {
    setState("loading");
    try {
      const file = await getFile({ data: { token } });
      if (!file) throw new Error("no file");
      window.location.assign(file.url);
      setState("idle");
    } catch {
      setState("error");
    }
  };
  return (
    <ClientReviewPage
      review={review}
      onDownload={hasFile ? download : undefined}
      downloading={state === "loading"}
      downloadError={state === "error"}
    />
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <main
      lang="en"
      className="brand-light grid min-h-screen content-center bg-surface px-6 md:px-20"
    >
      <p className="font-serif text-lg text-content">GeoCapitals</p>
      <h1 className="mt-6 max-w-[18ch] font-serif text-5xl leading-tight text-content">{title}</h1>
      <p className="mt-4 max-w-[52ch] text-lg leading-relaxed text-content-muted">{text}</p>
    </main>
  );
}
