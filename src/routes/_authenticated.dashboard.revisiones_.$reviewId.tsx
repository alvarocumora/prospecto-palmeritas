import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BrandButton } from "@/components/brand";
import { ContentState, PageHeader, PlatformPage } from "@/components/ui-system";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { ClientReviewPage } from "@/features/registry-review/ClientReviewPage";
import { ProjectReview } from "@/features/registry-review/ProjectReview";
import { supabase } from "@/integrations/supabase/client";
import { formatDate } from "@/lib/registryReview/content";
import {
  createReviewLink,
  getInternalReviewFile,
  getRegistryReview,
  registerReviewFile,
  requestReviewUpload,
  revokeReviewLink,
  type ReviewDetail,
} from "@/lib/registryReview/registryReview.functions";

export const Route = createFileRoute("/_authenticated/dashboard/revisiones_/$reviewId")({
  head: () => ({
    meta: [{ title: "Revisión registral | GeoCapitals" }, { name: "robots", content: "noindex" }],
  }),
  component: ReviewDetailPage,
});

function ReviewDetailPage() {
  const { reviewId } = Route.useParams();
  const get = useServerFn(getRegistryReview);
  const [view, setView] = useState<"internal" | "client">("internal");
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["registry-review", reviewId],
    queryFn: () => get({ data: { id: reviewId } }),
    retry: 1,
  });
  if (isLoading || error || !data)
    return (
      <PlatformPage>
        <ContentState
          kind={isLoading ? "loading" : "error"}
          action={{ label: "Reintentar", onClick: () => void refetch() }}
        />
      </PlatformPage>
    );

  const tab = (key: typeof view, label: string) => (
    <button
      type="button"
      aria-pressed={view === key}
      onClick={() => setView(key)}
      className={`min-h-11 border-b-2 px-1 text-[15px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-brand ${
        view === key
          ? "border-accent-brand font-semibold text-content"
          : "border-transparent text-content-muted hover:text-content"
      }`}
    >
      {label}
    </button>
  );

  return (
    <PlatformPage>
      <Link
        to="/dashboard/revisiones"
        className="inline-flex min-h-11 items-center text-sm text-content-muted underline underline-offset-4"
      >
        Todas las revisiones
      </Link>
      <PageHeader title={data.title} description={`Preparada para ${data.client_name}`} />
      <ShareLink data={data} refresh={() => void refetch()} />
      <div className="mb-8 mt-8 flex gap-6 border-b border-hairline">
        {tab("internal", "Interno: catastro completo")}
        {tab("client", "Lo que ve el cliente")}
      </div>
      {view === "client" ? (
        <div className="overflow-hidden border border-hairline-strong">
          <ClientReviewPage review={data.client} />
        </div>
      ) : (
        <Internal data={data} refresh={() => void refetch()} />
      )}
    </PlatformPage>
  );
}

function ShareLink({ data, refresh }: { data: ReviewDetail; refresh: () => void }) {
  const create = useServerFn(createReviewLink);
  const revoke = useServerFn(revokeReviewLink);
  const { confirm } = useConfirmDialog();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const active = data.link === "active";

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    try {
      await job();
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo completar.");
    } finally {
      setBusy(false);
    }
  };
  const onCreate = async () => {
    if (
      active &&
      !(await confirm({
        title: "¿Crear un link nuevo?",
        description: "El link que ya compartiste deja de funcionar.",
        confirmLabel: "Crear link nuevo",
      }))
    )
      return;
    await run(async () => setUrl((await create({ data: { id: data.id } })).url));
  };
  const onRevoke = async () => {
    if (
      !(await confirm({
        title: "¿Anular el link?",
        description: "Quien lo tenga ya no podrá abrir la revisión.",
        destructive: true,
        confirmLabel: "Anular",
      }))
    )
      return;
    await run(async () => {
      await revoke({ data: { id: data.id } });
      setUrl(null);
    });
  };

  return (
    <section aria-labelledby="link-title" className="border-y border-hairline-strong py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="link-title" className="font-serif text-xl text-content">
            Link del cliente
          </h2>
          <p className="mt-1 text-sm text-content-muted">
            {active
              ? `Activo hasta el ${formatDate(data.expires_at!.slice(0, 10), "es")}. Cualquiera que tenga el link puede abrirlo.`
              : data.has_file
                ? "Sin link activo. Nadie más puede ver esta revisión."
                : "Sin link activo. Falta subir el PDF que podrá descargar el cliente."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <BrandButton onClick={() => void onCreate()} disabled={busy}>
            {active ? "Cambiar link" : "Crear link"}
          </BrandButton>
          {active && (
            <BrandButton variant="outline" onClick={() => void onRevoke()} disabled={busy}>
              Anular
            </BrandButton>
          )}
        </div>
      </div>
      {url && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            readOnly
            value={url}
            aria-label="Link del cliente"
            onFocus={(e) => e.target.select()}
            className="brand-input min-w-0 flex-1 basis-72"
          />
          <BrandButton
            variant="outline"
            onClick={() =>
              void navigator.clipboard.writeText(url).then(
                () => toast.success("Link copiado."),
                () => toast.error("No se pudo copiar. Selecciónalo a mano."),
              )
            }
          >
            Copiar
          </BrandButton>
          <p className="basis-full text-sm text-content-muted">
            Cópialo ahora: por seguridad no se guarda y no se vuelve a mostrar.
          </p>
        </div>
      )}
      <UploadFile id={data.id} scope="client" refresh={refresh}>
        {data.has_file ? "Cambiar el PDF del cliente" : "Subir el PDF del cliente"}
      </UploadFile>
    </section>
  );
}

function UploadFile({
  id,
  scope,
  refresh,
  children,
}: {
  id: string;
  scope: "client" | "internal";
  refresh: () => void;
  children: string;
}) {
  const request = useServerFn(requestReviewUpload);
  const register = useServerFn(registerReviewFile);
  const [busy, setBusy] = useState(false);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const target = await request({ data: { id, scope, name: file.name } });
      const sent = await supabase.storage
        .from(target.bucket)
        .uploadToSignedUrl(target.path, target.token, file);
      if (sent.error) throw new Error(sent.error.message);
      await register({ data: { id, scope, name: file.name, path: target.path } });
      toast.success("Archivo subido.");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo subir el archivo.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-content underline underline-offset-4 focus-within:outline focus-within:outline-2 focus-within:outline-accent-brand">
      {busy ? "Subiendo…" : children}
      <input
        type="file"
        accept={scope === "client" ? "application/pdf" : undefined}
        className="sr-only"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          void upload(file);
        }}
      />
    </label>
  );
}

function Internal({ data, refresh }: { data: ReviewDetail; refresh: () => void }) {
  const getFile = useServerFn(getInternalReviewFile);
  const open = async (path: string) => {
    try {
      window.location.assign((await getFile({ data: { id: data.id, path } })).url);
    } catch {
      toast.error("No se pudo descargar el archivo.");
    }
  };
  return (
    <div className="space-y-20">
      <section>
        <h2 className="font-serif text-2xl text-content">Informe y archivos internos</h2>
        {data.files.length > 0 && (
          <ul className="mt-3 divide-y divide-hairline-strong border-y border-hairline-strong">
            {data.files.map((f) => (
              <li key={f.path} className="flex items-center justify-between gap-4 py-2">
                <span className="min-w-0 break-words text-[15px] text-content">{f.name}</span>
                <BrandButton variant="outline" size="sm" onClick={() => void open(f.path)}>
                  Descargar
                </BrandButton>
              </li>
            ))}
          </ul>
        )}
        <UploadFile id={data.id} scope="internal" refresh={refresh}>
          Subir un archivo interno
        </UploadFile>
      </section>
      {data.internal.projects.map((p) => (
        <ProjectReview key={p.key} project={p} source={data.internal.source} lang="es" />
      ))}
      {data.internal.notes.length > 0 && (
        <section>
          <h2 className="font-serif text-2xl text-content">Notas de trabajo</h2>
          <dl className="mt-3 divide-y divide-hairline-strong border-y border-hairline-strong">
            {data.internal.notes.map((n) => (
              <div key={n.title} className="py-3">
                <dt className="font-semibold text-content">{n.title}</dt>
                <dd className="mt-0.5 max-w-[75ch] text-[15px] leading-relaxed text-content-muted">
                  {n.text}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {data.internal.tables.map((t) => (
        <section key={t.title}>
          <h2 className="font-serif text-2xl text-content">{t.title}</h2>
          {t.note && <p className="mt-1 max-w-[75ch] text-sm text-content-muted">{t.note}</p>}
          <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label={t.title}>
            <table className="w-full min-w-[720px] text-left text-sm tabular-nums text-content">
              <thead>
                <tr className="border-b border-hairline-strong">
                  {t.columns.map((c) => (
                    <th key={c} scope="col" className="py-2 pr-4 font-semibold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {t.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((v, j) => (
                      <td key={j} className="py-2 pr-4 align-top">
                        {v ?? ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
