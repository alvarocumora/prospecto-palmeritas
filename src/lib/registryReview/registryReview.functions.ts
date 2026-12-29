// Revisión registral con link privado. Dos fronteras:
//  - público  : el token se valida por hash y solo se leen columnas de
//               `registry_reviews`. Este módulo nunca consulta la tabla interna
//               desde el camino del link.
//  - interno  : sesión + super admin, con RLS de respaldo.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdminRole } from "@/lib/access/roleMiddleware";
import { sha256Hex } from "@/lib/documents/signing";
import { reviewUrl } from "@/lib/publicUrl";
import {
  clientReviewSchema,
  generateReviewToken,
  internalReviewSchema,
  isReviewTokenFormat,
  linkState,
  reviewPackageSchema,
  reviewTokenPrefix,
  type ClientReview,
  type InternalReview,
  type LinkState,
} from "./content";

const BUCKET = "registry-reviews";
const DOWNLOAD_TTL_SECONDS = 600;
const LINK_DAYS = 30;

// Las tablas aún no están en los tipos generados de Supabase.
async function service(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

// ── Link del cliente ─────────────────────────────────────────────────────────

const TokenInput = z.object({ token: z.string().max(100) });

type SharedRow = {
  content: unknown;
  file_path: string | null;
  file_name: string | null;
  token_hash: string | null;
  expires_at: string | null;
  revoked_at: string | null;
};

async function sharedRow(token: string): Promise<{ sb: SupabaseClient; row: SharedRow } | null> {
  if (!isReviewTokenFormat(token)) return null;
  const sb = await service();
  const { data, error } = await sb
    .from("registry_reviews")
    .select("content, file_path, file_name, token_hash, expires_at, revoked_at")
    .eq("token_hash", await sha256Hex(token))
    .maybeSingle();
  if (error) throw new Error("The review could not be loaded.");
  const row = data as SharedRow | null;
  return row && linkState(row) === "active" ? { sb, row } : null;
}

export type SharedReview = { review: ClientReview; hasFile: boolean };

export const getSharedReview = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => TokenInput.parse(d))
  .handler(async ({ data }): Promise<SharedReview | null> => {
    const found = await sharedRow(data.token);
    if (!found) return null;
    return {
      review: clientReviewSchema.parse(found.row.content),
      hasFile: !!found.row.file_path,
    };
  });

export const getSharedReviewFile = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => TokenInput.parse(d))
  .handler(async ({ data }): Promise<{ url: string } | null> => {
    const found = await sharedRow(data.token);
    if (!found?.row.file_path) return null;
    return { url: await signedDownload(found.sb, found.row.file_path, found.row.file_name) };
  });

async function signedDownload(sb: SupabaseClient, path: string, name: string | null) {
  const { data, error } = await sb.storage
    .from(BUCKET)
    .createSignedUrl(path, DOWNLOAD_TTL_SECONDS, { download: name ?? true });
  if (error || !data) throw new Error("The file could not be prepared.");
  return data.signedUrl;
}

// ── Panel (super admin) ──────────────────────────────────────────────────────

function superAdmin(context: { access: { isSuperAdmin: boolean }; supabase: unknown }) {
  if (!context.access.isSuperAdmin) throw new Response("Forbidden", { status: 403 });
  return context.supabase as SupabaseClient;
}
function check<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error) throw new Error(result.error.message);
  if (result.data == null) throw new Error("Revisión no encontrada");
  return result.data as NonNullable<T>;
}

export type ReviewListRow = {
  id: string;
  title: string;
  client_name: string;
  created_at: string;
  link: LinkState;
  expires_at: string | null;
  has_file: boolean;
};

const LIST_COLUMNS =
  "id, title, client_name, created_at, file_path, token_hash, expires_at, revoked_at";
type ListColumns = Omit<ReviewListRow, "link" | "has_file"> &
  Pick<SharedRow, "file_path" | "token_hash" | "revoked_at">;

// El hash del token no sale del servidor.
const toListRow = ({ file_path, token_hash, revoked_at, ...r }: ListColumns): ReviewListRow => ({
  ...r,
  has_file: !!file_path,
  link: linkState({ token_hash, revoked_at, expires_at: r.expires_at }),
});

export const listRegistryReviews = createServerFn({ method: "GET" })
  .middleware([requireAdminRole])
  .handler(async ({ context }): Promise<ReviewListRow[]> => {
    const sb = superAdmin(context);
    const rows = check(
      await sb
        .from("registry_reviews")
        .select(LIST_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(100),
    );
    return (rows as unknown as ListColumns[]).map(toListRow);
  });

export type InternalFile = { path: string; name: string };
export type ReviewDetail = ReviewListRow & {
  client: ClientReview;
  internal: InternalReview;
  files: InternalFile[];
};

const IdInput = z.object({ id: z.string().uuid() });

export const getRegistryReview = createServerFn({ method: "GET" })
  .middleware([requireAdminRole])
  .inputValidator((d: unknown) => IdInput.parse(d))
  .handler(async ({ data, context }): Promise<ReviewDetail> => {
    const sb = superAdmin(context);
    const [review, internal] = await Promise.all([
      sb
        .from("registry_reviews")
        .select(`${LIST_COLUMNS}, content`)
        .eq("id", data.id)
        .maybeSingle(),
      sb
        .from("registry_review_internal")
        .select("content, files")
        .eq("review_id", data.id)
        .maybeSingle(),
    ]);
    const { content, ...row } = check(review) as unknown as ListColumns & { content: unknown };
    const inner = check(internal) as unknown as { content: unknown; files: InternalFile[] };
    return {
      ...toListRow(row),
      client: clientReviewSchema.parse(content),
      internal: internalReviewSchema.parse(inner.content),
      files: inner.files,
    };
  });

/** Crea la revisión desde el archivo de carga. Nace sin link. */
export const importRegistryReview = createServerFn({ method: "POST" })
  .middleware([requireAdminRole])
  .inputValidator((d: unknown) => reviewPackageSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ id: string }> => {
    const sb = superAdmin(context);
    const created = check(
      await sb
        .from("registry_reviews")
        .insert({
          title: data.client.title,
          client_name: data.client.preparedFor,
          content: data.client,
          created_by: context.userId,
        })
        .select("id")
        .single(),
    ) as { id: string };
    const { error } = await sb
      .from("registry_review_internal")
      .insert({ review_id: created.id, content: data.internal });
    if (error) {
      await sb.from("registry_reviews").delete().eq("id", created.id);
      throw new Error(error.message);
    }
    return created;
  });

const FileInput = z.object({
  id: z.string().uuid(),
  scope: z.enum(["client", "internal"]),
  name: z.string().trim().min(1).max(200),
});
const folder = (id: string, scope: "client" | "internal") => `${scope}/${id}/`;

export const requestReviewUpload = createServerFn({ method: "POST" })
  .middleware([requireAdminRole])
  .inputValidator((d: unknown) => FileInput.parse(d))
  .handler(async ({ data, context }) => {
    check(
      await superAdmin(context)
        .from("registry_reviews")
        .select("id")
        .eq("id", data.id)
        .maybeSingle(),
    );
    const safe = data.name.normalize("NFD").replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${folder(data.id, data.scope)}${crypto.randomUUID()}-${safe}`;
    const sb = await service();
    const { data: signed, error } = await sb.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !signed) throw new Error("No se pudo preparar la subida");
    return { bucket: BUCKET, path, token: signed.token };
  });

export const registerReviewFile = createServerFn({ method: "POST" })
  .middleware([requireAdminRole])
  .inputValidator((d: unknown) => FileInput.extend({ path: z.string().max(400) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = superAdmin(context);
    // La carpeta fija el alcance: un archivo interno no puede quedar en el link.
    if (!data.path.startsWith(folder(data.id, data.scope))) throw new Error("Ruta inválida");
    if (data.scope === "client") {
      check(
        await sb
          .from("registry_reviews")
          .update({ file_path: data.path, file_name: data.name })
          .eq("id", data.id)
          .select("id")
          .maybeSingle(),
      );
    } else {
      const row = check(
        await sb
          .from("registry_review_internal")
          .select("files")
          .eq("review_id", data.id)
          .maybeSingle(),
      ) as { files: InternalFile[] };
      check(
        await sb
          .from("registry_review_internal")
          .update({ files: [...row.files, { path: data.path, name: data.name }] })
          .eq("review_id", data.id)
          .select("review_id")
          .maybeSingle(),
      );
    }
    return { ok: true as const };
  });

export const getInternalReviewFile = createServerFn({ method: "POST" })
  .middleware([requireAdminRole])
  .inputValidator((d: unknown) => IdInput.extend({ path: z.string().max(400) }).parse(d))
  .handler(async ({ data, context }): Promise<{ url: string }> => {
    const row = check(
      await superAdmin(context)
        .from("registry_review_internal")
        .select("files")
        .eq("review_id", data.id)
        .maybeSingle(),
    ) as { files: InternalFile[] };
    const file = row.files.find((f) => f.path === data.path);
    if (!file) throw new Error("Archivo no encontrado");
    return { url: await signedDownload(await service(), file.path, file.name) };
  });

/** Crea el link (o reemplaza el anterior). El token se devuelve una sola vez. */
export const createReviewLink = createServerFn({ method: "POST" })
  .middleware([requireAdminRole])
  .inputValidator((d: unknown) => IdInput.parse(d))
  .handler(async ({ data, context }): Promise<{ url: string; expiresAt: string }> => {
    const sb = superAdmin(context);
    const token = generateReviewToken();
    const expiresAt = new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString();
    check(
      await sb
        .from("registry_reviews")
        .update({
          token_hash: await sha256Hex(token),
          token_prefix: reviewTokenPrefix(token),
          expires_at: expiresAt,
          revoked_at: null,
        })
        .eq("id", data.id)
        .select("id")
        .maybeSingle(),
    );
    return { url: reviewUrl(token), expiresAt };
  });

export const revokeReviewLink = createServerFn({ method: "POST" })
  .middleware([requireAdminRole])
  .inputValidator((d: unknown) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    check(
      await superAdmin(context)
        .from("registry_reviews")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", data.id)
        .select("id")
        .maybeSingle(),
    );
    return { ok: true as const };
  });
