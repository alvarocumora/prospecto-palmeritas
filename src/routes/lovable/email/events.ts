import { createEmailWebhookHandler } from "@lovable.dev/email-js";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";
import { PUBLIC_SUPABASE_URL } from "@/integrations/supabase/publicConfig";

type Reason = "bounce" | "complaint" | "unsubscribe";
const STATUS: Record<Reason, "bounced" | "complained" | "suppressed"> = {
  bounce: "bounced",
  complaint: "complained",
  unsubscribe: "suppressed",
};
const MESSAGE: Record<Reason, string> = {
  bounce: "Permanent bounce — email address is invalid or rejected",
  complaint: "Spam complaint — recipient marked email as spam",
  unsubscribe: "Recipient unsubscribed",
};

// Mirrors outcomes into the app's own tables (a view only; Lovable enforces suppression).
async function record(
  supabase: SupabaseClient,
  eventId: string,
  reason: Reason,
  recipient: string,
  messageId: string | null | undefined,
) {
  const email = recipient.toLowerCase();
  const { error: suppressError } = await supabase
    .from("suppressed_emails")
    .upsert({ email, reason, metadata: null }, { onConflict: "email" });
  if (suppressError) {
    console.error("Failed to upsert suppressed email", {
      event_id: eventId,
      code: suppressError.code,
      message: suppressError.message,
    });
    throw new Error("Failed to write suppression");
  }
  const { error: logError } = await supabase.from("email_send_log").insert({
    message_id: messageId ?? null,
    template_name: "system",
    recipient_email: email,
    status: STATUS[reason],
    error_message: MESSAGE[reason],
    metadata: null,
  });
  if (logError) {
    console.error("Failed to insert email_send_log", {
      event_id: eventId,
      code: logError.code,
      message: logError.message,
    });
    throw new Error("Failed to write send log");
  }
}

export const Route = createFileRoute("/lovable/email/events")({
  server: {
    handlers: {
      POST: ({ request }) => {
        const apiKey = process.env["LOVABLE_API_KEY"];
        const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
        if (!apiKey || !serviceKey) {
          console.error("Missing required environment variables");
          return Response.json({ error: "Server configuration error" }, { status: 500 });
        }
        const supabase = createClient(
          process.env["SUPABASE_URL"] || PUBLIC_SUPABASE_URL,
          serviceKey,
        );
        const handler = createEmailWebhookHandler({
          apiKey,
          on: {
            "email.bounced": (event) =>
              record(
                supabase,
                event.event_id,
                "bounce",
                event.data.recipient,
                event.data.message_id,
              ),
            "email.complaint": (event) =>
              record(
                supabase,
                event.event_id,
                "complaint",
                event.data.recipient,
                event.data.message_id,
              ),
            "email.unsubscribed": (event) =>
              record(
                supabase,
                event.event_id,
                "unsubscribe",
                event.data.recipient,
                event.data.message_id,
              ),
          },
        });
        return handler(request);
      },
    },
  },
});
