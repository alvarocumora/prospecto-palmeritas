import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { fetchOfficialIndex, issueUrl } from "@/lib/cadastre/officialBulletin";

export const Route = createFileRoute("/hooks/sync-boletin-minero")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authHeader = request.headers.get("authorization");
        const token = authHeader?.replace("Bearer ", "")?.trim();
        const scheduled =
          Boolean(process.env.CRON_SECRET) &&
          request.headers.get("x-cron-secret") === process.env.CRON_SECRET;
        if (!token && !scheduled) {
          return new Response(JSON.stringify({ error: "Missing auth" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }

        const SUPABASE_URL = process.env.SUPABASE_URL;
        const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!SUPABASE_URL || !SERVICE_KEY) {
          return new Response(JSON.stringify({ error: "server_misconfigured" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }

        const adminClient = createClient(SUPABASE_URL, SERVICE_KEY, {
          auth: { autoRefreshToken: false, persistSession: false },
        });

        if (!scheduled) {
          // Validate the bearer JWT and require super_admin role.
          const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
          if (userErr || !userData?.user) {
            return new Response(JSON.stringify({ error: "invalid_token" }), {
              status: 401,
              headers: { "Content-Type": "application/json" },
            });
          }
          const { data: isAdmin, error: roleErr } = await adminClient.rpc("is_super_admin", {
            _user_id: userData.user.id,
          });
          if (roleErr || !isAdmin) {
            return new Response(JSON.stringify({ error: "forbidden" }), {
              status: 403,
              headers: { "Content-Type": "application/json" },
            });
          }
        }

        const params = new URL(request.url).searchParams;
        let issue: { date: string; edition: string } | undefined;
        if (params.has("date") || params.has("edition")) {
          const date = params.get("date") ?? "";
          const edition = params.get("edition") ?? "";
          try {
            issueUrl(date, edition);
            issue = { date, edition };
          } catch {
            return Response.json({ success: false, error: "Edición inválida" }, { status: 400 });
          }
        }

        const run = {
          source: issue ? "bom-cl-history" : "bom-cl",
          triggered_by: scheduled ? "cron" : "manual",
          started_at: new Date().toISOString(),
          scraped_count: 0,
          inserted_count: 0,
          skipped_count: 0,
          alerts_created: 0,
        };
        try {
          const rows = await fetchOfficialIndex(fetch, issue);
          run.scraped_count = rows.length;
          const { data: watches, error } = await adminClient
            .from("bulletin_watch_holders")
            .select("project_id, holder_name")
            .not("holder_name", "is", null);
          if (error) throw error;
          // Keep the same unique content_hash as /api/public/sync-bulletins.
          // Read existing IDs too so retries repair interrupted alert creation.
          for (let i = 0; i < rows.length; i += 100) {
            const batch = rows.slice(i, i + 100);
            const inserted = await adminClient
              .from("mining_bulletins")
              .upsert(batch, { onConflict: "content_hash", ignoreDuplicates: true })
              .select("id");
            if (inserted.error) throw inserted.error;
            run.inserted_count += inserted.data.length;
            run.skipped_count += batch.length - inserted.data.length;
            if (issue || !watches?.length) continue;
            const saved = await adminClient
              .from("mining_bulletins")
              .select("id,holder_name")
              .in(
                "content_hash",
                batch.map((r) => r.content_hash),
              );
            if (saved.error) throw saved.error;
            for (const b of saved.data) {
              if (!b.holder_name) continue;
              const projects = new Set(
                watches
                  .filter((w) => {
                    const name = w.holder_name?.trim().toLowerCase();
                    return name && b.holder_name.toLowerCase().includes(name);
                  })
                  .map((w) => w.project_id),
              );
              for (const project of projects) {
                const prior = await adminClient
                  .from("bulletin_alerts")
                  .select("id")
                  .eq("project_id", project)
                  .eq("bulletin_id", b.id)
                  .limit(1);
                if (prior.error) throw prior.error;
                if (prior.data.length) continue;
                const alert = await adminClient.from("bulletin_alerts").insert({
                  project_id: project,
                  bulletin_id: b.id,
                  match_type: "holder_name",
                  match_detail: b.holder_name,
                });
                if (alert.error && alert.error.code !== "23505") throw alert.error;
                if (!alert.error) run.alerts_created++;
              }
            }
          }
          const log = await adminClient.from("bulletin_sync_runs").insert({
            ...run,
            status: "ok",
            finished_at: new Date().toISOString(),
            payload: { edition: rows[0].raw_payload.edition, date: rows[0].publication_date },
          });
          if (log.error) throw log.error;
          return Response.json({
            success: true,
            scraped: run.scraped_count,
            inserted: run.inserted_count,
            skipped: run.skipped_count,
            alertsCreated: run.alerts_created,
            edition: rows[0].raw_payload.edition,
            date: rows[0].publication_date,
          });
        } catch (error) {
          console.error("sync-boletin-minero", error);
          const message =
            "No se completó la sincronización oficial. Revisar registros del servidor.";
          await adminClient.from("bulletin_sync_runs").insert({
            ...run,
            status: "error",
            finished_at: new Date().toISOString(),
            error_message: message,
          });
          return Response.json({ success: false, error: message }, { status: 502 });
        }
      },
    },
  },
});
