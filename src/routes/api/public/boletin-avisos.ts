import { createFileRoute } from "@tanstack/react-router";
import {
  boletinAvisosQuerySchema,
  mapBoletinAviso,
  regionLikePattern,
  regionMatches,
  type BulletinAvisoRow,
  type BulletinCandidateRow,
} from "@/lib/boletinAvisos";

const OFFICIAL_PDF_PREFIX = "https://www.diariooficial.interior.gob.cl/";
const PAGE_SIZE = 1000;
const CANDIDATE_BATCH_SIZE = 200;
const BULLETIN_COLUMNS =
  "publication_number, publication_date, publication_type, concession_name, region, provincia, comuna, area_ha, source_url";
const CANDIDATE_COLUMNS = "cve, datum, zone, east_m, north_m, width_m, height_m, area_ha";

const RESPONSE_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "public, max-age=900",
};

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers:
      status >= 500 ? { ...RESPONSE_HEADERS, "Cache-Control": "no-store" } : RESPONSE_HEADERS,
  });
}

export const Route = createFileRoute("/api/public/boletin-avisos")({
  server: {
    handlers: {
      OPTIONS: () => new Response(null, { status: 204, headers: RESPONSE_HEADERS }),
      GET: async ({ request }) => {
        const parsed = boletinAvisosQuerySchema().safeParse(
          Object.fromEntries(new URL(request.url).searchParams),
        );
        if (!parsed.success) {
          return json({ error: parsed.error.issues[0]?.message ?? "Parámetros inválidos." }, 400);
        }

        const { desde, hasta, region, tipo, limite, fuente } = parsed.data;
        const consultarRespaldo = async () => {
          try {
            const { consultarArchivoBoletin } = await import("@/lib/boletinArchivo.server");
            return json(await consultarArchivoBoletin({ desde, hasta, region, tipo, limite }));
          } catch (error) {
            // Archive only: public URLs and validation errors, no DB or user records.
            console.warn(
              "[bom-archivo]",
              error instanceof Error ? error.message.slice(0, 300) : "Error desconocido",
            );
            throw error;
          }
        };
        if (fuente === "archivo") {
          try {
            return await consultarRespaldo();
          } catch {
            return json({ error: "No se pudo consultar el archivo público del Boletín." }, 503);
          }
        }
        try {
          // Cliente privilegiado confinado al servidor; la selección explícita evita
          // leer titulares, RUT, cargas internas, identificadores o datos de proyectos.
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const rows: BulletinAvisoRow[] = [];
          let offset = 0;

          while (rows.length <= limite) {
            let query = supabaseAdmin
              .from("mining_bulletins")
              .select(BULLETIN_COLUMNS)
              .ilike("source_url", `${OFFICIAL_PDF_PREFIX}%`)
              .gte("publication_date", desde)
              .lte("publication_date", hasta)
              .order("publication_date", { ascending: false })
              .order("publication_number", { ascending: true, nullsFirst: false })
              .range(offset, offset + PAGE_SIZE - 1);
            if (region) query = query.ilike("region", regionLikePattern(region));
            if (tipo) query = query.eq("publication_type", tipo);

            const { data, error } = await query;
            if (error) throw error;
            if (data.length === 0) break;
            rows.push(...(region ? data.filter((row) => regionMatches(row.region, region)) : data));
            offset += data.length;
          }

          const truncado = rows.length > limite;
          const visibleRows = rows.slice(0, limite);
          const cves = [
            ...new Set(
              visibleRows
                .map((row) => row.publication_number)
                .filter((cve): cve is string => typeof cve === "string" && cve.length > 0),
            ),
          ];
          const candidates = new Map<string, BulletinCandidateRow>();

          for (let index = 0; index < cves.length; index += CANDIDATE_BATCH_SIZE) {
            const batch = cves.slice(index, index + CANDIDATE_BATCH_SIZE);
            const { data, error } = await supabaseAdmin
              .from("bom_map_candidates")
              .select(CANDIDATE_COLUMNS)
              .in("cve", batch);
            if (error) throw error;
            for (const candidate of data) candidates.set(candidate.cve, candidate);
          }

          const { data: latest, error: latestError } = await supabaseAdmin
            .from("mining_bulletins")
            .select("scraped_at")
            .ilike("source_url", `${OFFICIAL_PDF_PREFIX}%`)
            .order("scraped_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (latestError) throw latestError;

          return json({
            avisos: visibleRows.map((row) =>
              mapBoletinAviso(
                row,
                row.publication_number ? candidates.get(row.publication_number) : undefined,
              ),
            ),
            truncado,
            actualizado: latest?.scraped_at ?? null,
          });
        } catch {
          try {
            return await consultarRespaldo();
          } catch {
            return json({ error: "No se pudieron consultar los avisos del Boletín Oficial." }, 503);
          }
        }
      },
    },
  },
});
