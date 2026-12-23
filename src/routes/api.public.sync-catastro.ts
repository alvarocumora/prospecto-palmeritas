// Public cron endpoint: triggers sync-catastro for all projects.
// Called by pg_cron daily. HMAC-validated via x-cron-secret header.
//
// To configure cron in Supabase:
//   SELECT cron.schedule('sync-catastro-daily', '0 6 * * *', $$
//     SELECT net.http_post(
//       url := 'https://geocapitals.com/api/public/sync-catastro',
//       headers := jsonb_build_object(
//         'Content-Type', 'application/json',
//         'x-cron-secret', '<CRON_SECRET>'
//       ),
//       body := '{}'::jsonb
//     );
//   $$);

import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import {
  collectCadastreProjectIds,
  dispatchCadastreProjects,
  fetchCadastreReport,
} from "@/lib/server/cadastreDispatch";
import { errorMessage, verifyCronSecret } from "@/lib/server/ingest";

const CONCURRENCY = 4;
const PER_PROJECT_TIMEOUT_MS = 50_000;
const PAGE = 1000;

export const Route = createFileRoute("/api/public/sync-catastro")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!verifyCronSecret(request, process.env.CRON_SECRET)) {
          return new Response("Unauthorized", { status: 401 });
        }
        const url = process.env.SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) return new Response("server_misconfigured", { status: 500 });
        const supabase = createClient(url, key, { auth: { persistSession: false } });

        // Page through project ids only (narrow projection); never dispatch a partial scope.
        let projectIds: string[];
        try {
          projectIds = await collectCadastreProjectIds(async (from, to) => {
            const { data, error } = await supabase
              .from("mining_concessions")
              .select("project_id")
              .not("project_id", "is", null)
              .order("project_id")
              .range(from, to);
            if (error) throw new Error(error.message);
            return data ?? [];
          }, PAGE);
        } catch (error) {
          return Response.json({ error: errorMessage(error) }, { status: 500 });
        }

        const startedAt = Date.now();
        const summary = await dispatchCadastreProjects(
          projectIds,
          (projectId) =>
            fetchCadastreReport(
              `${url}/functions/v1/sync-catastro`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
                body: JSON.stringify({ projectId }),
              },
              PER_PROJECT_TIMEOUT_MS,
            ),
          CONCURRENCY,
        );

        // Preserve the existing HTTP 200 / ok contract for legacy cron callers.
        // Consolidation decisions must use coverageComplete, not transport success.
        return Response.json({
          ok: true,
          ...summary,
          durationMs: Date.now() - startedAt,
          ranAt: new Date().toISOString(),
        });
      },
    },
  },
});
