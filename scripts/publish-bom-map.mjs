import { readFileSync } from "node:fs";

const url = new URL("/hooks/sync-boletin-minero?mode=map", process.env.APP_ORIGIN);
if (url.protocol !== "https:" || !process.env.CRON_SECRET)
  throw new Error("Configuración inválida");
const rows = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (!Array.isArray(rows)) throw new Error("Lote inválido");
for (let i = 0; i < rows.length; i += 100) {
  const batch = rows.slice(i, i + 100);
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(60000),
    headers: { "Content-Type": "application/json", "x-cron-secret": process.env.CRON_SECRET },
    body: JSON.stringify(batch),
  });
  if (!response.ok || (await response.json()).count !== batch.length)
    throw new Error(`Error al publicar lote ${i}: ${response.status}`);
}
