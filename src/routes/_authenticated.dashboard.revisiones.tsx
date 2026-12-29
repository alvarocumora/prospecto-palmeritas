import { useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BrandButton } from "@/components/brand";
import { ContentState, PageHeader, PlatformPage } from "@/components/ui-system";
import { reviewPackageSchema, formatDate, type LinkState } from "@/lib/registryReview/content";
import {
  importRegistryReview,
  listRegistryReviews,
} from "@/lib/registryReview/registryReview.functions";

export const Route = createFileRoute("/_authenticated/dashboard/revisiones")({
  head: () => ({
    meta: [
      { title: "Revisiones registrales | GeoCapitals" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ReviewsPage,
});

const LINK: Record<LinkState, string> = {
  none: "Sin link",
  active: "Link activo",
  expired: "Link vencido",
  revoked: "Link anulado",
};

function ReviewsPage() {
  const list = useServerFn(listRegistryReviews);
  const load = useServerFn(importRegistryReview);
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["registry-reviews"],
    queryFn: () => list(),
  });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setLoading(true);
    try {
      const parsed = reviewPackageSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new Error(
          `El archivo no calza en ${issue.path.join(".") || "la raíz"}: ${issue.message}`,
        );
      }
      const { id } = await load({ data: parsed.data });
      toast.success("Revisión cargada. Todavía no tiene link.");
      await navigate({ to: "/dashboard/revisiones/$reviewId", params: { reviewId: id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar la revisión.");
    } finally {
      setLoading(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <PlatformPage width="standard">
      <PageHeader
        title="Revisiones registrales"
        description="El catastro completo y el informe interno los ves solo tú. El cliente ve su versión, con un link que vence a los 30 días."
        actions={
          <>
            <input
              ref={input}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label="Archivo de revisión"
              tabIndex={-1}
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
            <BrandButton onClick={() => input.current?.click()} disabled={loading}>
              {loading ? "Cargando…" : "Cargar revisión"}
            </BrandButton>
          </>
        }
      />
      {isLoading ? (
        <ContentState kind="loading" />
      ) : error ? (
        <ContentState
          kind="error"
          description="Esta sección es solo para super administradores y necesita la tabla de revisiones creada en la base."
          action={{ label: "Reintentar", onClick: () => void refetch() }}
        />
      ) : !data?.length ? (
        <ContentState
          kind="empty"
          title="Todavía no hay revisiones"
          description="Carga el archivo .json de una revisión para empezar."
        />
      ) : (
        <ul className="divide-y divide-hairline-strong border-y border-hairline-strong">
          {data.map((r) => (
            <li key={r.id}>
              <Link
                to="/dashboard/revisiones/$reviewId"
                params={{ reviewId: r.id }}
                className="grid min-h-16 gap-x-6 gap-y-1 px-1 py-4 hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-brand sm:grid-cols-[1.4fr_1fr_auto] sm:items-baseline"
              >
                <span className="font-serif text-xl text-content">{r.title}</span>
                <span className="text-sm text-content-muted">{r.client_name}</span>
                <span className="text-sm text-content">
                  {LINK[r.link]}
                  {r.link === "active" && r.expires_at
                    ? `, vence el ${formatDate(r.expires_at.slice(0, 10), "es")}`
                    : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PlatformPage>
  );
}
