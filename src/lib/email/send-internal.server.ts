import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PUBLIC_SUPABASE_URL } from "@/integrations/supabase/publicConfig";
import { TEMPLATES } from "@/lib/email-templates/registry";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";

function getAdmin(): SupabaseClient {
  const url = process.env.SUPABASE_URL || PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string;
  if (!url || !key) throw new Error("Missing Supabase server env vars");
  return createClient(url, key);
}

interface SendArgs {
  templateName: string;
  recipientEmail: string;
  templateData?: Record<string, unknown>;
  idempotencyKey?: string;
}

async function log(admin: SupabaseClient, row: Record<string, unknown>) {
  const { error } = await admin.from("email_send_log").insert(row);
  if (error)
    console.error("email_send_log insert failed", { code: error.code, message: error.message });
}

/**
 * Server-only helper to send an app email through Lovable's managed email API.
 * Use from cron routes, server functions, or trusted server-side callers.
 * Skips already-sent sends (idempotencyKey); suppression is enforced by Lovable.
 */
export async function sendInternalEmail(
  args: SendArgs,
): Promise<
  | { ok: true; messageId: string; queued: true }
  | { ok: true; queued: false; reason: string }
  | { ok: false; error: string }
> {
  const { templateName, recipientEmail } = args;
  const templateData = args.templateData ?? {};
  const idempotencyKey = args.idempotencyKey ?? `${templateName}:${recipientEmail}`;
  const email = recipientEmail.trim().toLowerCase();
  if (!TEMPLATES[templateName])
    return { ok: false, error: `Template '${templateName}' not registered` };

  const admin = getAdmin();

  const { data: prior } = await admin
    .from("email_send_log")
    .select("id")
    .contains("metadata", { idempotency_key: idempotencyKey })
    .in("status", ["pending", "sent"])
    .limit(1);
  if (prior && prior.length > 0) return { ok: true, queued: false, reason: "duplicate" };

  const messageId = crypto.randomUUID();
  const trackingPixelUrl = `https://geocapitals.com/api/public/email/pixel/${messageId}.gif`;
  const metadata = { idempotency_key: idempotencyKey, source: "internal" };
  const base = { message_id: messageId, template_name: templateName, recipient_email: email };

  try {
    const result = await sendTemplateEmail(templateName, email, {
      templateData: { ...templateData, trackingPixelUrl, messageId },
      idempotencyKey,
    });
    if (!result.sent && result.reason === "recipient_suppressed") {
      await log(admin, { ...base, status: "suppressed", metadata });
      return { ok: true, queued: false, reason: "suppressed" };
    }
    await log(admin, { ...base, status: "sent", metadata });
    return { ok: true, messageId, queued: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await log(admin, { ...base, status: "failed", error_message: message, metadata });
    return { ok: false, error: message };
  }
}
